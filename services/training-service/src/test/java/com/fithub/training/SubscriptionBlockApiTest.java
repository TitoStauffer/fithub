package com.fithub.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Sem assinatura válida, o personal não cria, edita nem publica ficha (DEV-0101, FR-06), e o que já entregou continua
 * legível. Inclui o consumo do {@code AssinaturaAlterada} pelo contrato.
 */
class SubscriptionBlockApiTest extends ServiceIntegrationTest {

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    ExerciseRepository exercises;

    private UUID professional;
    private UUID client;
    private UUID exercise;

    @TestConfiguration
    static class Tokens {

        /** {@code personal-<sub>} traz o papel de profissional. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                if (!token.startsWith("personal-")) {
                    throw new BadJwtException("token inválido");
                }
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(token.substring("personal-".length()))
                        .claim("realm_access", Map.of("roles", List.of("client", "personal")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }
    }

    @BeforeEach
    void setUp() {
        exercise = UUID.randomUUID();
        exercises.save(new Exercise(
                exercise,
                Exercise.Kind.CATALOG,
                null,
                "Supino reto",
                Set.of(MuscleGroup.CHEST),
                Equipment.BARBELL,
                null,
                null,
                null,
                Instant.now(),
                Instant.now()));
        professional = UUID.randomUUID();
        client = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at)
                        values (:id, :client, :professional, 'ACTIVE', now())
                        """)
                .param("id", UUID.randomUUID())
                .param("client", client)
                .param("professional", professional)
                .update();
    }

    private String body() {
        String division =
                "{\"name\": \"A\", \"items\": [{\"exerciseId\": \"" + exercise + "\", \"sets\": 3, \"repsMin\": 10}]}";
        return "{\"name\": \"ABC\", \"startsOn\": \"" + LocalDate.now(ZoneId.of("America/Sao_Paulo"))
                + "\", \"validityWeeks\": 8, \"divisions\": [" + division + "]}";
    }

    private ResultActions createPlan() throws Exception {
        return mvc.perform(post("/clients/" + client + "/plans")
                .header("Authorization", "Bearer personal-" + professional)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body()));
    }

    private String created() throws Exception {
        return createPlan()
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location");
    }

    private void publishEvent(String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.account",
                "account.subscription-changed.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private static String event(UUID professional, boolean active, String occurredAt, String validUntil) {
        return """
                {"professionalId": "%s", "active": %s, "occurredAt": "%s"%s}
                """.formatted(
                professional, active, occurredAt, validUntil == null ? "" : ", \"validUntil\": \"" + validUntil + "\"");
    }

    private Instant projectedValidUntil(UUID professional) {
        return jdbc.sql("select valid_until from professional_subscription where professional_id = :id")
                .param("id", professional)
                .query(java.sql.Timestamp.class)
                .optional()
                .map(java.sql.Timestamp::toInstant)
                .orElse(null);
    }

    private void awaitValidUntil(UUID professional, Instant expected) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (expected.equals(projectedValidUntil(professional))) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("A projeção não chegou a " + expected);
    }

    private void awaitProcessed(String eventId) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Integer count = jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(:id as uuid)")
                    .param("id", eventId)
                    .query(Integer.class)
                    .single();
            if (count > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O evento não foi processado.");
    }

    private void awaitDead(String marker) {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Message received = rabbit.receive("training.account-events.dlq", 500);
            if (received != null && new String(received.getBody(), StandardCharsets.UTF_8).contains(marker)) {
                return;
            }
        }
        throw new AssertionError("A mensagem inválida não chegou à fila de mensagens mortas.");
    }

    private void project(UUID professional, boolean active, Instant validUntil) {
        jdbc.sql("""
                        insert into professional_subscription (professional_id, active, valid_until, occurred_at)
                        values (:id, :active, :validUntil, now())
                        on conflict (professional_id) do update
                           set active = excluded.active, valid_until = excluded.valid_until,
                               occurred_at = excluded.occurred_at
                        """)
                .param("id", professional)
                .param("active", active)
                .param("validUntil", validUntil == null ? null : java.sql.Timestamp.from(validUntil))
                .update();
    }

    @Test
    void consumesTheEventByTheContractAndTheNewestWins() throws Exception {
        UUID professional = UUID.randomUUID();
        String current = event(professional, true, "2026-11-25T12:00:00Z", "2026-12-09T12:00:00Z");
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, current))
                .isEmpty();
        publishEvent(UUID.randomUUID().toString(), current);
        awaitValidUntil(professional, Instant.parse("2026-12-09T12:00:00Z"));

        // Um evento mais antigo que chega depois não volta a assinatura para trás.
        String older = event(professional, false, "2026-11-20T12:00:00Z", "2026-11-21T12:00:00Z");
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, older))
                .isEmpty();
        String olderId = UUID.randomUUID().toString();
        publishEvent(olderId, older);
        awaitProcessed(olderId);
        assertThat(projectedValidUntil(professional)).isEqualTo(Instant.parse("2026-12-09T12:00:00Z"));

        // Fora do contrato (sem active): vai para a fila de mensagens mortas e não projeta nada.
        UUID other = UUID.randomUUID();
        publishEvent(UUID.randomUUID().toString(), """
                {"professionalId": "%s", "occurredAt": "2026-11-25T12:00:00Z"}
                """.formatted(other));
        awaitDead(other.toString());
        assertThat(projectedValidUntil(other)).isNull();
    }

    @Test
    void withAnExpiredSubscriptionItNeitherCreatesNorEditsNorPublishesButKeepsReading() throws Exception {
        String planPath = created();
        project(professional, false, Instant.now().minus(Duration.ofMinutes(1)));

        createPlan()
                .andExpect(status().isForbidden())
                .andExpect(
                        jsonPath("$.detail").value("Sua assinatura venceu. Renove para criar ou editar prescrições."))
                .andExpect(jsonPath("$.title").value("Assinatura vencida"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_EXPIRED"));
        mvc.perform(put(planPath)
                        .header("Authorization", "Bearer personal-" + professional)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body()))
                .andExpect(status().isForbidden());
        mvc.perform(post(planPath + "/publish").header("Authorization", "Bearer personal-" + professional))
                .andExpect(status().isForbidden());
        mvc.perform(get(planPath).header("Authorization", "Bearer personal-" + professional))
                .andExpect(status().isOk());

        // Renovada (validUntil no futuro), volta a prescrever, mesmo com active falso de um evento anterior.
        project(professional, false, Instant.now().plus(Duration.ofDays(30)));
        createPlan().andExpect(status().isCreated());
    }

    private void projectLimits(UUID professional, Instant paidUntil, Integer max, Integer freeMax) {
        jdbc.sql("""
                        insert into professional_subscription (professional_id, active, valid_until, paid_until,
                                                              max_active_clients, free_max_active_clients, occurred_at)
                        values (:id, true, null, :paidUntil, :max, :freeMax, now())
                        on conflict (professional_id) do update
                           set active = true, valid_until = null, paid_until = excluded.paid_until,
                               max_active_clients = excluded.max_active_clients,
                               free_max_active_clients = excluded.free_max_active_clients,
                               occurred_at = excluded.occurred_at
                        """)
                .param("id", professional)
                .param("paidUntil", paidUntil == null ? null : java.sql.Timestamp.from(paidUntil))
                .param("max", max)
                .param("freeMax", freeMax)
                .update();
    }

    /** Mais um vínculo do profissional, com o status e o fim do acompanhamento dados. */
    private UUID link(String status, java.time.LocalDate followUpUntil) {
        UUID link = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at, ended_at,
                                                 follow_up_until, follow_up_at)
                        values (:id, :client, :professional, :status, now(),
                                case when :status = 'ENDED' then now() end, :until,
                                case when cast(:until as date) is null then null else now() end)
                        """)
                .param("id", link)
                .param("client", UUID.randomUUID())
                .param("professional", professional)
                .param("status", status)
                .param("until", followUpUntil)
                .update();
        return link;
    }

    // Limite negativo não existe, nem por escrita direta; nulo é sem limite.
    @Test
    void theDatabaseRefusesANegativeLimitEvenByADirectWrite() {
        UUID professional = UUID.randomUUID();
        projectLimits(professional, null, null, null);
        for (String column : List.of("max_active_clients", "free_max_active_clients")) {
            assertThatThrownBy(() -> jdbc.sql("update professional_subscription set " + column
                                    + " = -1 where professional_id = :id")
                            .param("id", professional)
                            .update())
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("ck_professional_subscription_limits");
        }
        jdbc.sql("update professional_subscription set max_active_clients = 0, free_max_active_clients = 0"
                        + " where professional_id = :id")
                .param("id", professional)
                .update();
    }

    // O evento com os limites (DEV-0230) chega pelo contrato e é projetado inteiro.
    @Test
    void theEventWithThePlanLimitsIsProjectedByTheContract() throws Exception {
        UUID professional = UUID.randomUUID();
        String payload = """
                {"professionalId": "%s", "active": true, "occurredAt": "2026-12-01T12:00:00Z",
                 "paidUntil": "2027-01-01T12:00:00Z", "maxActiveClients": 15, "freeMaxActiveClients": 3}
                """.formatted(professional);
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();

        publishEvent(eventId, payload);
        awaitProcessed(eventId);

        assertThat(jdbc.sql("""
                        select extract(epoch from paid_until)::bigint || '|' || max_active_clients || '|' || free_max_active_clients || '|'
                               || coalesce(valid_until::text, '')
                          from professional_subscription where professional_id = :id
                        """).param("id", professional).query(String.class).single())
                .isEqualTo(Instant.parse("2027-01-01T12:00:00Z").getEpochSecond() + "|15|3|");
    }

    // DEV-0359: a republicação do account-service (V16 de lá) traz os mesmos valores com um occurredAt mais novo. O
    // evento é aplicado (o instante avança), e o estado projetado não muda.
    @Test
    void theRepublishedEventKeepsTheProjectedState() throws Exception {
        UUID professional = UUID.randomUUID();
        String template = """
                {"professionalId": "%s", "active": true, "occurredAt": "%s",
                 "paidUntil": "2027-01-01T12:00:00Z", "maxActiveClients": 15, "freeMaxActiveClients": 3}
                """;
        String state = """
                select active || '|' || coalesce(valid_until::text, '') || '|' || extract(epoch from paid_until)::bigint
                       || '|' || max_active_clients || '|' || free_max_active_clients
                  from professional_subscription where professional_id = :id
                """;
        String first = UUID.randomUUID().toString();
        publishEvent(first, template.formatted(professional, "2026-12-01T12:00:00Z"));
        awaitProcessed(first);
        String before =
                jdbc.sql(state).param("id", professional).query(String.class).single();

        String republished = template.formatted(professional, "2026-12-14T12:00:00Z");
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, republished))
                .isEmpty();
        String second = UUID.randomUUID().toString();
        publishEvent(second, republished);
        awaitProcessed(second);

        assertThat(jdbc.sql(state).param("id", professional).query(String.class).single())
                .isEqualTo(before);
        assertThat(jdbc.sql("select occurred_at from professional_subscription where professional_id = :id")
                        .param("id", professional)
                        .query(java.sql.Timestamp.class)
                        .single()
                        .toInstant())
                .isEqualTo(Instant.parse("2026-12-14T12:00:00Z"));
    }

    // FR-05/FR-06: acima do limite do plano, não cria nem edita; o que já entregou continua visível.
    @Test
    void aboveThePlanLimitItDoesNotPrescribeButKeepsReading() throws Exception {
        String planPath = created();
        projectLimits(professional, null, null, 1);
        // Vínculo encerrado e acompanhamento vencido não contam.
        link("ENDED", null);
        link(
                "ACTIVE",
                java.time.LocalDate.now(java.time.ZoneId.of("America/Sao_Paulo"))
                        .minusDays(1));
        createPlan().andExpect(status().isCreated());

        UUID second = link("ACTIVE", null);
        createPlan()
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano"))
                .andExpect(jsonPath("$.reason").value("ACTIVE_CLIENT_LIMIT"))
                .andExpect(jsonPath("$.detail")
                        .value("Você tem 2 clientes ativos, e o seu plano permite até 1. Assine um plano maior para"
                                + " criar ou editar prescrições."));
        mvc.perform(put(planPath)
                        .header("Authorization", "Bearer personal-" + professional)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body()))
                .andExpect(status().isForbidden());
        mvc.perform(get(planPath).header("Authorization", "Bearer personal-" + professional))
                .andExpect(status().isOk());

        // Um vínculo encerrado libera de novo, sem outro evento.
        jdbc.sql("update client_link set status = 'ENDED', ended_at = now() where link_id = :id")
                .param("id", second)
                .update();
        createPlan().andExpect(status().isCreated());
    }

    // O limite do plano pago vale até o paidUntil; depois, o do Início, que pode ser zero.
    @Test
    void thePaidLimitHoldsUntilThePaidPeriodEndsAndThenTheStartLimit() throws Exception {
        projectLimits(professional, Instant.now().plus(Duration.ofDays(30)), 1, 0);
        createPlan().andExpect(status().isCreated());
        // Plano pago sem limite.
        projectLimits(professional, Instant.now().plus(Duration.ofDays(30)), null, 0);
        createPlan().andExpect(status().isCreated());

        projectLimits(professional, Instant.now().minus(Duration.ofMinutes(1)), null, 0);
        createPlan()
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail")
                        .value("O seu plano não permite clientes ativos. Assine um plano para criar ou editar"
                                + " prescrições."));
    }

    @Test
    void withoutValidUntilActiveAppliesAndWithoutAnEventItDoesNotBlock() throws Exception {
        // Sem evento recebido: não bloqueia.
        createPlan().andExpect(status().isCreated());
        project(professional, false, null);
        createPlan().andExpect(status().isForbidden());
        project(professional, true, null);
        createPlan().andExpect(status().isCreated());
    }
}

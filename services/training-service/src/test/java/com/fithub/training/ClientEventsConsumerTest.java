package com.fithub.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.fithub.training.domain.access.LinkProjection;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Consumidor dos eventos do client-service no training (DEV-0039): projeção de vínculos de personal e de clientes,
 * idempotência, ordem trocada, payload inválido e a verificação de acesso por vínculo.
 */
class ClientEventsConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.client";

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    LinkProjection links;

    @TestConfiguration
    static class Tokens {

        /** {@code personal-<uuid>} traz o papel de personal; {@code conta-<uuid>}, só o de cliente. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix =
                    Map.of("conta-", List.of("client"), "personal-", List.of("client", "personal"));
            return token -> rolesByPrefix.entrySet().stream()
                    .filter(entry -> token.startsWith(entry.getKey()))
                    .findFirst()
                    .map(entry -> Jwt.withTokenValue(token)
                            .header("alg", "none")
                            .subject(token.substring(entry.getKey().length()))
                            .claim("realm_access", Map.of("roles", entry.getValue()))
                            .issuedAt(Instant.now())
                            .expiresAt(Instant.now().plusSeconds(300))
                            .build())
                    .orElseThrow(() -> new BadJwtException("token inválido"));
        }
    }

    private void publish(String routingKey, String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, routingKey, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private static String linkEvent(UUID linkId, UUID client, UUID professional, String type, String extra) {
        return """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "%s", %s,
                 "occurredAt": "2026-11-23T12:00:00Z"}
                """.formatted(linkId, client, professional, type, extra);
    }

    private void activate(UUID linkId, UUID client, UUID professional, String type, String eventId) {
        String payload = linkEvent(linkId, client, professional, type, "\"consentScope\": [\"profile\"]");
        assertThat(EventContracts.validate(EventContract.LINK_ACTIVATED_V1, payload))
                .isEmpty();
        publish("client.link-activated.v1", eventId, payload);
    }

    private void end(UUID linkId, UUID client, UUID professional, String type, String eventId) {
        end(linkId, client, professional, type, eventId, "client");
    }

    private void end(UUID linkId, UUID client, UUID professional, String type, String eventId, String endedBy) {
        String payload = linkEvent(linkId, client, professional, type, "\"endedBy\": \"%s\"".formatted(endedBy));
        assertThat(EventContracts.validate(EventContract.LINK_ENDED_V1, payload))
                .isEmpty();
        publish("client.link-ended.v1", eventId, payload);
    }

    private String clientUpdated(UUID client, String name, String occurredAt) {
        String payload = """
                {"clientId": "%s", "name": "%s", "birthDate": "1990-11-24", "gender": "FEMALE", "occurredAt": "%s"}
                """.formatted(client, name, occurredAt);
        assertThat(EventContracts.validate(EventContract.CLIENT_UPDATED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();
        publish("client.client-updated.v1", eventId, payload);
        return eventId;
    }

    /** Espera a mensagem com o marcador chegar à fila de mensagens mortas. */
    private void awaitDead(String marker) {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Message received = rabbit.receive("training.client-events.dlq", 500);
            if (received != null && new String(received.getBody(), StandardCharsets.UTF_8).contains(marker)) {
                return;
            }
        }
        throw new AssertionError("mensagem não chegou à fila de mensagens mortas: " + marker);
    }

    private int count(String table, String column, UUID id) {
        return jdbc.sql("select count(*) from " + table + " where " + column + " = :id")
                .param("id", id)
                .query(Integer.class)
                .single();
    }

    private boolean processed(String eventId) {
        return jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                        .param("id", UUID.fromString(eventId))
                        .query(Integer.class)
                        .single()
                == 1;
    }

    private int view(UUID professional, UUID client) {
        try {
            return mvc.perform(get("/clients/" + client).header("Authorization", "Bearer personal-" + professional))
                    .andReturn()
                    .getResponse()
                    .getStatus();
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }

    private static void await(BooleanSupplier condition, String description) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (condition.getAsBoolean()) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("não aconteceu a tempo: " + description);
    }

    private void awaitProcessed(String eventId) throws InterruptedException {
        await(() -> processed(eventId), "evento processado");
    }

    // --- Data do acompanhamento (DEV-0240) ---

    /** O dia de hoje no calendário de São Paulo, pelo relógio do banco, o mesmo que decide o acesso. */
    private LocalDate today() {
        return jdbc.sql("select (now() at time zone 'America/Sao_Paulo')::date")
                .query(LocalDate.class)
                .single();
    }

    private String activateUntil(UUID linkId, UUID client, UUID professional, LocalDate until, String occurredAt) {
        String payload = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "consentScope": ["profile"], "followUpUntil": "%s", "occurredAt": "%s"}
                """.formatted(linkId, client, professional, until, occurredAt);
        assertThat(EventContracts.validate(EventContract.LINK_ACTIVATED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();
        publish("client.link-activated.v1", eventId, payload);
        return eventId;
    }

    private String renew(UUID linkId, UUID client, UUID professional, LocalDate until, String occurredAt) {
        String payload = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "followUpUntil": "%s", "occurredAt": "%s"}
                """.formatted(linkId, client, professional, until, occurredAt);
        assertThat(EventContracts.validate(EventContract.LINK_RENEWED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();
        publish("client.link-renewed.v1", eventId, payload);
        return eventId;
    }

    private LocalDate storedUntil(UUID linkId) {
        return jdbc.sql("select follow_up_until from client_link where link_id = :id")
                .param("id", linkId)
                .query(LocalDate.class)
                .optional()
                .orElse(null);
    }

    /** Põe a data guardada em outro dia, como se o tempo tivesse passado. */
    private void storeUntil(UUID linkId, LocalDate until) {
        jdbc.sql("update client_link set follow_up_until = :until where link_id = :id")
                .param("until", until)
                .param("id", linkId)
                .update();
    }

    /** Vínculo ativo com a data e a cópia do cliente projetada; devolve o id do vínculo. */
    private UUID linkedUntil(UUID client, UUID professional, LocalDate until) throws InterruptedException {
        UUID link = UUID.randomUUID();
        awaitProcessed(activateUntil(link, client, professional, until, "2026-11-23T12:00:00Z"));
        String updated = clientUpdated(client, "Ana", "2026-11-23T12:00:01Z");
        awaitProcessed(updated);
        return link;
    }

    @Test
    void anActiveLinkGrantsAccessToTheClientBasicDataAndEndingItCutsIt() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        String activation = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", activation);
        awaitProcessed(activation);
        // O client-service republica os dados básicos logo depois do VinculoAtivado (DEV-0153).
        clientUpdated(client, "Ana Cliente", "2026-11-23T10:00:00Z");
        await(
                () -> jdbc.sql("select count(*) from client where client_id = :id")
                                .param("id", client)
                                .query(Integer.class)
                                .single()
                        == 1,
                "cliente projetado");

        mvc.perform(get("/clients/" + client).header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ana Cliente"))
                .andExpect(jsonPath("$.birthDate").value("1990-11-24"));
        // Outro personal, sem vínculo: 404, como se o cliente não existisse.
        assertThat(view(UUID.randomUUID(), client)).isEqualTo(404);
        // O texto diz o termo da profissão, nunca "cliente" (DEV-0365).
        mvc.perform(get("/clients/" + client).header("Authorization", "Bearer personal-" + UUID.randomUUID()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Aluno não encontrado"))
                .andExpect(jsonPath("$.detail").value("Aluno não encontrado."));
        mvc.perform(get("/clients/" + client).header("Authorization", "Bearer conta-" + personal))
                .andExpect(status().isForbidden());

        String ending = UUID.randomUUID().toString();
        end(link, client, personal, "personal_trainer", ending);
        awaitProcessed(ending);

        assertThat(view(personal, client)).isEqualTo(404);
    }

    @Test
    void untilTheFollowUpDateTheProfessionalSeesTheClientAndTheDayAfterNoLonger() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = linkedUntil(client, professional, today());

        // No próprio dia da data ainda vale, na leitura e na lista do profissional.
        assertThat(view(professional, client)).isEqualTo(200);
        assertThat(links.activeClients(professional)).containsExactly(client);

        storeUntil(link, today().minusDays(1));

        assertThat(view(professional, client)).isEqualTo(404);
        assertThat(links.hasActiveLink(professional, client)).isFalse();
        assertThat(links.activeClients(professional)).isEmpty();
        // A cópia dos dados básicos fica enquanto o vínculo pode ser renovado.
        assertThat(copies(client)).isEqualTo(1);
    }

    @Test
    void aRenewalBringsTheAccessBack() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = linkedUntil(client, professional, today());
        storeUntil(link, today().minusDays(10));
        assertThat(view(professional, client)).isEqualTo(404);

        awaitProcessed(renew(link, client, professional, today().plusMonths(2), "2026-11-24T12:00:00Z"));

        assertThat(storedUntil(link)).isEqualTo(today().plusMonths(2));
        assertThat(view(professional, client)).isEqualTo(200);
        assertThat(links.activeClients(professional)).containsExactly(client);
    }

    // Fora de ordem: a renovação chega antes da ativação, e a ativação atrasada (mais antiga) não volta a data.
    @Test
    void anOlderActivationNeverMovesBackTheDateOfANewerRenewal() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        LocalDate renewed = today().plusMonths(3);

        awaitProcessed(renew(link, client, professional, renewed, "2026-11-25T12:00:00Z"));
        awaitProcessed(activateUntil(link, client, professional, today().minusDays(5), "2026-11-23T12:00:00Z"));
        // Uma renovação mais antiga que chega depois também não vale.
        awaitProcessed(renew(link, client, professional, today().minusDays(1), "2026-11-24T12:00:00Z"));

        assertThat(storedUntil(link)).isEqualTo(renewed);
        assertThat(links.hasActiveLink(professional, client)).isTrue();
        assertThat(jdbc.sql("select activated_at is not null from client_link where link_id = :id")
                        .param("id", link)
                        .query(Boolean.class)
                        .single())
                .isTrue();
    }

    // Ativação com data chega depois de uma ativação sem data (reentrega do evento antigo): a data entra.
    @Test
    void anActivationWithTheDateFillsTheDateOfALinkProjectedWithoutIt() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        String legacy = UUID.randomUUID().toString();
        activate(link, client, professional, "personal_trainer", legacy);
        awaitProcessed(legacy);
        assertThat(storedUntil(link)).isNull();

        awaitProcessed(activateUntil(link, client, professional, today().minusDays(1), "2026-11-23T12:00:00Z"));

        assertThat(storedUntil(link)).isEqualTo(today().minusDays(1));
        assertThat(links.hasActiveLink(professional, client)).isFalse();
    }

    @Test
    void aRenewalNeverReactivatesAnEndedLink() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = linkedUntil(client, professional, today());
        String ending = UUID.randomUUID().toString();
        end(link, client, professional, "personal_trainer", ending);
        awaitProcessed(ending);

        awaitProcessed(renew(link, client, professional, today().plusMonths(1), "2026-12-01T12:00:00Z"));

        assertThat(jdbc.sql("select status from client_link where link_id = :id")
                        .param("id", link)
                        .query(String.class)
                        .single())
                .isEqualTo("ENDED");
        assertThat(view(professional, client)).isEqualTo(404);
    }

    /** VinculoAtivado com a escolha do histórico (DEV-0291) como texto; {@code null} omite o campo (evento antigo). */
    private String activateSharing(UUID linkId, UUID client, UUID professional, String shares) {
        String choice = shares == null ? "" : ", \"sharesTrainingHistory\": " + shares;
        String payload = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "consentScope": ["profile"], "followUpUntil": "%s"%s, "occurredAt": "2026-11-23T12:00:00Z"}
                """.formatted(linkId, client, professional, today().plusDays(30), choice);
        assertThat(EventContracts.validate(EventContract.LINK_ACTIVATED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();
        publish("client.link-activated.v1", eventId, payload);
        return eventId;
    }

    // Sem compartilhar, o personal vê o histórico do dia do início do vínculo em diante (no calendário de São Paulo);
    // compartilhando, ou no evento de antes da DEV-0291, vê tudo.
    @Test
    void theChoiceInTheActivationDecidesSinceWhenThePersonalSeesTheHistory() throws Exception {
        UUID notShared = UUID.randomUUID();
        UUID shared = UUID.randomUUID();
        UUID legacy = UUID.randomUUID();
        UUID professional = UUID.randomUUID();

        awaitProcessed(activateSharing(UUID.randomUUID(), notShared, professional, "false"));
        awaitProcessed(activateSharing(UUID.randomUUID(), shared, professional, "true"));
        awaitProcessed(activateSharing(UUID.randomUUID(), legacy, professional, null));

        assertThat(links.historyStart(professional, notShared)).contains(LocalDate.of(2026, 11, 23));
        assertThat(links.historyStart(professional, shared)).isEmpty();
        assertThat(links.historyStart(professional, legacy)).isEmpty();
        // Outro personal, sem vínculo com o aluno, não tem início nenhum (o acesso é recusado antes, pelo vínculo).
        assertThat(links.historyStart(UUID.randomUUID(), notShared)).isEmpty();
    }

    // Só o vínculo ativo e dentro do acompanhamento decide o início: um vínculo antigo do mesmo par, encerrado ou com o
    // acompanhamento vencido, sem compartilhar, não restringe o vínculo atual que compartilha.
    @Test
    void anOldLinkThatDidNotShareDoesNotLimitTheCurrentOne() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID ended = UUID.randomUUID();
        UUID expired = UUID.randomUUID();

        awaitProcessed(activateSharing(ended, client, professional, "false"));
        awaitProcessed(activateSharing(expired, client, professional, "false"));
        awaitProcessed(activateSharing(UUID.randomUUID(), client, professional, "true"));
        jdbc.sql("update client_link set status = 'ENDED', ended_at = now() where link_id = :link")
                .param("link", ended)
                .update();
        jdbc.sql("update client_link set follow_up_until = :yesterday where link_id = :link")
                .param("yesterday", today().minusDays(1))
                .param("link", expired)
                .update();

        assertThat(links.historyStart(professional, client)).isEmpty();
        // Controle: o vencido, com o acompanhamento em dia, volta a restringir.
        jdbc.sql("update client_link set follow_up_until = :tomorrow where link_id = :link")
                .param("tomorrow", today().plusDays(1))
                .param("link", expired)
                .update();
        assertThat(links.historyStart(professional, client)).contains(LocalDate.of(2026, 11, 23));
    }

    // Sem o not null, a escolha nula faria `not shares_training_history` dar nulo, e o vínculo valeria como
    // compartilhado.
    @Test
    void theDatabaseRequiresTheTrainingHistoryChoice() {
        assertThatThrownBy(() -> jdbc.sql("""
                                insert into client_link (link_id, client_id, professional_id, status, activated_at,
                                    shares_training_history)
                                values (:link, :client, :professional, 'ACTIVE', now(), null)
                                """)
                        .param("link", UUID.randomUUID())
                        .param("client", UUID.randomUUID())
                        .param("professional", UUID.randomUUID())
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("shares_training_history");
    }

    // A renovação que chega antes da ativação não sabe a escolha: até a ativação chegar, vale como não compartilhado.
    @Test
    void aRenewalBeforeTheActivationDoesNotShareTheHistoryUntilTheActivationArrives() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();

        awaitProcessed(renew(link, client, professional, today().plusDays(30), "2026-11-24T12:00:00Z"));
        assertThat(links.historyStart(professional, client)).contains(today());

        awaitProcessed(activateSharing(link, client, professional, "true"));
        assertThat(links.historyStart(professional, client)).isEmpty();
    }

    // A renovação de um vínculo projetado sem data (de antes da DEV-0240) passa a valer: o acesso ganha o prazo.
    @Test
    void aRenewalGivesTheDateToALinkProjectedWithoutIt() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        String legacy = UUID.randomUUID().toString();
        activate(link, client, professional, "personal_trainer", legacy);
        awaitProcessed(legacy);
        assertThat(storedUntil(link)).isNull();

        awaitProcessed(renew(link, client, professional, today().minusDays(1), "2026-11-24T12:00:00Z"));

        assertThat(storedUntil(link)).isEqualTo(today().minusDays(1));
        assertThat(links.hasActiveLink(professional, client)).isFalse();
    }

    // O encerramento pelo sistema (DEV-0241, vínculo vencido e não renovado em 30 dias) corta o acesso como qualquer
    // outro: o consumidor não decide pelo endedBy, então o valor novo do enum não pode mandar o evento para a .dlq.
    @Test
    void anEndingByTheSystemEndsTheProjectionAndCutsTheAccess() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = UUID.randomUUID();
        String activation = UUID.randomUUID().toString();
        activate(link, client, professional, "personal_trainer", activation);
        awaitProcessed(activation);
        assertThat(links.hasActiveLink(professional, client)).isTrue();

        String ending = UUID.randomUUID().toString();
        end(link, client, professional, "personal_trainer", ending, "system");
        awaitProcessed(ending);

        assertThat(links.hasActiveLink(professional, client)).isFalse();
        assertThat(jdbc.sql("select status from client_link where link_id = :id")
                        .param("id", link)
                        .query(String.class)
                        .single())
                .isEqualTo("ENDED");
    }

    // Vínculo de antes da DEV-0240, sem data, continua valendo até chegar um evento com a data.
    @Test
    void aLinkProjectedWithoutTheDateKeepsTheAccess() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        String legacy = UUID.randomUUID().toString();
        activate(link, client, professional, "personal_trainer", legacy);
        awaitProcessed(legacy);

        assertThat(storedUntil(link)).isNull();
        assertThat(links.hasActiveLink(professional, client)).isTrue();
        assertThat(links.activeClients(professional)).containsExactly(client);
    }

    // Renovação de vínculo do outro tipo de profissional não cria vínculo aqui (BR-03), e a de quem já excluiu a conta
    // não volta a gravar o id do cliente (ADR-012).
    @Test
    void aRenewalOfTheOtherProfessionalTypeOrOfADeletedAccountIsNotProjected() throws Exception {
        UUID otherType = UUID.randomUUID();
        String payload = """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "nutritionist",
                 "followUpUntil": "2027-03-01", "occurredAt": "2026-11-24T12:00:00Z"}
                """.formatted(otherType, UUID.randomUUID(), UUID.randomUUID());
        assertThat(EventContracts.validate(EventContract.LINK_RENEWED_V1, payload))
                .isEmpty();
        String otherTypeEvent = UUID.randomUUID().toString();
        publish("client.link-renewed.v1", otherTypeEvent, payload);

        UUID deleted = UUID.randomUUID();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:c, now())")
                .param("c", deleted)
                .update();
        UUID deletedLink = UUID.randomUUID();
        awaitProcessed(renew(deletedLink, deleted, UUID.randomUUID(), today().plusMonths(1), "2026-11-24T12:00:00Z"));
        awaitProcessed(otherTypeEvent);

        assertThat(count("client_link", "link_id", otherType)).isZero();
        assertThat(count("client_link", "client_id", deleted)).isZero();
    }

    @Test
    void theDatabaseRejectsADateWithoutTheInstantOfItsEvent() {
        UUID link = UUID.randomUUID();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.sql("""
                                insert into client_link (link_id, client_id, professional_id, status, activated_at,
                                    follow_up_until, follow_up_at)
                                values (:id, :client, :professional, 'ACTIVE', now(), current_date, null)
                                """)
                        .param("id", link)
                        .param("client", UUID.randomUUID())
                        .param("professional", UUID.randomUUID())
                        .update())
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_follow_up");
    }

    @Test
    void aNutritionistLinkIsNotProjectedIntoTraining() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID nutri = UUID.randomUUID();
        clientUpdated(client, "Ana", "2026-11-23T10:00:00Z");
        String activation = UUID.randomUUID().toString();

        activate(link, client, nutri, "nutritionist", activation);
        awaitProcessed(activation);

        assertThat(jdbc.sql("select count(*) from client_link where link_id = :id")
                        .param("id", link)
                        .query(Integer.class)
                        .single())
                .isZero();
        assertThat(view(nutri, client)).isEqualTo(404);
    }

    @Test
    void aRedeliveryAndALateActivationDoNotReactivateAnEndedLink() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        clientUpdated(client, "Ana", "2026-11-23T10:00:00Z");
        String activation = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", activation);
        awaitProcessed(activation);
        String ending = UUID.randomUUID().toString();
        end(link, client, personal, "personal_trainer", ending);
        awaitProcessed(ending);

        // Reentrega da mesma ativação (mesmo id) e uma ativação repetida com outro id: nenhuma reativa.
        activate(link, client, personal, "personal_trainer", activation);
        String late = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", late);
        awaitProcessed(late);

        assertThat(view(personal, client)).isEqualTo(404);
        assertThat(jdbc.sql("select status from client_link where link_id = :id")
                        .param("id", link)
                        .query(String.class)
                        .single())
                .isEqualTo("ENDED");
    }

    @Test
    void anEndingThatArrivesBeforeTheActivationWins() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        clientUpdated(client, "Ana", "2026-11-23T10:00:00Z");
        String ending = UUID.randomUUID().toString();
        end(link, client, personal, "personal_trainer", ending);
        awaitProcessed(ending);

        String activation = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", activation);
        awaitProcessed(activation);

        assertThat(view(personal, client)).isEqualTo(404);
    }

    private int copies(UUID client) {
        return jdbc.sql("select count(*) from client where client_id = :id")
                .param("id", client)
                .query(Integer.class)
                .single();
    }

    // Minimização (DEV-0153): sem vínculo ativo neste serviço, os dados básicos do cliente não são guardados.
    @Test
    void aClientWithoutAnActiveLinkHasNoLocalCopy() throws Exception {
        UUID client = UUID.randomUUID();

        awaitProcessed(clientUpdated(client, "Ana", "2026-11-23T10:00:00Z"));

        assertThat(copies(client)).isZero();
    }

    @Test
    void endingTheLastLinkDeletesTheLocalCopy() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        String activation = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", activation);
        awaitProcessed(activation);
        awaitProcessed(clientUpdated(client, "Ana", "2026-11-23T10:00:00Z"));
        assertThat(copies(client)).isEqualTo(1);

        String ending = UUID.randomUUID().toString();
        end(link, client, personal, "personal_trainer", ending);
        awaitProcessed(ending);

        assertThat(copies(client)).isZero();
    }

    // O encerramento de um vínculo antigo pode chegar depois da ativação de outro: a cópia continua.
    @Test
    void endingAnOldLinkDoesNotDeleteTheCopyOfAClientWithAnotherActiveLink() throws Exception {
        UUID oldLink = UUID.randomUUID();
        UUID newLink = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        String first = UUID.randomUUID().toString();
        activate(oldLink, client, UUID.randomUUID(), "personal_trainer", first);
        awaitProcessed(first);
        String second = UUID.randomUUID().toString();
        activate(newLink, client, UUID.randomUUID(), "personal_trainer", second);
        awaitProcessed(second);
        awaitProcessed(clientUpdated(client, "Ana", "2026-11-23T10:00:00Z"));

        String ending = UUID.randomUUID().toString();
        end(oldLink, client, UUID.randomUUID(), "personal_trainer", ending);
        awaitProcessed(ending);

        assertThat(copies(client)).isEqualTo(1);
    }

    // DEV-0165: evento atrasado de quem já excluiu a conta (reprocessado da .dlq, por exemplo) não volta a gravar o id
    // nem o
    // nome do cliente. Um cliente que não excluiu a conta, no mesmo teste, continua sendo projetado.
    // DEV-0165 (Code Review do PR #348): a conta que também é de profissional mantém o id ao excluir o lado cliente
    // (DEV-0161). Se ela volta como cliente, o vínculo aceito depois da exclusão é projetado. O evento do mesmo
    // instante da exclusão (o encerramento dos vínculos, na mesma transação) continua descartado. Os instantes são
    // relativos ao relógio: o expurgo de 30 dias da lista, que roda na subida e a cada 6 h, não os alcança.
    @Test
    void aLinkOfAnAccountThatCameBackAfterDeletionIsProjected() throws Exception {
        UUID returned = UUID.randomUUID();
        UUID sameInstant = UUID.randomUUID();
        Instant event = Instant.now().truncatedTo(ChronoUnit.MICROS);
        insertDeleted(returned, event.minus(Duration.ofHours(1)));
        insertDeleted(sameInstant, event);

        String activation = UUID.randomUUID().toString();
        activateAt(UUID.randomUUID(), returned, UUID.randomUUID(), "personal_trainer", activation, event);
        awaitProcessed(activation);
        awaitProcessed(clientUpdated(returned, "Ana", event.plusSeconds(60).toString()));
        String sameActivation = UUID.randomUUID().toString();
        activateAt(UUID.randomUUID(), sameInstant, UUID.randomUUID(), "personal_trainer", sameActivation, event);
        awaitProcessed(sameActivation);

        assertThat(links(returned)).isEqualTo(1);
        assertThat(copies(returned)).isEqualTo(1);
        assertThat(links(sameInstant)).isZero();
    }

    private void insertDeleted(UUID client, Instant deletedAt) {
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:c, :at)")
                .param("c", client)
                .param("at", Timestamp.from(deletedAt))
                .update();
    }

    private void activateAt(
            UUID linkId, UUID client, UUID professional, String type, String eventId, Instant occurredAt) {
        String payload = linkEvent(linkId, client, professional, type, "\"consentScope\": [\"profile\"]")
                .replace("2026-11-23T12:00:00Z", occurredAt.toString());
        assertThat(EventContracts.validate(EventContract.LINK_ACTIVATED_V1, payload))
                .isEmpty();
        publish("client.link-activated.v1", eventId, payload);
    }

    private int links(UUID client) {
        return jdbc.sql("select count(*) from client_link where client_id = :c")
                .param("c", client)
                .query(Integer.class)
                .single();
    }

    @Test
    void anEventOfAClientWhoAlreadyDeletedTheAccountDoesNotBringTheProjectionBack() throws Exception {
        UUID deleted = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:c, now())")
                .param("c", deleted)
                .update();
        UUID link = UUID.randomUUID();
        UUID otherLink = UUID.randomUUID();

        String activation = UUID.randomUUID().toString();
        activate(link, deleted, UUID.randomUUID(), "personal_trainer", activation);
        awaitProcessed(activation);
        awaitProcessed(clientUpdated(deleted, "Excluída", "2026-11-23T10:00:00Z"));
        String ending = UUID.randomUUID().toString();
        end(UUID.randomUUID(), deleted, UUID.randomUUID(), "personal_trainer", ending);
        awaitProcessed(ending);
        String otherActivation = UUID.randomUUID().toString();
        activate(otherLink, other, UUID.randomUUID(), "personal_trainer", otherActivation);
        awaitProcessed(otherActivation);
        awaitProcessed(clientUpdated(other, "Ana", "2026-11-23T10:00:00Z"));

        assertThat(jdbc.sql("select count(*) from client_link where client_id = :c")
                        .param("c", deleted)
                        .query(Integer.class)
                        .single())
                .isZero();
        assertThat(copies(deleted)).isZero();
        assertThat(copies(other)).isEqualTo(1);
    }

    @Test
    void aLateClientUpdatedEventDoesNotUndoTheNewestOne() throws Exception {
        UUID link = UUID.randomUUID();
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        String activation = UUID.randomUUID().toString();
        activate(link, client, personal, "personal_trainer", activation);
        awaitProcessed(activation);

        clientUpdated(client, "Nome Novo", "2026-11-23T11:00:00Z");
        await(() -> view(personal, client) == 200, "cliente projetado");
        // Só confere o nome depois de o evento atrasado ter sido consumido de fato.
        awaitProcessed(clientUpdated(client, "Nome Antigo", "2026-11-23T09:00:00Z"));

        mvc.perform(get("/clients/" + client).header("Authorization", "Bearer personal-" + personal))
                .andExpect(jsonPath("$.name").value("Nome Novo"));
    }

    @Test
    void aPayloadOutsideTheContractGoesToTheDeadLetterQueueWithoutChangingTheProjection() throws Exception {
        UUID link = UUID.randomUUID();
        publish("client.link-activated.v1", UUID.randomUUID().toString(), """
                {"linkId": "%s", "clientId": "nao-e-uuid", "professionalType": "personal_trainer"}
                """.formatted(link));

        awaitDead(link.toString());
        assertThat(count("client_link", "link_id", link)).isZero();
    }

    /** JSON válido que passa do Jackson e só é barrado pelas guardas do consumidor (aprendizado de mensageria). */
    @Test
    void aLinkEventWithValidJsonOutsideTheContractGoesToTheDeadLetterQueue() {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        Map<String, String> invalid =
                Map.of("tipo de profissional desconhecido", """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "outro",
                 "occurredAt": "2026-11-23T12:00:00Z"}
                """, "sem professionalId", """
                {"linkId": "%s", "clientId": "%s", "professionalType": "personal_trainer",
                 "occurredAt": "2026-11-23T12:00:00Z", "ignorado": "%s"}
                """, "sem occurredAt", """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer"}
                """);

        invalid.forEach((description, template) -> {
            UUID link = UUID.randomUUID();
            String eventId = UUID.randomUUID().toString();
            publish("client.link-activated.v1", eventId, template.formatted(link, client, personal));

            awaitDead(link.toString());
            assertThat(count("client_link", "link_id", link)).as(description).isZero();
            // Mensagem rejeitada não conta como processada: descartar em silêncio seria perder o evento.
            assertThat(processed(eventId)).as(description).isFalse();
        });
    }

    @Test
    void aClientUpdatedEventWithValidJsonOutsideTheContractGoesToTheDeadLetterQueue() {
        Map<String, String> invalid = Map.of("nome em branco", """
                {"clientId": "%s", "name": "  ", "birthDate": null, "gender": null,
                 "occurredAt": "2026-11-23T12:00:00Z"}
                """, "sem nome", """
                {"clientId": "%s", "birthDate": null, "gender": null, "occurredAt": "2026-11-23T12:00:00Z"}
                """, "sem occurredAt", """
                {"clientId": "%s", "name": "Ana Cliente", "birthDate": null, "gender": null}
                """);

        invalid.forEach((description, template) -> {
            UUID client = UUID.randomUUID();
            String eventId = UUID.randomUUID().toString();
            publish("client.client-updated.v1", eventId, template.formatted(client));

            awaitDead(client.toString());
            assertThat(count("client", "client_id", client)).as(description).isZero();
            assertThat(processed(eventId)).as(description).isFalse();
        });
    }

    /**
     * O payload rejeitado leva dado pessoal (nome, nascimento, gênero). Nem o serviço nem o Spring AMQP, ao
     * esgotar as tentativas e mandar a mensagem para a fila de mensagens mortas, podem escrevê-lo no log.
     */
    @Test
    @ExtendWith(OutputCaptureExtension.class)
    void aRejectedPayloadDoesNotAppearInTheLog(CapturedOutput output) {
        UUID client = UUID.randomUUID();
        String marker = "Nome-Marcador-" + UUID.randomUUID();
        publish("client.client-updated.v1", UUID.randomUUID().toString(), """
                {"clientId": "%s", "name": "%s", "birthDate": "1990-11-24", "gender": "FEMALE"}
                """.formatted(client, marker));

        awaitDead(client.toString());

        // O aviso do Spring AMQP precisa ter sido capturado: sem ele, a ausência do marcador não provaria nada.
        assertThat(output.getAll()).contains("Retries exhausted for message");
        assertThat(output.getAll()).doesNotContain(marker).doesNotContain("1990-11-24");
    }

    @Test
    void anAccountWithAMalformedSubHasNoAccessAndDoesNotBecomeAnError() throws Exception {
        mvc.perform(get("/clients/" + UUID.randomUUID()).header("Authorization", "Bearer personal-nao-e-uuid"))
                .andExpect(status().isNotFound());
    }
}

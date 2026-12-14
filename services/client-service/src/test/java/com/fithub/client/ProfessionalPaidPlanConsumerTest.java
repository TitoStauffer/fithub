package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * Consumidor do {@code AssinaturaAlterada} no client-service (DEV-0359): guarda só o fim do período pago do
 * profissional, é idempotente, ignora evento atrasado e sai na exclusão da conta que não tem cadastro de profissional.
 * Sem spy, para o contexto do Spring ser o compartilhado (aprendizado pool-de-conexoes-por-contexto); as guardas de
 * entrada, uma a uma, estão no {@code ProfessionalSubscriptionChangedListenerGuardsTest}.
 */
@Import(ClientApiFakes.class)
class ProfessionalPaidPlanConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.account";
    private static final String ROUTING_KEY = "account.subscription-changed.v1";
    private static final String DEAD_LETTER_QUEUE = "client.professional-subscription-changed.dlq";
    private static final Instant T0 = Instant.parse("2026-12-01T10:00:00Z");

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    /** A linha da projeção: vazio sem linha; com linha, o {@code paidUntil} (vazio também quando nulo). */
    private record Row(Optional<Instant> paidUntil, Instant occurredAt) {}

    private void publish(String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, ROUTING_KEY, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    /** O evento como o account-service grava hoje: sempre {@code active}, com os limites e, se pago, o paidUntil. */
    private static String payload(UUID professional, Instant paidUntil, Instant occurredAt) {
        String paid = paidUntil == null ? "" : ", \"paidUntil\": \"%s\", \"maxActiveClients\": 15".formatted(paidUntil);
        String event = """
                {"professionalId": "%s", "active": true, "occurredAt": "%s", "freeMaxActiveClients": 3%s}
                """.formatted(professional, occurredAt, paid);
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, event))
                .isEmpty();
        return event;
    }

    /** Publica e espera o consumidor processar o evento. */
    private void consume(UUID professional, Instant paidUntil, Instant occurredAt) throws InterruptedException {
        String eventId = UUID.randomUUID().toString();
        publish(eventId, payload(professional, paidUntil, occurredAt));
        await(() -> processed(eventId) == 1, "evento processado");
    }

    private Optional<Row> row(UUID professional) {
        return jdbc.sql("select paid_until, occurred_at from professional_paid_plan where professional_id = :id")
                .param("id", professional)
                .query((result, index) -> new Row(
                        Optional.ofNullable(result.getTimestamp("paid_until")).map(Timestamp::toInstant),
                        result.getTimestamp("occurred_at").toInstant()))
                .optional();
    }

    private Instant paidUntil(UUID professional) {
        return row(professional).flatMap(Row::paidUntil).orElse(null);
    }

    private int processed(String eventId) {
        return jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                .param("id", UUID.fromString(eventId))
                .query(Integer.class)
                .single();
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

    /** Uma conta de cliente com perfil; com {@code professional}, também com o cadastro de profissional. */
    private UUID account(boolean professional) throws Exception {
        UUID account = UUID.randomUUID();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        if (professional) {
            recordProfessional.registered(account, ProfessionalType.PERSONAL_TRAINER, "Paula", T0);
        }
        return account;
    }

    private void deleteAccount(UUID account) throws Exception {
        mvc.perform(delete("/clients/me").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isNoContent());
    }

    // O pagamento confirmado grava o fim do período pago; o evento sem paidUntil (de volta ao Início) o limpa.
    @Test
    void theEventProjectsThePaidUntilAndAnEventWithoutItClearsIt() throws Exception {
        UUID professional = UUID.randomUUID();
        Instant paid = T0.plus(Duration.ofDays(31));

        consume(professional, paid, T0);
        assertThat(row(professional)).contains(new Row(Optional.of(paid), T0));

        Instant later = T0.plus(Duration.ofDays(40));
        consume(professional, null, later);
        assertThat(row(professional)).contains(new Row(Optional.empty(), later));
    }

    @Test
    void redeliveryOfTheSameEventDoesNotRunTheHandlerAgain() throws Exception {
        UUID professional = UUID.randomUUID();
        Instant first = T0.plus(Duration.ofDays(31));
        String eventId = UUID.randomUUID().toString();
        publish(eventId, payload(professional, first, T0));
        await(() -> first.equals(paidUntil(professional)), "primeira entrega");

        // Reentrega com o mesmo id e um período mais longo, mais novo, para provar que o handler não rodou de novo.
        publish(eventId, payload(professional, first.plus(Duration.ofDays(365)), T0.plusSeconds(60)));
        Thread.sleep(1_500);

        assertThat(processed(eventId)).isEqualTo(1);
        assertThat(row(professional)).contains(new Row(Optional.of(first), T0));
    }

    @Test
    void anOlderEventArrivingLateIsIgnoredAndOneWithTheSameInstantApplies() throws Exception {
        UUID professional = UUID.randomUUID();
        Instant newer = T0.plus(Duration.ofDays(60));
        consume(professional, newer, T0);

        // O atrasado, nem com período pago nem sem ele, volta o plano.
        consume(professional, T0.plus(Duration.ofDays(30)), T0.minusSeconds(60));
        consume(professional, null, T0.minusSeconds(30));
        assertThat(row(professional)).contains(new Row(Optional.of(newer), T0));

        // O mesmo instante ainda vale (o último a chegar), e um mais novo também.
        Instant same = T0.plus(Duration.ofDays(61));
        consume(professional, same, T0);
        assertThat(row(professional)).contains(new Row(Optional.of(same), T0));
        consume(professional, null, T0.plusSeconds(1));
        assertThat(row(professional)).contains(new Row(Optional.empty(), T0.plusSeconds(1)));
    }

    // A republicação do account-service chega com os mesmos valores e um instante novo: a projeção não muda de estado.
    @Test
    void theRepublishedEventKeepsThePaidUntil() throws Exception {
        UUID professional = UUID.randomUUID();
        Instant paid = T0.plus(Duration.ofDays(31));
        consume(professional, paid, T0);

        consume(professional, paid, T0.plus(Duration.ofDays(2)));

        assertThat(paidUntil(professional)).isEqualTo(paid);
    }

    // Só a conta sem cadastro de profissional perde a linha; a que também é de profissional fica com ela (ADR-012).
    @Test
    void theRowLeavesWithTheAccountUnlessItIsAlsoAProfessionalAccount() throws Exception {
        UUID clientOnly = account(false);
        UUID both = account(true);
        Instant paid = T0.plus(Duration.ofDays(31));
        consume(clientOnly, paid, T0);
        consume(both, paid, T0);

        deleteAccount(clientOnly);
        deleteAccount(both);

        assertThat(row(clientOnly)).isEmpty();
        assertThat(paidUntil(both)).isEqualTo(paid);

        // Depois da exclusão, o lado profissional que continua segue recebendo o evento.
        Instant renewed = paid.plus(Duration.ofDays(31));
        consume(both, renewed, T0.plus(Duration.ofDays(31)));
        assertThat(paidUntil(both)).isEqualTo(renewed);
    }

    /** JSON fora do contrato ou sem campo obrigatório: tentar de novo não resolve. */
    @Test
    void eventOutsideTheContractGoesToTheDeadLetterQueue() {
        for (String template : List.of("""
                {"professionalId": "%s", "active": true, "paidUntil": "amanhã", "occurredAt": "2026-12-01T10:00:00Z"}
                """, """
                {"professionalId": "%s", "active": true}
                """, """
                {"active": true, "occurredAt": "2026-12-01T10:00:00Z", "note": "%s"}
                """)) {
            UUID professional = UUID.randomUUID();
            publish(UUID.randomUUID().toString(), template.formatted(professional));

            Message dead = null;
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (dead == null && System.nanoTime() < deadline) {
                Message received = rabbit.receive(DEAD_LETTER_QUEUE, 500);
                if (received != null
                        && new String(received.getBody(), StandardCharsets.UTF_8).contains(professional.toString())) {
                    dead = received;
                }
            }
            assertThat(dead).as("mensagem na fila de mensagens mortas").isNotNull();
            assertThat(row(professional)).isEmpty();
        }
    }

    /** O exemplo publicado no contrato (ENGENHARIA §9), com os campos que o client-service não lê, é consumido. */
    @Test
    void theContractExampleIsConsumed() throws Exception {
        String example = EventContracts.example(EventContract.SUBSCRIPTION_CHANGED_V1);
        UUID professional =
                UUID.fromString(json.readTree(example).get("professionalId").asString());

        publish(UUID.randomUUID().toString(), example);

        await(() -> paidUntil(professional) != null, "exemplo do contrato projetado");
        assertThat(paidUntil(professional))
                .isEqualTo(Instant.parse(json.readTree(example).get("paidUntil").asString()));
    }

    /** As constraints da V31, por escrita direta: a PK é o alvo do upsert, e sem data a comparação de ordem dá nulo. */
    @Test
    void databaseRejectsPaidPlansOutsideTheRules() {
        UUID existing = UUID.randomUUID();
        Timestamp at = Timestamp.from(T0);
        insertPaidPlan(existing, at, at);

        assertThatThrownBy(() -> insertPaidPlan(existing, null, at))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("professional_paid_plan_pkey");
        assertThatThrownBy(() -> insertPaidPlan(UUID.randomUUID(), at, null))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("\"occurred_at\"");
        insertPaidPlan(UUID.randomUUID(), null, at);
    }

    private void insertPaidPlan(UUID professional, Timestamp paidUntil, Timestamp occurredAt) {
        jdbc.sql("""
                        insert into professional_paid_plan (professional_id, paid_until, occurred_at)
                        values (:id, :paid, :at)
                        """)
                .param("id", professional)
                .param("paid", paidUntil)
                .param("at", occurredAt)
                .update();
    }
}

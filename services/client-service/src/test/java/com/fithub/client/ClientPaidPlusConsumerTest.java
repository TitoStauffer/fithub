package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.ClientEntitlements;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.hamcrest.Matchers;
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
 * Consumidor do {@code PlusDoClienteAlterado} (DEV-0305): o Plus pago entra no direito do cliente, que é republicado; o
 * consumidor é idempotente, ignora evento atrasado e não recria o dado de conta excluída.
 */
@Import(ClientApiFakes.class)
class ClientPaidPlusConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.account";
    private static final String ROUTING_KEY = "account.client-plus-changed.v1";
    private static final String DEAD_LETTER_QUEUE = "client.client-plus-changed.dlq";
    private static final String ENTITLEMENT = "client.entitlement-changed.v1";

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    @Autowired
    Clock clock;

    @Autowired
    RecordProfessional recordProfessional;

    @Autowired
    ClientEntitlements clientEntitlements;

    private void publish(String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, ROUTING_KEY, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    /** Publica e espera o consumidor processar o evento. */
    private void consume(String client, Instant paidUntil, Instant occurredAt) throws InterruptedException {
        String eventId = UUID.randomUUID().toString();
        publish(eventId, payload(client, paidUntil, occurredAt));
        await(() -> processed(eventId) == 1, "evento processado");
    }

    private static String payload(String client, Instant paidUntil, Instant occurredAt) {
        return """
                {"clientId": "%s", "paidUntil": "%s", "occurredAt": "%s"}
                """.formatted(client, paidUntil, occurredAt);
    }

    private Instant paidUntil(String client) {
        return jdbc.sql("select paid_until from client_paid_plus where client_id = :id")
                .param("id", UUID.fromString(client))
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional()
                .orElse(null);
    }

    private int processed(String eventId) {
        return jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                .param("id", UUID.fromString(eventId))
                .query(Integer.class)
                .single();
    }

    private List<String> entitlementEvents(String client) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = :key and payload ->> 'clientId' = :client
                         order by sequence
                        """)
                .param("key", ENTITLEMENT)
                .param("client", client)
                .query(String.class)
                .list();
    }

    private String lastEntitlement(String client) {
        List<String> events = entitlementEvents(client);
        assertThat(events).isNotEmpty();
        String last = events.getLast();
        assertThat(EventContracts.validate(EventContract.CLIENT_ENTITLEMENT_CHANGED_V1, last))
                .isEmpty();
        return last;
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

    private String client() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    /** Aceita um vínculo com um personal novo pelo código pessoal e devolve o id do vínculo. */
    private String link(String client) throws Exception {
        String professional = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(professional),
                ProfessionalType.PERSONAL_TRAINER,
                "Rui",
                Instant.parse("2026-11-20T10:00:00Z"));
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(professional))
                .query(String.class)
                .single();
        return json.readTree(mvc.perform(post("/links")
                                .header("Authorization", "Bearer conta-" + client)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(("{\"code\": \"%s\", " + AcceptBodies.CONSENT + "}").formatted(code)))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
    }

    /** Encerra o vínculo direto no banco, no instante dado: os 30 dias de Plus contam dali. */
    private void endedAt(String linkId, Instant at) {
        jdbc.sql("update client_link set status = 'ENDED', ended_at = :at, ended_by = 'CLIENT' where id = :id")
                .param("at", Timestamp.from(at))
                .param("id", UUID.fromString(linkId))
                .update();
    }

    private void expectEntitlement(String client, String plan, String reason, Instant plusUntil) throws Exception {
        var result = mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value(plan));
        if (reason == null) {
            result.andExpect(jsonPath("$").value(Matchers.not(Matchers.hasKey("reason"))));
        } else {
            result.andExpect(jsonPath("$.reason").value(reason));
        }
        result.andExpect(jsonPath("$.plusUntil").value(plusUntil.toString()));
    }

    @Test
    void aConfirmedPaymentMakesTheClientPlusAndRepublishesTheEntitlement() throws Exception {
        String client = client();
        Instant paid = clock.instant().plus(Duration.ofDays(31));

        consume(client, paid, clock.instant());

        assertThat(paidUntil(client)).isEqualTo(paid);
        expectEntitlement(client, "PLUS", "PAID", paid);
        String event = lastEntitlement(client);
        assertThat((Boolean) JsonPath.read(event, "$.linked")).isFalse();
        assertThat((String) JsonPath.read(event, "$.plusUntil")).isEqualTo(paid.toString());
        assertThat((String) JsonPath.read(event, "$.occurredAt"))
                .isEqualTo(clock.instant().toString());
    }

    // O estorno (ou chargeback) chega com o paidUntil no instante do evento: o pago some, os 30 dias do vínculo ficam.
    @Test
    void aRefundEndsThePaidPlusButKeepsTheThirtyDaysAfterTheLink() throws Exception {
        String client = client();
        String linkId = link(client);
        Instant afterLink = clock.instant().minus(Duration.ofDays(10)).plus(ClientEntitlement.PLUS_AFTER_LINK);
        endedAt(linkId, clock.instant().minus(Duration.ofDays(10)));
        Instant paid = clock.instant().plus(Duration.ofDays(300));
        consume(client, paid, clock.instant().minus(Duration.ofDays(2)));
        expectEntitlement(client, "PLUS", "PAID", paid);

        consume(
                client,
                clock.instant().minus(Duration.ofDays(1)),
                clock.instant().minus(Duration.ofDays(1)));

        expectEntitlement(client, "PLUS", "AFTER_LINK", afterLink);
        assertThat((String) JsonPath.read(lastEntitlement(client), "$.plusUntil"))
                .isEqualTo(afterLink.toString());
    }

    @Test
    void aRefundWithoutLinksLeavesTheClientFree() throws Exception {
        String client = client();
        consume(
                client,
                clock.instant().plus(Duration.ofDays(31)),
                clock.instant().minus(Duration.ofDays(3)));

        Instant refundedAt = clock.instant().minus(Duration.ofHours(1));
        consume(client, refundedAt, refundedAt);

        expectEntitlement(client, "FREE", null, refundedAt);
    }

    // Os 30 dias e o pago ao mesmo tempo: vale o que termina mais tarde, com o motivo dele; o vínculo ativo vem antes.
    @Test
    void theLatestEndBetweenThePaidPlusAndTheThirtyDaysWins() throws Exception {
        String client = client();
        String linkId = link(client);
        endedAt(linkId, clock.instant().minus(Duration.ofDays(5)));
        Instant afterLink = clock.instant().minus(Duration.ofDays(5)).plus(ClientEntitlement.PLUS_AFTER_LINK);

        consume(client, afterLink.minus(Duration.ofDays(3)), clock.instant().minus(Duration.ofDays(3)));
        expectEntitlement(client, "PLUS", "AFTER_LINK", afterLink);

        consume(client, afterLink, clock.instant().minus(Duration.ofDays(2)));
        // No empate, o pago.
        expectEntitlement(client, "PLUS", "PAID", afterLink);

        Instant later = afterLink.plus(Duration.ofDays(20));
        consume(client, later, clock.instant().minus(Duration.ofDays(1)));
        expectEntitlement(client, "PLUS", "PAID", later);

        String active = link(client);
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("LINKED"));
        assertThat(active).isNotBlank();
    }

    @Test
    void redeliveryOfTheSameEventDoesNotRunTheHandlerAgain() throws Exception {
        String client = client();
        Instant first = clock.instant().plus(Duration.ofDays(31));
        String eventId = UUID.randomUUID().toString();
        publish(eventId, payload(client, first, clock.instant()));
        await(() -> first.equals(paidUntil(client)), "primeira entrega");
        int events = entitlementEvents(client).size();

        // Reentrega com o mesmo id e um Plus mais longo, mais novo, para provar que o handler não rodou de novo.
        publish(
                eventId,
                payload(
                        client,
                        first.plus(Duration.ofDays(365)),
                        clock.instant().plusSeconds(60)));
        Thread.sleep(1_500);

        assertThat(processed(eventId)).isEqualTo(1);
        assertThat(paidUntil(client)).isEqualTo(first);
        assertThat(entitlementEvents(client)).hasSize(events);
    }

    @Test
    void anOlderEventArrivingLateIsIgnoredAndDoesNotRepublish() throws Exception {
        String client = client();
        Instant newer = clock.instant().plus(Duration.ofDays(60));
        consume(client, newer, clock.instant());
        int events = entitlementEvents(client).size();

        consume(
                client,
                clock.instant().plus(Duration.ofDays(30)),
                clock.instant().minusSeconds(60));

        assertThat(paidUntil(client)).isEqualTo(newer);
        assertThat(entitlementEvents(client)).hasSize(events);

        // Um evento com o mesmo instante ainda vale (o último a chegar), e um mais novo também.
        Instant same = clock.instant().plus(Duration.ofDays(61));
        consume(client, same, clock.instant());
        assertThat(paidUntil(client)).isEqualTo(same);
        assertThat(entitlementEvents(client)).hasSize(events + 1);
    }

    // A conta excluída não volta a ter o dado: o evento atrasado do Plus não recria a linha nem publica o direito.
    @Test
    void anEventUpToTheDeletionIsIgnoredAndALaterOneApplies() throws Exception {
        String client = client();
        consume(
                client,
                clock.instant().plus(Duration.ofDays(31)),
                clock.instant().minus(Duration.ofDays(1)));
        assertThat(paidUntil(client)).isNotNull();

        mvc.perform(delete("/clients/me").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        assertThat(paidUntil(client)).isNull();
        int events = entitlementEvents(client).size();

        // O relógio dos testes é fixo: a exclusão foi gravada em clock.instant().
        consume(
                client,
                clock.instant().plus(Duration.ofDays(400)),
                clock.instant().minus(Duration.ofMinutes(1)));
        consume(client, clock.instant().plus(Duration.ofDays(400)), clock.instant());

        assertThat(paidUntil(client)).isNull();
        assertThat(entitlementEvents(client)).hasSize(events);

        // A conta que também é de profissional mantém o id e assina de novo depois da exclusão.
        Instant paid = clock.instant().plus(Duration.ofDays(31));
        consume(client, paid, clock.instant().plus(Duration.ofSeconds(1)));

        assertThat(paidUntil(client)).isEqualTo(paid);
        assertThat(entitlementEvents(client)).hasSize(events + 1);
    }

    @Test
    void theExportCarriesThePaidPlus() throws Exception {
        String client = client();
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").value(Matchers.not(Matchers.hasKey("paidPlusUntil"))));
        Instant paid = clock.instant().plus(Duration.ofDays(31));

        consume(client, paid, clock.instant());

        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidPlusUntil").value(paid.toString()));
    }

    // A republicação por versão também alcança quem só tem o Plus pago, sem nenhum vínculo.
    @Test
    void theRepublicationReachesClientsWithOnlyThePaidPlus() throws Exception {
        String client = client();
        consume(client, clock.instant().plus(Duration.ofDays(31)), clock.instant());
        int events = entitlementEvents(client).size();
        int next = jdbc.sql("select version from client_entitlement_publication")
                        .query(Integer.class)
                        .optional()
                        .orElse(0)
                + 1;

        assertThat(clientEntitlements.republishIfBehind(next)).isPositive();

        assertThat(entitlementEvents(client)).hasSize(events + 1);
    }

    /**
     * JSON fora do contrato ou sem campo obrigatório: tentar de novo não resolve. Sem spy do caso de uso, para o
     * contexto do Spring ser o compartilhado (aprendizado pool-de-conexoes-por-contexto); as guardas, uma a uma, estão
     * no {@code ClientPlusChangedListenerGuardsTest}.
     */
    @Test
    void eventOutsideTheContractGoesToTheDeadLetterQueue() {
        for (String template : List.of("""
                {"clientId": "%s", "paidUntil": "amanhã", "occurredAt": "2026-12-01T10:00:00Z"}
                """, """
                {"clientId": "%s", "occurredAt": "2026-12-01T10:00:00Z"}
                """, """
                {"clientId": "%s", "paidUntil": "2027-01-09T03:00:00Z"}
                """, """
                {"paidUntil": "2027-01-09T03:00:00Z", "occurredAt": "2026-12-01T10:00:00Z", "note": "%s"}
                """)) {
            UUID client = UUID.randomUUID();
            publish(UUID.randomUUID().toString(), template.formatted(client));

            Message dead = null;
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (dead == null && System.nanoTime() < deadline) {
                Message received = rabbit.receive(DEAD_LETTER_QUEUE, 500);
                if (received != null
                        && new String(received.getBody(), StandardCharsets.UTF_8).contains(client.toString())) {
                    dead = received;
                }
            }
            assertThat(dead).as("mensagem na fila de mensagens mortas").isNotNull();
            assertThat(paidUntil(client.toString())).isNull();
        }
    }

    /** As constraints da V25, por escrita direta: a PK é o alvo do upsert, e sem data a comparação de ordem dá nulo. */
    @Test
    void databaseRejectsPaidPlusOutsideTheRules() {
        UUID existing = UUID.randomUUID();
        Timestamp at = Timestamp.from(clock.instant());
        insertPaidPlus(existing, at, at);

        assertThatThrownBy(() -> insertPaidPlus(existing, at, at)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> insertPaidPlus(UUID.randomUUID(), null, at))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> insertPaidPlus(UUID.randomUUID(), at, null))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private void insertPaidPlus(UUID client, Timestamp paidUntil, Timestamp occurredAt) {
        jdbc.sql("insert into client_paid_plus (client_id, paid_until, occurred_at) values (:id, :paid, :at)")
                .param("id", client)
                .param("paid", paidUntil)
                .param("at", occurredAt)
                .update();
    }

    /** O exemplo publicado no contrato (ENGENHARIA §9) passa pelo consumidor. */
    @Test
    void theContractExampleIsConsumed() throws Exception {
        String example = EventContracts.example(EventContract.CLIENT_PLUS_CHANGED_V1);
        String client = json.readTree(example).get("clientId").asString();

        publish(UUID.randomUUID().toString(), example);

        await(() -> paidUntil(client) != null, "exemplo do contrato projetado");
        assertThat(paidUntil(client))
                .isEqualTo(Instant.parse(json.readTree(example).get("paidUntil").asString()));
    }
}

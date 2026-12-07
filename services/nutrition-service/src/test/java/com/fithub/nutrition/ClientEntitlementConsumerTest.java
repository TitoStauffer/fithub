package com.fithub.nutrition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.nutrition.application.ClientPlan;
import com.fithub.nutrition.application.EraseDeletedClient;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Consumo do {@code DireitoDoClienteAlterado} no nutrition (DEV-0292): o plano do cliente pelas datas, o mais novo por
 * {@code occurredAt} (no empate, o último a chegar), payload fora do contrato e a conta excluída.
 */
class ClientEntitlementConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.client";
    private static final String ROUTING_KEY = "client.entitlement-changed.v1";

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ClientPlan clientPlan;

    @Autowired
    EraseDeletedClient eraseDeletedClient;

    @Autowired
    TransactionTemplate transaction;

    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Sao_Paulo"));
    }

    private String publish(String payload) {
        String eventId = UUID.randomUUID().toString();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, ROUTING_KEY, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
        return eventId;
    }

    /** Publica o evento conferido contra o contrato e espera o consumo. */
    private void entitlement(UUID client, LocalDate linkedUntil, Instant plusUntil, String occurredAt)
            throws InterruptedException {
        String payload = "{\"clientId\": \"%s\", \"linked\": %s%s%s, \"occurredAt\": \"%s\"}"
                .formatted(
                        client,
                        linkedUntil != null,
                        linkedUntil == null ? "" : ", \"linkedUntil\": \"" + linkedUntil + "\"",
                        plusUntil == null ? "" : ", \"plusUntil\": \"" + plusUntil + "\"",
                        occurredAt);
        assertThat(EventContracts.validate(EventContract.CLIENT_ENTITLEMENT_CHANGED_V1, payload))
                .isEmpty();
        String eventId = publish(payload);
        await(() -> processed(eventId), "evento processado");
    }

    private boolean processed(String eventId) {
        return jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                        .param("id", UUID.fromString(eventId))
                        .query(Integer.class)
                        .single()
                == 1;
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

    private int rows(UUID client) {
        return jdbc.sql("select count(*) from client_entitlement where client_id = :id")
                .param("id", client)
                .query(Integer.class)
                .single();
    }

    @Test
    void aClientWithoutAnyEntitlementIsOnTheFreePlan() {
        assertThat(clientPlan.isFree(UUID.randomUUID())).isTrue();
    }

    @Test
    void anActiveFollowUpIsPlusUntilItsLastDayAndFreeAfterIt() throws Exception {
        UUID today = UUID.randomUUID();
        UUID yesterday = UUID.randomUUID();
        entitlement(today, today(), null, "2026-12-01T10:00:00Z");
        entitlement(yesterday, today().minusDays(1), null, "2026-12-01T10:00:00Z");

        assertThat(clientPlan.isFree(today)).isFalse();
        assertThat(clientPlan.isFree(yesterday)).isTrue();
    }

    @Test
    void thePlusOutsideTheLinkCountsUntilItsInstant() throws Exception {
        UUID ahead = UUID.randomUUID();
        UUID past = UUID.randomUUID();
        entitlement(ahead, null, Instant.now().plus(Duration.ofDays(3)), "2026-12-01T10:00:00Z");
        entitlement(past, null, Instant.now().minus(Duration.ofMinutes(1)), "2026-12-01T10:00:00Z");

        assertThat(clientPlan.isFree(ahead)).isFalse();
        assertThat(clientPlan.isFree(past)).isTrue();
    }

    @Test
    void anOlderEventDoesNotUndoTheNewerOne() throws Exception {
        UUID client = UUID.randomUUID();
        entitlement(client, null, null, "2026-12-01T12:00:00Z");
        entitlement(client, today().plusDays(30), null, "2026-12-01T11:00:00Z");

        assertThat(clientPlan.isFree(client)).isTrue();
    }

    /** A troca de profissional grava o encerramento e o aceite na mesma transação, com o mesmo instante. */
    @Test
    void withTheSameInstantTheLastEventToArriveWins() throws Exception {
        UUID client = UUID.randomUUID();
        entitlement(client, null, null, "2026-12-01T12:00:00Z");
        entitlement(client, today().plusDays(30), null, "2026-12-01T12:00:00Z");

        assertThat(clientPlan.isFree(client)).isFalse();
    }

    @Test
    void anEntitlementWithoutLinkedGoesToTheDeadLetterQueue() throws Exception {
        UUID client = UUID.randomUUID();
        publish("{\"clientId\": \"%s\", \"occurredAt\": \"2026-12-01T12:00:00Z\"}".formatted(client));

        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        boolean dead = false;
        while (!dead && System.nanoTime() < deadline) {
            Message received = rabbit.receive("nutrition.client-events.dlq", 500);
            dead = received != null
                    && new String(received.getBody(), StandardCharsets.UTF_8).contains(client.toString());
        }
        assertThat(dead).as("evento sem linked na fila de mensagens mortas").isTrue();
        assertThat(rows(client)).isZero();
    }

    /**
     * O direito gravado ao encerrar os vínculos da exclusão, com o instante dela, não volta a guardar o id. Os instantes
     * são relativos ao relógio real, porque o expurgo da lista de contas excluídas roda com ele (Code Review do PR
     * #494).
     */
    @Test
    void theEntitlementOfADeletedAccountIsErasedAndNotWrittenAgain() throws Exception {
        UUID client = UUID.randomUUID();
        Instant deletedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        entitlement(
                client,
                today().plusDays(30),
                null,
                deletedAt.minus(1, ChronoUnit.HOURS).toString());
        // Em produção, o consumo idempotente abre a transação; a exclusão apaga as fotos depois do commit.
        transaction.executeWithoutResult(status -> eraseDeletedClient.accountDeleted(client, deletedAt));
        assertThat(rows(client)).isZero();

        entitlement(client, null, null, deletedAt.toString());

        assertThat(rows(client)).isZero();
    }

    /** Uma linha por cliente: é o alvo do on conflict da projeção (Code Review do PR #494). */
    @Test
    void theDatabaseKeepsOneEntitlementPerClient() {
        UUID client = UUID.randomUUID();
        String insert = "insert into client_entitlement (client_id, occurred_at) values (:id, now())";
        jdbc.sql(insert).param("id", client).update();

        assertThatThrownBy(() -> jdbc.sql(insert).param("id", client).update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("client_entitlement_pkey");
    }

    @Test
    void theDatabaseRequiresTheInstantOfTheEntitlement() {
        assertThatThrownBy(() -> jdbc.sql("insert into client_entitlement (client_id, occurred_at) values (:id, :at)")
                        .param("id", UUID.randomUUID())
                        .param("at", (Timestamp) null)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}

package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Consumidor dos eventos do client-service no health (DEV-0316, ADR-019, item 2): vínculos dos dois tipos, com a data
 * do acompanhamento, e o direito do cliente (o Plus); idempotência, eventos fora de ordem, payload fora do contrato e
 * o descarte dos eventos de quem excluiu a conta. Os instantes de quem está na lista de contas excluídas são relativos
 * ao relógio real, porque o expurgo da lista roda com ele (aprendizado data-de-teste-relativa-ao-relogio-do-codigo).
 */
class ClientEventsConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.client";
    private static final String DEAD_LETTER_QUEUE = "health.client-events.dlq";

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    /** Um vínculo do teste: ids e o tipo do profissional no contrato. */
    record Link(UUID linkId, UUID clientId, UUID professionalId, String type) {

        static Link of(String type) {
            return new Link(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), type);
        }

        Link forClient(UUID client) {
            return new Link(UUID.randomUUID(), client, UUID.randomUUID(), type);
        }
    }

    /** Linha da projeção de um vínculo. */
    record Projected(String type, String status, LocalDate followUpUntil, boolean activated) {}

    private String publish(String routingKey, String payload) {
        return publish(routingKey, UUID.randomUUID().toString(), payload);
    }

    private String publish(String routingKey, String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, routingKey, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
        return eventId;
    }

    private static String linkPayload(Link link, String extra, Object occurredAt) {
        return """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "%s"%s,
                 "occurredAt": "%s"}
                """.formatted(link.linkId(), link.clientId(), link.professionalId(), link.type(), extra, occurredAt);
    }

    private String activate(Link link, LocalDate until, Object occurredAt) {
        String date = until == null ? "" : ", \"followUpUntil\": \"" + until + "\"";
        String payload = linkPayload(link, ", \"consentScope\": [\"profile\"]" + date, occurredAt);
        assertThat(EventContracts.validate(EventContract.LINK_ACTIVATED_V1, payload))
                .isEmpty();
        return publish("client.link-activated.v1", payload);
    }

    private String renew(Link link, LocalDate until, Object occurredAt) {
        String payload = linkPayload(link, ", \"followUpUntil\": \"" + until + "\"", occurredAt);
        assertThat(EventContracts.validate(EventContract.LINK_RENEWED_V1, payload))
                .isEmpty();
        return publish("client.link-renewed.v1", payload);
    }

    private String end(Link link, String endedBy, Object occurredAt) {
        String payload = linkPayload(link, ", \"endedBy\": \"" + endedBy + "\"", occurredAt);
        assertThat(EventContracts.validate(EventContract.LINK_ENDED_V1, payload))
                .isEmpty();
        return publish("client.link-ended.v1", payload);
    }

    private String entitlement(UUID client, LocalDate linkedUntil, Instant plusUntil, Object occurredAt) {
        String payload = "{\"clientId\": \"%s\", \"linked\": %s%s%s, \"occurredAt\": \"%s\"}"
                .formatted(
                        client,
                        linkedUntil != null,
                        linkedUntil == null ? "" : ", \"linkedUntil\": \"" + linkedUntil + "\"",
                        plusUntil == null ? "" : ", \"plusUntil\": \"" + plusUntil + "\"",
                        occurredAt);
        assertThat(EventContracts.validate(EventContract.CLIENT_ENTITLEMENT_CHANGED_V1, payload))
                .isEmpty();
        return publish("client.entitlement-changed.v1", payload);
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

    private void awaitProcessed(String eventId) throws InterruptedException {
        await(() -> processed(eventId), "evento processado");
    }

    /** Espera a mensagem com o marcador chegar à fila de mensagens mortas. */
    private void awaitDead(String marker) {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Message received = rabbit.receive(DEAD_LETTER_QUEUE, 500);
            if (received != null && new String(received.getBody(), StandardCharsets.UTF_8).contains(marker)) {
                return;
            }
        }
        throw new AssertionError("mensagem não chegou à fila de mensagens mortas: " + marker);
    }

    private List<Projected> projected(UUID linkId) {
        return jdbc.sql("""
                        select professional_type, status, follow_up_until, activated_at is not null as activated
                          from client_link where link_id = :id
                        """)
                .param("id", linkId)
                .query((row, index) -> new Projected(
                        row.getString("professional_type"),
                        row.getString("status"),
                        row.getObject("follow_up_until", LocalDate.class),
                        row.getBoolean("activated")))
                .list();
    }

    private int count(String table, UUID client) {
        // Nome de tabela fixo deste teste, nunca entrada externa.
        return jdbc.sql("select count(*) from " + table + " where client_id = :id")
                .param("id", client)
                .query(Integer.class)
                .single();
    }

    /** O direito guardado: o último dia do vínculo e o fim do Plus. */
    private List<Object> storedEntitlement(UUID client) {
        return jdbc.sql("select linked_until, plus_until from client_entitlement where client_id = :id")
                .param("id", client)
                .query((row, index) -> {
                    Timestamp plusUntil = row.getTimestamp("plus_until");
                    return Arrays.<Object>asList(
                            row.getObject("linked_until", LocalDate.class),
                            plusUntil == null ? null : plusUntil.toInstant());
                })
                .single();
    }

    private void insertDeleted(UUID client, Instant deletedAt) {
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:c, :at)")
                .param("c", client)
                .param("at", Timestamp.from(deletedAt))
                .update();
    }

    // --- Vínculos ---

    // O health projeta os dois tipos e guarda o tipo (ADR-019, item 2); o corte do que cada um vê é na leitura.
    @Test
    void linksOfBothProfessionalTypesAreProjectedWithTheirType() throws Exception {
        Link personal = Link.of("personal_trainer");
        Link nutritionist = new Link(UUID.randomUUID(), personal.clientId(), UUID.randomUUID(), "nutritionist");
        LocalDate until = LocalDate.parse("2027-03-01");

        awaitProcessed(activate(personal, until, "2026-12-01T12:00:00Z"));
        awaitProcessed(activate(nutritionist, null, "2026-12-01T12:00:00Z"));

        assertThat(projected(personal.linkId()))
                .containsExactly(new Projected("PERSONAL_TRAINER", "ACTIVE", until, true));
        assertThat(projected(nutritionist.linkId()))
                .containsExactly(new Projected("NUTRITIONIST", "ACTIVE", null, true));
    }

    @Test
    void anEndingByTheClientOrByTheSystemEndsTheLink() throws Exception {
        Link byClient = Link.of("nutritionist");
        Link bySystem = Link.of("personal_trainer");
        awaitProcessed(activate(byClient, null, "2026-12-01T12:00:00Z"));
        awaitProcessed(activate(bySystem, null, "2026-12-01T12:00:00Z"));

        awaitProcessed(end(byClient, "client", "2026-12-02T12:00:00Z"));
        awaitProcessed(end(bySystem, "system", "2026-12-02T12:00:00Z"));

        assertThat(projected(byClient.linkId())).containsExactly(new Projected("NUTRITIONIST", "ENDED", null, true));
        assertThat(projected(bySystem.linkId()))
                .containsExactly(new Projected("PERSONAL_TRAINER", "ENDED", null, true));
    }

    // Encerramento que chega antes da ativação vence; a ativação atrasada, a reentrega e a renovação não reativam.
    @Test
    void anEndingWinsOverALateActivationARedeliveryAndARenewal() throws Exception {
        Link link = Link.of("personal_trainer");
        awaitProcessed(end(link, "professional", "2026-12-02T12:00:00Z"));

        String activation = activate(link, null, "2026-12-01T12:00:00Z");
        awaitProcessed(activation);
        // Reentrega da mesma ativação, com o mesmo id: o consumo idempotente não a aplica de novo.
        publish(
                "client.link-activated.v1",
                activation,
                linkPayload(link, ", \"consentScope\": [\"profile\"]", "2026-12-01T12:00:00Z"));
        awaitProcessed(renew(link, LocalDate.parse("2027-03-01"), "2026-12-03T12:00:00Z"));

        assertThat(projected(link.linkId())).extracting(Projected::status).containsExactly("ENDED");
    }

    // A renovação chega antes da ativação: cria o vínculo ativo, e a ativação atrasada e a renovação mais antiga não
    // voltam a data.
    @Test
    void anOlderActivationOrRenewalNeverMovesBackTheDateOfANewerRenewal() throws Exception {
        Link link = Link.of("nutritionist");
        LocalDate renewed = LocalDate.parse("2027-06-01");

        awaitProcessed(renew(link, renewed, "2026-12-05T12:00:00Z"));
        awaitProcessed(activate(link, LocalDate.parse("2027-01-01"), "2026-12-01T12:00:00Z"));
        awaitProcessed(renew(link, LocalDate.parse("2027-02-01"), "2026-12-03T12:00:00Z"));

        assertThat(projected(link.linkId())).containsExactly(new Projected("NUTRITIONIST", "ACTIVE", renewed, true));
    }

    @Test
    void aNewerRenewalMovesTheDateForward() throws Exception {
        Link link = Link.of("personal_trainer");
        awaitProcessed(activate(link, LocalDate.parse("2027-01-01"), "2026-12-01T12:00:00Z"));

        awaitProcessed(renew(link, LocalDate.parse("2027-04-01"), "2026-12-20T12:00:00Z"));

        assertThat(projected(link.linkId()))
                .extracting(Projected::followUpUntil)
                .containsExactly(LocalDate.parse("2027-04-01"));
    }

    // Ativação com data depois de uma sem data (o evento de antes da DEV-0240 reentregue): a data entra.
    @Test
    void anActivationWithTheDateFillsTheDateOfALinkProjectedWithoutIt() throws Exception {
        Link link = Link.of("nutritionist");
        awaitProcessed(activate(link, null, "2026-12-01T12:00:00Z"));

        awaitProcessed(activate(link, LocalDate.parse("2027-01-15"), "2026-12-01T12:00:00Z"));

        assertThat(projected(link.linkId()))
                .extracting(Projected::followUpUntil)
                .containsExactly(LocalDate.parse("2027-01-15"));
    }

    // A renovação de um vínculo projetado sem data (de antes da DEV-0240) dá o prazo ao acesso (aprendizado
    // cada-condicao-da-consulta-tem-mutante, PR #452): o termo "sem data guardada" do where da renovação.
    @Test
    void aRenewalGivesTheDateToALinkProjectedWithoutIt() throws Exception {
        Link link = Link.of("personal_trainer");
        awaitProcessed(activate(link, null, "2026-12-01T12:00:00Z"));

        awaitProcessed(renew(link, LocalDate.parse("2027-02-01"), "2026-12-02T12:00:00Z"));

        assertThat(projected(link.linkId()))
                .containsExactly(new Projected("PERSONAL_TRAINER", "ACTIVE", LocalDate.parse("2027-02-01"), true));
    }

    // Um segundo encerramento do mesmo vínculo (outro evento, mais novo) não muda o instante do primeiro.
    @Test
    void aSecondEndingKeepsTheInstantOfTheFirst() throws Exception {
        Link link = Link.of("nutritionist");
        awaitProcessed(activate(link, null, "2026-12-01T12:00:00Z"));
        awaitProcessed(end(link, "client", "2026-12-02T12:00:00Z"));

        awaitProcessed(end(link, "system", "2026-12-05T12:00:00Z"));

        assertThat(jdbc.sql("select ended_at from client_link where link_id = :id")
                        .param("id", link.linkId())
                        .query(Timestamp.class)
                        .single()
                        .toInstant())
                .isEqualTo(Instant.parse("2026-12-02T12:00:00Z"));
    }

    @Test
    void aLinkEventWithValidJsonOutsideTheContractGoesToTheDeadLetterQueue() {
        Map<String, String> invalid =
                Map.of("tipo de profissional desconhecido", """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "outro",
                 "occurredAt": "2026-12-01T12:00:00Z"}
                """, "sem professionalId", """
                {"linkId": "%s", "clientId": "%s", "professionalType": "nutritionist",
                 "occurredAt": "2026-12-01T12:00:00Z", "ignorado": "%s"}
                """, "sem occurredAt", """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "nutritionist"}
                """);

        invalid.forEach((description, template) -> {
            UUID link = UUID.randomUUID();
            String eventId =
                    publish("client.link-activated.v1", template.formatted(link, UUID.randomUUID(), UUID.randomUUID()));

            awaitDead(link.toString());
            assertThat(projected(link)).as(description).isEmpty();
            // Mensagem rejeitada não conta como processada: descartar em silêncio seria perder o evento.
            assertThat(processed(eventId)).as(description).isFalse();
        });
    }

    @Test
    void theDatabaseRejectsAnUnknownTypeAndADateWithoutTheInstantOfItsEvent() {
        String insert = """
                insert into client_link (link_id, client_id, professional_id, professional_type, status, activated_at,
                    follow_up_until, follow_up_at)
                values (:id, :client, :professional, '%s', 'ACTIVE', now(), %s, null)
                """;
        assertThatThrownBy(() -> jdbc.sql(insert.formatted("PHYSIOTHERAPIST", "null"))
                        .param("id", UUID.randomUUID())
                        .param("client", UUID.randomUUID())
                        .param("professional", UUID.randomUUID())
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_type");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted("NUTRITIONIST", "current_date"))
                        .param("id", UUID.randomUUID())
                        .param("client", UUID.randomUUID())
                        .param("professional", UUID.randomUUID())
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_follow_up");
    }

    /**
     * Cada restrição da V2 por escrita direta no banco, sem passar pela projeção (aprendizado
     * check-com-in-em-coluna-anulavel): a chave do vínculo, alvo do {@code on conflict}, as colunas obrigatórias (as
     * CHECKs com {@code in} aceitariam o nulo), o status fora da lista e o encerramento sem o instante, ou o instante sem
     * o encerramento.
     */
    @Test
    void theLinkTableRejectsADuplicateLinkAndEmptyOrInconsistentColumns() {
        UUID link = UUID.randomUUID();
        String insert = """
                insert into client_link (link_id, client_id, professional_id, professional_type, status, ended_at)
                values (%s, %s, %s, %s, %s, %s)
                """;
        String id = "gen_random_uuid()";
        String type = "'NUTRITIONIST'";
        jdbc.sql(insert.formatted(":id", id, id, type, "'ACTIVE'", "null"))
                .param("id", link)
                .update();
        Map<String, String> rejected = new LinkedHashMap<>();
        rejected.put("client_link_pkey", insert.formatted(":id", id, id, type, "'ACTIVE'", "null"));
        rejected.put("client_id", insert.formatted(id, "null", id, type, "'ACTIVE'", "null"));
        rejected.put("professional_id", insert.formatted(id, id, "null", type, "'ACTIVE'", "null"));
        rejected.put("professional_type", insert.formatted(id, id, id, "null", "'ACTIVE'", "null"));
        rejected.put("\"status\"", insert.formatted(id, id, id, type, "null", "null"));
        rejected.put("ck_client_link_status", insert.formatted(id, id, id, type, "'PAUSED'", "null"));
        rejected.put("ck_client_link_ended", insert.formatted(id, id, id, type, "'ENDED'", "null"));

        rejected.forEach((expected, sql) -> assertThatThrownBy(
                        () -> jdbc.sql(sql).param("id", link).update())
                .as(expected)
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining(expected));
        // O instante do encerramento num vínculo ativo também é recusado pela mesma CHECK.
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(id, id, id, type, "'ACTIVE'", "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_ended");
    }

    // --- Direito do cliente (o Plus) ---

    @Test
    void theEntitlementKeepsTheLinkedDateAndThePlusUntil() throws Exception {
        UUID client = UUID.randomUUID();
        Instant plusUntil = Instant.parse("2027-01-10T15:00:00Z");

        awaitProcessed(entitlement(client, LocalDate.parse("2027-02-01"), plusUntil, "2026-12-01T12:00:00Z"));

        assertThat(storedEntitlement(client)).containsExactly(LocalDate.parse("2027-02-01"), plusUntil);
    }

    @Test
    void anOlderEntitlementDoesNotUndoTheNewerOne() throws Exception {
        UUID client = UUID.randomUUID();
        Instant plusUntil = Instant.parse("2027-01-10T15:00:00Z");
        awaitProcessed(entitlement(client, null, plusUntil, "2026-12-01T12:00:00Z"));

        awaitProcessed(entitlement(client, null, null, "2026-12-01T11:00:00Z"));

        assertThat(storedEntitlement(client)).containsExactly(null, plusUntil);
    }

    /** A troca de profissional grava o encerramento e o aceite na mesma transação, com o mesmo instante. */
    @Test
    void withTheSameInstantTheLastEntitlementToArriveWins() throws Exception {
        UUID client = UUID.randomUUID();
        awaitProcessed(entitlement(client, null, null, "2026-12-01T12:00:00Z"));

        awaitProcessed(entitlement(client, LocalDate.parse("2027-02-01"), null, "2026-12-01T12:00:00Z"));

        assertThat(storedEntitlement(client)).containsExactly(LocalDate.parse("2027-02-01"), null);
    }

    @Test
    void anEntitlementWithoutLinkedGoesToTheDeadLetterQueue() throws Exception {
        UUID client = UUID.randomUUID();
        String eventId = publish(
                "client.entitlement-changed.v1",
                "{\"clientId\": \"%s\", \"occurredAt\": \"2026-12-01T12:00:00Z\"}".formatted(client));

        awaitDead(client.toString());
        assertThat(count("client_entitlement", client)).isZero();
        assertThat(processed(eventId)).isFalse();
    }

    @Test
    void theDatabaseKeepsOneEntitlementPerClientWithItsInstant() {
        UUID client = UUID.randomUUID();
        String insert = "insert into client_entitlement (client_id, occurred_at) values (:id, :at)";
        jdbc.sql(insert)
                .param("id", client)
                .param("at", Timestamp.from(Instant.now()))
                .update();

        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", client)
                        .param("at", Timestamp.from(Instant.now()))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("client_entitlement_pkey");
        assertThatThrownBy(() -> jdbc.sql("insert into client_entitlement (client_id, occurred_at) values (:id, null)")
                        .param("id", UUID.randomUUID())
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("occurred_at");
    }

    // --- Conta excluída: evento até a exclusão não recria dado (ADR-012, aprendizado
    // lista-de-bloqueio-por-id-compara-o-instante) ---

    @Test
    void eventsUpToTheDeletionDoNotBringTheProjectionsBack() throws Exception {
        Instant deletedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        UUID deleted = UUID.randomUUID();
        insertDeleted(deleted, deletedAt);
        Link earlier = Link.of("personal_trainer").forClient(deleted);
        Link sameInstant = Link.of("nutritionist").forClient(deleted);

        awaitProcessed(activate(earlier, null, deletedAt.minus(1, ChronoUnit.HOURS)));
        awaitProcessed(renew(earlier, LocalDate.parse("2027-03-01"), deletedAt.minus(1, ChronoUnit.HOURS)));
        awaitProcessed(end(sameInstant, "client", deletedAt));
        awaitProcessed(entitlement(deleted, null, null, deletedAt));

        assertThat(count("client_link", deleted)).isZero();
        assertThat(count("client_entitlement", deleted)).isZero();
    }

    // A conta que também é de profissional mantém o id ao excluir o lado cliente (DEV-0161): o que vem depois da
    // exclusão é projetado.
    @Test
    void eventsOfAnAccountThatCameBackAfterTheDeletionAreProjected() throws Exception {
        Instant deletedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        UUID returned = UUID.randomUUID();
        insertDeleted(returned, deletedAt.minus(1, ChronoUnit.HOURS));
        Link link = Link.of("nutritionist").forClient(returned);

        awaitProcessed(activate(link, null, deletedAt));
        awaitProcessed(entitlement(returned, LocalDate.parse("2027-02-01"), null, deletedAt));

        assertThat(projected(link.linkId())).containsExactly(new Projected("NUTRITIONIST", "ACTIVE", null, true));
        assertThat(count("client_entitlement", returned)).isEqualTo(1);
    }

    // A lista de bloqueio vale só para o titular: a exclusão de outra pessoa, gravada aqui mesmo com o instante depois
    // dos eventos, não descarta os eventos deste cliente (Code Review do PR #640).
    @Test
    void anotherClientsDeletionDoesNotDiscardTheEventsOfThisClient() throws Exception {
        Instant deletedAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        insertDeleted(UUID.randomUUID(), deletedAt);
        Link link = Link.of("personal_trainer");

        awaitProcessed(activate(link, null, deletedAt.minus(1, ChronoUnit.HOURS)));
        awaitProcessed(entitlement(link.clientId(), null, null, deletedAt.minus(1, ChronoUnit.HOURS)));

        assertThat(projected(link.linkId())).containsExactly(new Projected("PERSONAL_TRAINER", "ACTIVE", null, true));
        assertThat(count("client_entitlement", link.clientId())).isEqualTo(1);
    }
}

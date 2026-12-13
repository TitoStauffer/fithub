package com.fithub.health.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.health.application.EraseDeletedClient;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Consumo do {@code ContaExcluida} no health (DEV-0316; ADR-012, itens 1 e 4; ADR-019, item 9): tudo o que é do
 * titular sai, o dado de outro cliente fica, a reentrega não falha, a lista de contas excluídas tem expurgo de 30 dias
 * e a exclusão é reaplicada só depois de uma restauração. Toda tabela do banco com {@code client_id} precisa estar na
 * lista do {@link JdbcClientErasure}: as tabelas das DEV-0317 e DEV-0318 entram nela.
 */
class AccountDeletionConsumerTest extends ServiceIntegrationTest {

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EraseDeletedClient eraseDeletedClient;

    @Autowired
    DeletedAccountPurgeScheduler scheduler;

    /** Vínculos dos dois tipos, o direito do cliente e o aceite com o histórico e um total diário, como cada parte grava. */
    private UUID seed() {
        UUID client = UUID.randomUUID();
        for (String type : new String[] {"PERSONAL_TRAINER", "NUTRITIONIST"}) {
            jdbc.sql("""
                            insert into client_link (link_id, client_id, professional_id, professional_type, status,
                                activated_at)
                            values (:id, :c, :p, :type, 'ACTIVE', now())
                            """)
                    .param("id", UUID.randomUUID())
                    .param("c", client)
                    .param("p", UUID.randomUUID())
                    .param("type", type)
                    .update();
        }
        jdbc.sql("insert into client_entitlement (client_id, plus_until, occurred_at) values (:c, now(), now())")
                .param("c", client)
                .update();
        // O aceite dos dados de saúde ligado e a linha do histórico (DEV-0317).
        UUID link = UUID.randomUUID();
        jdbc.sql("""
                        insert into health_consent (link_id, client_id, professional_id, granted, terms_version,
                            changed_at)
                        values (:l, :c, gen_random_uuid(), true, 'v1', now())
                        """).param("l", link).param("c", client).update();
        jdbc.sql("""
                        insert into health_consent_history (id, link_id, client_id, professional_id, granted,
                            terms_version, origin, occurred_at)
                        values (gen_random_uuid(), :l, :c, gen_random_uuid(), true, 'v1', 'CLIENT', now())
                        """).param("l", link).param("c", client).update();
        // Um total diário de saúde (DEV-0318).
        jdbc.sql("""
                        insert into health_day_metric (client_id, day, metric, value, synced_at)
                        values (:c, current_date, 'STEPS', '1000', now())
                        """).param("c", client).update();
        return client;
    }

    private int count(String sql, UUID id) {
        return jdbc.sql(sql).param("id", id).query(Integer.class).single();
    }

    /** Linhas do titular em cada tabela que a exclusão deve esvaziar. */
    private List<Integer> leftovers(UUID client) {
        return List.of(
                count("select count(*) from client_link where client_id = :id", client),
                count("select count(*) from client_entitlement where client_id = :id", client),
                count("select count(*) from health_consent where client_id = :id", client),
                count("select count(*) from health_consent_history where client_id = :id", client),
                count("select count(*) from health_day_metric where client_id = :id", client));
    }

    private int listed(UUID client) {
        return count("select count(*) from deleted_account where client_id = :id", client);
    }

    private void publish(String eventId, UUID client, Instant occurredAt) {
        String payload = """
                {"clientId": "%s", "occurredAt": "%s"}
                """.formatted(client, occurredAt);
        assertThat(EventContracts.validate(EventContract.ACCOUNT_DELETED_V1, payload))
                .isEmpty();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.client",
                "client.account-deleted.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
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

    private UUID insertDeleted(Instant at) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, :at)")
                .param("id", id)
                .param("at", Timestamp.from(at))
                .update();
        return id;
    }

    @Test
    void deletesEverythingOfTheHolderAndListsTheIdWithoutTouchingOthers() throws Exception {
        UUID deleted = seed();
        UUID other = seed();
        assertThat(leftovers(deleted)).containsExactly(2, 1, 1, 1, 1);
        Instant occurredAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        String eventId = UUID.randomUUID().toString();

        publish(eventId, deleted, occurredAt);
        awaitProcessed(eventId);

        assertThat(leftovers(deleted)).containsOnly(0);
        assertThat(leftovers(other)).containsExactly(2, 1, 1, 1, 1);
        assertThat(jdbc.sql("select deleted_at from deleted_account where client_id = :id")
                        .param("id", deleted)
                        .query(Timestamp.class)
                        .single()
                        .toInstant())
                .isEqualTo(occurredAt);
        assertThat(listed(other)).isZero();
    }

    @Test
    void aRedeliveryAndAnotherEventFromTheSameAccountDoNotFail() throws Exception {
        UUID deleted = seed();
        Instant occurredAt = Instant.now().truncatedTo(ChronoUnit.MICROS);
        String first = UUID.randomUUID().toString();
        String second = UUID.randomUUID().toString();

        publish(first, deleted, occurredAt);
        publish(first, deleted, occurredAt);
        publish(second, deleted, occurredAt);
        awaitProcessed(second);

        assertThat(leftovers(deleted)).containsOnly(0);
        assertThat(listed(deleted)).isEqualTo(1);
    }

    /**
     * A exclusão fica pronta para as tabelas das próximas issues (aceites, DEV-0317; totais diários, DEV-0318): toda
     * tabela do serviço com {@code client_id}, menos a própria lista de contas excluídas e a auditoria das leituras
     * (DEV-0319, que fica até o prazo de 6 meses, ADR-012, item 6), está na lista que a exclusão apaga. Uma tabela nova
     * com dado do titular fora dela derruba este teste.
     */
    @Test
    void everyTableWithTheClientIdIsErasedWithTheAccount() {
        List<String> tables = jdbc.sql("""
                        select table_name from information_schema.columns
                         where table_schema = 'public' and column_name = 'client_id'
                           and table_name not in ('deleted_account', 'professional_access_log')
                        """).query(String.class).list();

        assertThat(JdbcClientErasure.CLIENT_TABLES).containsExactlyInAnyOrderElementsOf(tables);
    }

    /**
     * Cada restrição da V4 por escrita direta no banco: o id repetido na lista (alvo do {@code on conflict} da
     * exclusão), a lista sem a data (o expurgo e o descarte comparam com ela) e o marcador de restauração sem a data.
     */
    @Test
    void theDeletedAccountListAndTheRestoreMarkerRejectDuplicatesAndEmptyColumns() {
        UUID listed = insertDeleted(Instant.now());

        assertThatThrownBy(() -> jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, now())")
                        .param("id", listed)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("deleted_account_pkey");
        assertThatThrownBy(() -> jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, null)")
                        .param("id", UUID.randomUUID())
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("deleted_at");
        assertThatThrownBy(() -> jdbc.sql("insert into restore_pending (restored_at) values (null)")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("restored_at");
    }

    @Test
    void thePurgeRemovesFromTheListOnlyThoseErasedMoreThan30DaysAgo() {
        Instant now = Instant.now();
        UUID old = insertDeleted(now.minus(Duration.ofDays(31)));
        UUID recent = insertDeleted(now.minus(Duration.ofDays(29)));

        eraseDeletedClient.purgeDeletedAccounts();

        assertThat(listed(old)).isZero();
        assertThat(listed(recent)).isEqualTo(1);
    }

    // Depois de restaurar um backup (o marcador da infra/backup/restore.sh), o dado de quem está na lista sai de novo,
    // sem mudar a data da lista e sem tocar em quem não está nela (DEV-0172).
    @Test
    void afterARestoreThePurgeErasesTheListedAgainWithoutChangingTheDateOrTouchingOthers() {
        UUID deleted = seed();
        UUID other = seed();
        Instant deletedAt = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.MICROS);
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, :at)")
                .param("id", deleted)
                .param("at", Timestamp.from(deletedAt))
                .update();

        jdbc.sql("insert into restore_pending (restored_at) values (now())").update();
        scheduler.purge();

        assertThat(jdbc.sql("select count(*) from restore_pending")
                        .query(Integer.class)
                        .single())
                .isZero();
        assertThat(leftovers(deleted)).containsOnly(0);
        assertThat(leftovers(other)).containsExactly(2, 1, 1, 1, 1);
        assertThat(jdbc.sql("select deleted_at from deleted_account where client_id = :id")
                        .param("id", deleted)
                        .query(Timestamp.class)
                        .single()
                        .toInstant())
                .isCloseTo(deletedAt, within(1, ChronoUnit.MILLIS));
    }

    // Sem restauração, o dado de um id da lista é de quem voltou (a conta que também é de profissional mantém o id): a
    // reaplicação não toca nele.
    @Test
    void withoutARestoreTheDataOfAnIdOnTheListStays() {
        jdbc.sql("delete from restore_pending").update();
        UUID returned = seed();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, now() - interval '1 day')")
                .param("id", returned)
                .update();

        scheduler.purge();

        assertThat(leftovers(returned)).containsExactly(2, 1, 1, 1, 1);
    }
}

package com.fithub.health.infrastructure.persistence;

import com.fithub.health.domain.account.ClientErasure;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Exclusão do titular no Postgres do health-service (ADR-012, item 1; ADR-019, item 9; migration V4). Tudo o que é do
 * titular sai de vez, na transação do consumo, e o id entra na lista de contas excluídas.
 */
@Repository
class JdbcClientErasure implements ClientErasure {

    /**
     * Toda tabela do health com dado do titular, apagada pela coluna {@code client_id}. Tabela nova com dado do
     * titular entra aqui na mesma entrega: os aceites e o histórico deles (DEV-0317) e os totais diários (DEV-0318). O
     * {@code AccountDeletionConsumerTest} falha se uma tabela do banco com {@code client_id} ficar de fora desta
     * lista. Nome fixo deste código, nunca entrada externa.
     */
    static final List<String> CLIENT_TABLES = List.of(
            "client_link", "client_entitlement", "health_consent", "health_consent_history", "health_day_metric");

    private final JdbcClient jdbc;

    JdbcClientErasure(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void erase(UUID clientId, Instant at) {
        for (String table : CLIENT_TABLES) {
            jdbc.sql("delete from " + table + " where client_id = :c")
                    .param("c", clientId)
                    .update();
        }
        jdbc.sql("""
                        insert into deleted_account (client_id, deleted_at) values (:c, :at)
                        on conflict (client_id) do update set deleted_at = excluded.deleted_at
                        """).param("c", clientId).param("at", Timestamp.from(at)).update();
    }

    @Override
    public List<DeletedAccount> deletedAccounts() {
        return jdbc.sql("select client_id, deleted_at from deleted_account order by deleted_at, client_id")
                .query((row, index) -> new DeletedAccount(
                        row.getObject("client_id", UUID.class),
                        row.getTimestamp("deleted_at").toInstant()))
                .list();
    }

    @Override
    public boolean restorePending() {
        return Boolean.TRUE.equals(jdbc.sql("select exists (select 1 from restore_pending)")
                .query(Boolean.class)
                .single());
    }

    @Override
    public void clearRestorePending() {
        jdbc.sql("delete from restore_pending").update();
    }

    @Override
    public boolean deletedAtOrAfter(UUID clientId, Instant occurredAt) {
        // O deleted_at é o occurredAt do ContaExcluida, do mesmo relógio do client-service que emite os eventos de
        // vínculo e de direito (aprendizado lista-de-bloqueio-por-id-compara-o-instante).
        return Boolean.TRUE.equals(
                jdbc.sql("select exists (select 1 from deleted_account where client_id = :c and deleted_at >= :at)")
                        .param("c", clientId)
                        .param("at", Timestamp.from(occurredAt))
                        .query(Boolean.class)
                        .single());
    }

    @Override
    public int purgeDeletedBefore(Instant cutoff) {
        return jdbc.sql("delete from deleted_account where deleted_at < :cutoff")
                .param("cutoff", Timestamp.from(cutoff))
                .update();
    }
}

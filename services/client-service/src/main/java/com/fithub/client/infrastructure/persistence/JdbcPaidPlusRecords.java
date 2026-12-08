package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.link.PaidPlusRecords;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcPaidPlusRecords implements PaidPlusRecords {

    private final JdbcClient jdbc;

    JdbcPaidPlusRecords(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean apply(UUID clientId, Instant paidUntil, Instant occurredAt) {
        // Evento atrasado não volta o Plus. O evento de até o instante da exclusão não recria o dado (ADR-012); o
        // posterior vale, porque a conta que também é de profissional mantém o id e pode assinar de novo (aprendizado
        // lista-de-bloqueio-por-id-compara-o-instante). Os relógios são de serviços diferentes: o deleted_at é do
        // client-service e o occurredAt é do account-service.
        return jdbc.sql("""
                        insert into client_paid_plus (client_id, paid_until, occurred_at)
                        select :clientId, :paidUntil, :occurredAt
                         where not exists (
                               select 1 from deleted_account
                                where client_id = :clientId and deleted_at >= :occurredAt)
                        on conflict (client_id) do update
                           set paid_until = excluded.paid_until, occurred_at = excluded.occurred_at
                         where client_paid_plus.occurred_at <= excluded.occurred_at
                        """)
                        .param("clientId", clientId)
                        .param("paidUntil", Timestamp.from(paidUntil))
                        .param("occurredAt", Timestamp.from(occurredAt))
                        .update()
                > 0;
    }

    @Override
    public Optional<Instant> paidUntilOf(UUID clientId) {
        return jdbc.sql("select paid_until from client_paid_plus where client_id = :clientId")
                .param("clientId", clientId)
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional();
    }
}

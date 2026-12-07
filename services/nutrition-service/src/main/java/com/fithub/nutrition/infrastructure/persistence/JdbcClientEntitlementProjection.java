package com.fithub.nutrition.infrastructure.persistence;

import com.fithub.nutrition.domain.access.ClientEntitlement;
import com.fithub.nutrition.domain.access.ClientEntitlementProjection;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Projeção do direito do cliente (migration V22__direito_do_cliente). */
@Repository
class JdbcClientEntitlementProjection implements ClientEntitlementProjection {

    private final JdbcClient jdbc;

    JdbcClientEntitlementProjection(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void update(UUID clientId, ClientEntitlement entitlement, Instant occurredAt) {
        // O mais novo vence; no empate, o último a chegar (a troca de profissional grava dois na mesma transação).
        jdbc.sql("""
                        insert into client_entitlement (client_id, linked_until, plus_until, occurred_at)
                        values (:id, :linkedUntil, :plusUntil, :occurredAt)
                        on conflict (client_id) do update
                           set linked_until = excluded.linked_until, plus_until = excluded.plus_until,
                               occurred_at = excluded.occurred_at
                         where client_entitlement.occurred_at <= excluded.occurred_at
                        """)
                .param("id", clientId)
                .param(
                        "linkedUntil",
                        entitlement.linkedUntil() == null ? null : Date.valueOf(entitlement.linkedUntil()))
                .param("plusUntil", entitlement.plusUntil() == null ? null : Timestamp.from(entitlement.plusUntil()))
                .param("occurredAt", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public Optional<ClientEntitlement> find(UUID clientId) {
        return jdbc.sql("select linked_until, plus_until from client_entitlement where client_id = :id")
                .param("id", clientId)
                .query((row, index) -> {
                    Date linkedUntil = row.getDate("linked_until");
                    Timestamp plusUntil = row.getTimestamp("plus_until");
                    return new ClientEntitlement(
                            linkedUntil == null ? null : linkedUntil.toLocalDate(),
                            plusUntil == null ? null : plusUntil.toInstant());
                })
                .optional();
    }
}

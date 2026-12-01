package com.fithub.nutrition.infrastructure.persistence;

import com.fithub.nutrition.domain.access.SubscriptionProjection;
import com.fithub.nutrition.domain.access.SubscriptionState;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Projeção das assinaturas (migrations V12__assinatura_do_profissional). */
@Repository
class JdbcSubscriptionProjection implements SubscriptionProjection {

    private final JdbcClient jdbc;

    JdbcSubscriptionProjection(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void update(UUID professionalId, SubscriptionState state, Instant occurredAt) {
        // O mais novo vence: evento atrasado não volta a assinatura para trás.
        jdbc.sql("""
                        insert into professional_subscription (professional_id, active, valid_until, paid_until,
                                                              max_active_clients, free_max_active_clients, occurred_at)
                        values (:id, :active, :validUntil, :paidUntil, :max, :freeMax, :occurredAt)
                        on conflict (professional_id) do update
                           set active = excluded.active, valid_until = excluded.valid_until,
                               paid_until = excluded.paid_until, max_active_clients = excluded.max_active_clients,
                               free_max_active_clients = excluded.free_max_active_clients,
                               occurred_at = excluded.occurred_at
                         where professional_subscription.occurred_at < excluded.occurred_at
                        """)
                .param("id", professionalId)
                .param("active", state.active())
                .param("validUntil", timestamp(state.validUntil()))
                .param("paidUntil", timestamp(state.paidUntil()))
                .param("max", state.maxActiveClients())
                .param("freeMax", state.freeMaxActiveClients())
                .param("occurredAt", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public Optional<SubscriptionState> find(UUID professionalId) {
        return jdbc.sql("""
                        select active, valid_until, paid_until, max_active_clients, free_max_active_clients
                          from professional_subscription
                         where professional_id = :id
                        """)
                .param("id", professionalId)
                .query((row, index) -> new SubscriptionState(
                        row.getBoolean("active"),
                        instant(row.getTimestamp("valid_until")),
                        instant(row.getTimestamp("paid_until")),
                        row.getObject("max_active_clients", Integer.class),
                        row.getObject("free_max_active_clients", Integer.class)))
                .optional();
    }

    private static Timestamp timestamp(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}

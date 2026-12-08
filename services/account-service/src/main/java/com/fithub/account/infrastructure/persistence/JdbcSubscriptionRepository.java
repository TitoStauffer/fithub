package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Assinaturas no Postgres do account-service (migrations V5 e V9). */
@Repository
class JdbcSubscriptionRepository implements SubscriptionRepository {

    private static final String COLUMNS = "professional_id, plan, paid_until, created_at";

    private final JdbcClient jdbc;

    JdbcSubscriptionRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void add(Subscription subscription) {
        jdbc.sql("""
                        insert into subscription (professional_id, plan, paid_until, created_at)
                        values (:professionalId, :plan, :paidUntil, :createdAt)
                        """)
                .param("professionalId", subscription.professionalId())
                .param("plan", subscription.plan().name())
                .param("paidUntil", subscription.paidUntil() == null ? null : Timestamp.from(subscription.paidUntil()))
                .param("createdAt", Timestamp.from(subscription.createdAt()))
                .update();
    }

    @Override
    public Optional<Subscription> findByProfessional(UUID professionalId) {
        return jdbc.sql("select " + COLUMNS + " from subscription where professional_id = :professionalId")
                .param("professionalId", professionalId)
                .query(JdbcSubscriptionRepository::map)
                .optional();
    }

    @Override
    public Optional<Subscription> lockByProfessional(UUID professionalId) {
        return jdbc.sql("select " + COLUMNS + " from subscription where professional_id = :professionalId for update")
                .param("professionalId", professionalId)
                .query(JdbcSubscriptionRepository::map)
                .optional();
    }

    @Override
    public Optional<Subscription> extendPaidUntil(UUID professionalId, Instant until, Subscription.Plan plan) {
        return jdbc.sql("""
                        update subscription
                           set paid_until = greatest(coalesce(paid_until, :until), :until),
                               plan = :plan
                         where professional_id = :professionalId
                        returning\s""" + COLUMNS)
                .param("professionalId", professionalId)
                .param("until", Timestamp.from(until))
                .param("plan", plan.name())
                .query(JdbcSubscriptionRepository::map)
                .optional();
    }

    @Override
    public Optional<Subscription> changePlan(UUID professionalId, Subscription.Plan plan) {
        return jdbc.sql("""
                        update subscription
                           set plan = :plan
                         where professional_id = :professionalId
                        returning\s""" + COLUMNS)
                .param("professionalId", professionalId)
                .param("plan", plan.name())
                .query(JdbcSubscriptionRepository::map)
                .optional();
    }

    @Override
    public Optional<Subscription> endPaidAt(UUID professionalId, Instant at) {
        return jdbc.sql("""
                        update subscription
                           set paid_until = :at
                         where professional_id = :professionalId
                           and paid_until > :at
                        returning\s""" + COLUMNS)
                .param("professionalId", professionalId)
                .param("at", Timestamp.from(at))
                .query(JdbcSubscriptionRepository::map)
                .optional();
    }

    @Override
    public List<Subscription> all() {
        return jdbc.sql("select " + COLUMNS + " from subscription order by created_at for update")
                .query(JdbcSubscriptionRepository::map)
                .list();
    }

    @Override
    public boolean claimCatalog(String fingerprint, Instant now) {
        // Insere na primeira vez; depois, só troca se a impressão digital for outra. A linha travada pelo upsert faz a
        // segunda instância esperar e não achar mais diferença.
        return jdbc.sql("""
                        insert into plan_catalog_state (id, fingerprint, published_at)
                        values (1, :fingerprint, :now)
                        on conflict (id) do update
                           set fingerprint = excluded.fingerprint, published_at = excluded.published_at
                         where plan_catalog_state.fingerprint <> excluded.fingerprint
                        returning id
                        """)
                .param("fingerprint", fingerprint)
                .param("now", Timestamp.from(now))
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    private static Subscription map(ResultSet row, int index) throws SQLException {
        Timestamp paidUntil = row.getTimestamp("paid_until");
        return new Subscription(
                row.getObject("professional_id", UUID.class),
                Subscription.Plan.valueOf(row.getString("plan")),
                paidUntil == null ? null : paidUntil.toInstant(),
                row.getTimestamp("created_at").toInstant());
    }
}

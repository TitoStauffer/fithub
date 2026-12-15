package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Checkouts, assinaturas do Asaas e cobranças confirmadas no Postgres (migrations V7, V12, V13 e V18). */
@Repository
class JdbcPaymentRecords implements PaymentRecords {

    private final JdbcClient jdbc;

    JdbcPaymentRecords(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void addCheckout(
            String checkoutId,
            String link,
            UUID professionalId,
            Subscription.Plan plan,
            BigDecimal value,
            Instant createdAt) {
        jdbc.sql("insert into payment_checkout (id, link, professional_id, plan, value, created_at)"
                        + " values (?, ?, ?, ?, ?, ?)")
                .params(checkoutId, link, professionalId, plan.name(), value, Timestamp.from(createdAt))
                .update();
    }

    @Override
    public Optional<CheckoutRecord> findCheckout(String checkoutId) {
        return jdbc.sql("select id, professional_id, plan, value from payment_checkout where id = ?")
                .param(checkoutId)
                .query((row, index) -> new CheckoutRecord(
                        row.getString("id"),
                        row.getObject("professional_id", UUID.class),
                        Subscription.Plan.valueOf(row.getString("plan")),
                        row.getBigDecimal("value")))
                .optional();
    }

    @Override
    public Optional<OpenCheckout> openCheckout(UUID professionalId, Instant createdAfter) {
        return jdbc.sql("select c.id, c.link, c.value, c.plan from payment_checkout c"
                        + " where c.professional_id = ? and c.created_at > ?"
                        + " and not exists (select 1 from payment_subscription s where s.checkout_id = c.id)"
                        + " limit 1")
                .params(professionalId, Timestamp.from(createdAfter))
                .query((row, index) -> new OpenCheckout(
                        row.getString("id"),
                        row.getString("link"),
                        row.getBigDecimal("value"),
                        Subscription.Plan.valueOf(row.getString("plan"))))
                .optional();
    }

    @Override
    public void lockCheckouts(UUID professionalId) {
        // Lock de sessão de transação do Postgres, pela chave do profissional; solta sozinho no commit ou no rollback.
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))")
                .param(professionalId.toString())
                .query((row, index) -> 1)
                .single();
    }

    @Override
    public boolean hasLiveSubscription(UUID professionalId) {
        return jdbc.sql(
                        "select exists (select 1 from payment_subscription where professional_id = ? and ended_at is null)")
                .param(professionalId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public void linkSubscription(String subscriptionId, CheckoutRecord checkout, Instant now) {
        // A assinatura nasce cobrando o valor do checkout que a gerou (DEV-0361).
        jdbc.sql("insert into payment_subscription (id, checkout_id, professional_id, plan, value, created_at)"
                        + " values (?, ?, ?, ?, ?, ?) on conflict do nothing")
                .params(
                        subscriptionId,
                        checkout.id(),
                        checkout.professionalId(),
                        checkout.plan().name(),
                        checkout.value(),
                        Timestamp.from(now))
                .update();
    }

    private static final String SUBSCRIPTION_COLUMNS =
            "select id, professional_id, plan, value from payment_subscription";

    @Override
    public Optional<SubscriptionRecord> findSubscription(String subscriptionId) {
        return jdbc.sql(SUBSCRIPTION_COLUMNS + " where id = ?")
                .param(subscriptionId)
                .query(JdbcPaymentRecords::subscription)
                .optional();
    }

    @Override
    public Optional<SubscriptionRecord> liveSubscription(UUID professionalId) {
        // Uma viva por profissional (DEV-0100): o checkout novo é recusado enquanto ela existe.
        return jdbc.sql(SUBSCRIPTION_COLUMNS + " where professional_id = ? and ended_at is null"
                        + " order by created_at desc limit 1")
                .param(professionalId)
                .query(JdbcPaymentRecords::subscription)
                .optional();
    }

    @Override
    public void changeSubscriptionPlan(String subscriptionId, Subscription.Plan plan, BigDecimal value) {
        jdbc.sql("update payment_subscription set plan = ?, value = ? where id = ?")
                .params(plan.name(), value, subscriptionId)
                .update();
    }

    @Override
    public void requestValueSync(String subscriptionId, Instant requestedAt) {
        jdbc.sql("update payment_subscription set value_sync_requested_at = ?, value_sync_attempts = 0 where id = ?")
                .params(Timestamp.from(requestedAt), subscriptionId)
                .update();
    }

    @Override
    public List<String> valueSyncsDue(int maxAttempts, int limit) {
        return jdbc.sql("select id from payment_subscription"
                        + " where value_sync_requested_at is not null and value_sync_attempts < ?"
                        + " order by value_sync_requested_at limit ?")
                .params(maxAttempts, limit)
                .query(String.class)
                .list();
    }

    @Override
    public Optional<PendingValueSync> pendingValueSync(String subscriptionId) {
        return jdbc.sql("select id, professional_id, plan, value, ended_at is null as live from payment_subscription"
                        + " where id = ? and value_sync_requested_at is not null")
                .param(subscriptionId)
                .query((row, index) -> new PendingValueSync(subscription(row, index), row.getBoolean("live")))
                .optional();
    }

    @Override
    public void finishValueSync(String subscriptionId, BigDecimal value) {
        jdbc.sql("update payment_subscription set value = ?, value_sync_requested_at = null, value_sync_attempts = 0"
                        + " where id = ?")
                .params(value, subscriptionId)
                .update();
    }

    @Override
    public int valueSyncFailed(String subscriptionId) {
        return jdbc.sql("update payment_subscription set value_sync_attempts = value_sync_attempts + 1 where id = ?"
                        + " returning value_sync_attempts")
                .param(subscriptionId)
                .query(Integer.class)
                .optional()
                .orElse(0);
    }

    private static SubscriptionRecord subscription(ResultSet row, int index) throws SQLException {
        return new SubscriptionRecord(
                row.getString("id"),
                row.getObject("professional_id", UUID.class),
                Subscription.Plan.valueOf(row.getString("plan")),
                row.getBigDecimal("value"));
    }

    @Override
    public void endSubscription(String subscriptionId, Instant now) {
        // O primeiro fim vale: o SUBSCRIPTION_DELETED que chega depois da volta ao Início não muda o instante dele,
        // senão
        // o cancelamento pode mudar de mês nos números do admin (DEV-0357).
        jdbc.sql("update payment_subscription set ended_at = ? where id = ? and ended_at is null")
                .params(Timestamp.from(now), subscriptionId)
                .update();
    }

    @Override
    public boolean addPayment(
            String paymentId,
            SubscriptionRecord subscription,
            BigDecimal value,
            LocalDate dueDate,
            Instant confirmedAt) {
        return jdbc.sql(
                                "insert into subscription_payment (payment_id, subscription_id, professional_id, value, due_date,"
                                        + " confirmed_at) values (?, ?, ?, ?, ?, ?) on conflict do nothing")
                        .params(
                                paymentId,
                                subscription.id(),
                                subscription.professionalId(),
                                value,
                                dueDate,
                                Timestamp.from(confirmedAt))
                        .update()
                == 1;
    }

    @Override
    public Optional<UUID> refundPayment(String paymentId, Instant refundedAt) {
        return jdbc.sql("update subscription_payment set refunded_at = ? where payment_id = ? and refunded_at is null"
                        + " returning professional_id")
                .params(Timestamp.from(refundedAt), paymentId)
                .query(UUID.class)
                .optional();
    }

    @Override
    public boolean hasPayment(String paymentId) {
        return jdbc.sql("select count(*) from subscription_payment where payment_id = ?")
                        .param(paymentId)
                        .query(Integer.class)
                        .single()
                > 0;
    }
}

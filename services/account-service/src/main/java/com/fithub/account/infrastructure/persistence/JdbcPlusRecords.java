package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** O Plus do cliente no Postgres do account-service (migration V14, DEV-0302). */
@Repository
class JdbcPlusRecords implements PlusRecords {

    /** O checkout do Asaas vale 1 dia; o id do checkout aberto da conta excluída fica 2, com folga. */
    static final Duration DELETED_CHECKOUT_RETENTION = Duration.ofDays(2);

    private final JdbcClient jdbc;

    JdbcPlusRecords(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void addCheckout(
            String checkoutId, String link, UUID clientId, PlusPlan.Cycle cycle, BigDecimal value, Instant createdAt) {
        jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at) values (?, ?, ?, ?, ?, ?)")
                .params(checkoutId, link, clientId, cycle.name(), value, Timestamp.from(createdAt))
                .update();
    }

    @Override
    public Optional<Checkout> findCheckout(String checkoutId) {
        return jdbc.sql("select id, client_id, cycle from plus_checkout where id = ?")
                .param(checkoutId)
                .query((row, index) -> new Checkout(
                        row.getString("id"),
                        row.getObject("client_id", UUID.class),
                        PlusPlan.Cycle.valueOf(row.getString("cycle"))))
                .optional();
    }

    @Override
    public Optional<OpenCheckout> openCheckout(UUID clientId, Instant createdAfter) {
        return jdbc.sql("select c.id, c.link, c.value, c.cycle from plus_checkout c"
                        + " where c.client_id = ? and c.created_at > ?"
                        + " and not exists (select 1 from plus_subscription s where s.checkout_id = c.id)"
                        + " order by c.created_at desc limit 1")
                .params(clientId, Timestamp.from(createdAfter))
                .query((row, index) -> new OpenCheckout(
                        row.getString("id"),
                        row.getString("link"),
                        row.getBigDecimal("value"),
                        PlusPlan.Cycle.valueOf(row.getString("cycle"))))
                .optional();
    }

    @Override
    public void lock(UUID clientId) {
        // Lock consultivo do Postgres pela chave do Plus do cliente; solta sozinho no commit ou no rollback. O prefixo
        // separa da trava do checkout do profissional, que usa só o id.
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))")
                .param("plus:" + clientId)
                .query((row, index) -> 1)
                .single();
    }

    private static final String SUBSCRIPTION_COLUMNS = "select s.id, s.client_id, c.cycle from plus_subscription s"
            + " join plus_checkout c on c.id = s.checkout_id";

    @Override
    public Optional<Subscription> liveSubscription(UUID clientId) {
        return jdbc.sql(SUBSCRIPTION_COLUMNS + " where s.client_id = ? and s.ended_at is null"
                        + " order by s.linked_at desc limit 1")
                .param(clientId)
                .query(JdbcPlusRecords::subscription)
                .optional();
    }

    @Override
    public void linkSubscription(String subscriptionId, Checkout checkout, Instant now) {
        jdbc.sql("insert into plus_subscription (id, checkout_id, client_id, linked_at) values (?, ?, ?, ?)"
                        + " on conflict do nothing")
                .params(subscriptionId, checkout.id(), checkout.clientId(), Timestamp.from(now))
                .update();
    }

    @Override
    public Optional<Subscription> findSubscription(String subscriptionId) {
        return jdbc.sql(SUBSCRIPTION_COLUMNS + " where s.id = ?")
                .param(subscriptionId)
                .query(JdbcPlusRecords::subscription)
                .optional();
    }

    private static Subscription subscription(ResultSet row, int index) throws SQLException {
        return new Subscription(
                row.getString("id"),
                row.getObject("client_id", UUID.class),
                PlusPlan.Cycle.valueOf(row.getString("cycle")));
    }

    @Override
    public void endSubscription(String subscriptionId, Instant now) {
        // O primeiro fim vale: o SUBSCRIPTION_DELETED que chega depois do cancelamento não muda o instante dele.
        jdbc.sql("update plus_subscription set ended_at = ? where id = ? and ended_at is null")
                .params(Timestamp.from(now), subscriptionId)
                .update();
    }

    @Override
    public boolean addPayment(
            String paymentId, Subscription subscription, BigDecimal value, LocalDate dueDate, Instant now) {
        return jdbc.sql("insert into plus_payment (payment_id, subscription_id, paid_value, due_date, confirmed_at)"
                                + " values (?, ?, ?, ?, ?) on conflict do nothing")
                        .params(paymentId, subscription.id(), value, dueDate, Timestamp.from(now))
                        .update()
                == 1;
    }

    @Override
    public Optional<UUID> refundPayment(String paymentId, Instant refundedAt) {
        return jdbc.sql("""
                        update plus_payment p set refunded_at = ?
                          from plus_subscription s
                         where p.payment_id = ? and p.refunded_at is null and s.id = p.subscription_id
                        returning s.client_id
                        """)
                .params(Timestamp.from(refundedAt), paymentId)
                .query(UUID.class)
                .optional();
    }

    @Override
    public boolean hasPayment(String paymentId) {
        return jdbc.sql("select exists (select 1 from plus_payment where payment_id = ?)")
                .param(paymentId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public Optional<Instant> paidUntil(UUID clientId) {
        return jdbc.sql("select paid_until from client_plus where client_id = ?")
                .param(clientId)
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional();
    }

    @Override
    public Optional<Instant> extendPaidUntil(UUID clientId, Instant until, Instant now) {
        // Insere na primeira cobrança; depois, só estende. A linha travada pelo upsert serializa duas cobranças do
        // mesmo cliente, e a que não estende nada não devolve linha.
        return jdbc.sql("""
                        insert into client_plus (client_id, paid_until, updated_at) values (?, ?, ?)
                        on conflict (client_id) do update
                           set paid_until = excluded.paid_until, updated_at = excluded.updated_at
                         where client_plus.paid_until < excluded.paid_until
                        returning paid_until
                        """)
                .params(clientId, Timestamp.from(until), Timestamp.from(now))
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional();
    }

    @Override
    public void erase(UUID clientId, Instant now) {
        jdbc.sql("delete from plus_deleted_checkout where deleted_at < ?")
                .param(Timestamp.from(now.minus(DELETED_CHECKOUT_RETENTION)))
                .update();
        // O link do checkout aberto ainda é pagável: guarda só o id dele, sem o cliente.
        jdbc.sql("""
                        insert into plus_deleted_checkout (checkout_id, deleted_at)
                        select c.id, ? from plus_checkout c
                         where c.client_id = ?
                           and not exists (select 1 from plus_subscription s where s.checkout_id = c.id)
                        on conflict do nothing
                        """).params(Timestamp.from(now), clientId).update();
        // Das folhas para a raiz, por causa das chaves estrangeiras.
        jdbc.sql(
                        "delete from plus_payment where subscription_id in (select id from plus_subscription where client_id = ?)")
                .param(clientId)
                .update();
        jdbc.sql("delete from plus_subscription where client_id = ?")
                .param(clientId)
                .update();
        jdbc.sql("delete from plus_checkout where client_id = ?")
                .param(clientId)
                .update();
        jdbc.sql("delete from client_plus where client_id = ?").param(clientId).update();
    }

    @Override
    public boolean isDeletedCheckout(String checkoutId) {
        return jdbc.sql("select exists (select 1 from plus_deleted_checkout where checkout_id = ?)")
                .param(checkoutId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public Export export(UUID clientId) {
        Optional<Export> paid = jdbc.sql("select paid_until, updated_at from client_plus where client_id = ?")
                .param(clientId)
                .query((row, index) -> new Export(
                        row.getTimestamp("paid_until").toInstant(),
                        row.getTimestamp("updated_at").toInstant(),
                        null,
                        null,
                        null))
                .optional();
        var checkouts = jdbc.sql("select id, cycle, value, created_at from plus_checkout where client_id = ?"
                        + " order by created_at, id")
                .param(clientId)
                .query((row, index) -> new CheckoutEntry(
                        row.getString("id"),
                        PlusPlan.Cycle.valueOf(row.getString("cycle")),
                        row.getBigDecimal("value"),
                        row.getTimestamp("created_at").toInstant()))
                .list();
        var subscriptions = jdbc.sql("select s.id, c.cycle, s.linked_at, s.ended_at from plus_subscription s"
                        + " join plus_checkout c on c.id = s.checkout_id where s.client_id = ?"
                        + " order by s.linked_at, s.id")
                .param(clientId)
                .query((row, index) -> new SubscriptionEntry(
                        row.getString("id"),
                        PlusPlan.Cycle.valueOf(row.getString("cycle")),
                        row.getTimestamp("linked_at").toInstant(),
                        instant(row.getTimestamp("ended_at"))))
                .list();
        var payments = jdbc.sql("select p.payment_id, p.subscription_id, p.paid_value, p.due_date, p.confirmed_at,"
                        + " p.refunded_at from plus_payment p join plus_subscription s on s.id = p.subscription_id"
                        + " where s.client_id = ? order by p.confirmed_at, p.payment_id")
                .param(clientId)
                .query((row, index) -> new PaymentEntry(
                        row.getString("payment_id"),
                        row.getString("subscription_id"),
                        row.getBigDecimal("paid_value"),
                        row.getObject("due_date", LocalDate.class),
                        row.getTimestamp("confirmed_at").toInstant(),
                        instant(row.getTimestamp("refunded_at"))))
                .list();
        return new Export(
                paid.map(Export::paidUntil).orElse(null),
                paid.map(Export::updatedAt).orElse(null),
                checkouts,
                subscriptions,
                payments);
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }

    @Override
    public Optional<Instant> endPaidAt(UUID clientId, Instant at) {
        return jdbc.sql("""
                        update client_plus set paid_until = ?, updated_at = ?
                         where client_id = ? and paid_until > ?
                        returning paid_until
                        """)
                .params(Timestamp.from(at), Timestamp.from(at), clientId, Timestamp.from(at))
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional();
    }
}

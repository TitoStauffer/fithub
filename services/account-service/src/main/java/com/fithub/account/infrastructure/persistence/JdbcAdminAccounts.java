package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.AdminAccounts;
import com.fithub.account.domain.subscription.Subscription;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * As cobranças da conta para o detalhe do admin (DEV-0330) e a assinatura e o Plus de várias contas para a lista
 * (DEV-0354), das tabelas da V5 e da V7 (profissional) e da V14 (Plus).
 */
@Repository
class JdbcAdminAccounts implements AdminAccounts {

    private final JdbcClient jdbc;

    JdbcAdminAccounts(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Payment> recentPayments(UUID accountId, int limit) {
        // A cobrança do Plus não guarda o cliente: ele vem da assinatura do Asaas que a gerou.
        return jdbc.sql("""
                        select product, value, due_date, confirmed_at, refunded_at
                          from (select 'PROFESSIONAL_PLAN' as product, value, due_date, confirmed_at, refunded_at,
                                       payment_id
                                  from subscription_payment
                                 where professional_id = :account
                                union all
                                select 'PLUS', p.paid_value, p.due_date, p.confirmed_at, p.refunded_at, p.payment_id
                                  from plus_payment p
                                  join plus_subscription s on s.id = p.subscription_id
                                 where s.client_id = :account) payments
                         order by confirmed_at desc, payment_id
                         limit :limit
                        """)
                .param("account", accountId)
                .param("limit", limit)
                .query((row, index) -> {
                    Timestamp refundedAt = row.getTimestamp("refunded_at");
                    return new Payment(
                            Product.valueOf(row.getString("product")),
                            row.getBigDecimal("value"),
                            row.getObject("due_date", LocalDate.class),
                            row.getTimestamp("confirmed_at").toInstant(),
                            refundedAt == null ? null : refundedAt.toInstant());
                })
                .list();
    }

    @Override
    public List<ProfessionalBilling> professionalBilling(Collection<UUID> accountIds) {
        return jdbc.sql("""
                        select pro.id, sub.plan, sub.paid_until, sub.created_at,
                               exists (select 1 from payment_subscription live
                                        where live.professional_id = pro.id and live.ended_at is null) as live
                          from professional pro
                          left join subscription sub on sub.professional_id = pro.id
                         where pro.id in (:ids)
                        """)
                .param("ids", accountIds)
                .query((row, index) -> {
                    UUID id = row.getObject("id", UUID.class);
                    String plan = row.getString("plan");
                    Subscription subscription = plan == null
                            ? null
                            : new Subscription(
                                    id,
                                    Subscription.Plan.valueOf(plan),
                                    instant(row.getTimestamp("paid_until")),
                                    instant(row.getTimestamp("created_at")));
                    return new ProfessionalBilling(id, subscription, row.getBoolean("live"));
                })
                .list();
    }

    @Override
    public List<PlusBilling> plusBilling(Collection<UUID> accountIds) {
        // A conta com o Plus pago ou com alguma assinatura do Plus, viva ou não.
        return jdbc.sql("""
                        select plus.client_id, paid.paid_until,
                               exists (select 1 from plus_subscription renewing
                                        where renewing.client_id = plus.client_id and renewing.ended_at is null)
                                   as live
                          from (select client_id from client_plus where client_id in (:ids)
                                union
                                select client_id from plus_subscription where client_id in (:ids)) plus
                          left join client_plus paid on paid.client_id = plus.client_id
                        """)
                .param("ids", accountIds)
                .query((row, index) -> new PlusBilling(
                        row.getObject("client_id", UUID.class),
                        instant(row.getTimestamp("paid_until")),
                        row.getBoolean("live")))
                .list();
    }

    private static Instant instant(Timestamp value) {
        return value == null ? null : value.toInstant();
    }
}

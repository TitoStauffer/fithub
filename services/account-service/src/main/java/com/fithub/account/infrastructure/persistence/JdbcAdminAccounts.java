package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.AdminAccounts;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** As cobranças da conta para o detalhe do admin (DEV-0330), das tabelas da V7 (profissional) e da V14 (Plus). */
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
}

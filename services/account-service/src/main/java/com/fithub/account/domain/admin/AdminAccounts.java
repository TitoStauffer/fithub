package com.fithub.account.domain.admin;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * O que o account-service guarda de uma conta para o detalhe do painel de admin (DEV-0330, ADR-021) além do que as
 * portas da assinatura e do Plus já leem: as últimas cobranças, do plano do profissional e do Plus, juntas.
 */
public interface AdminAccounts {

    /** De onde vem a cobrança. */
    enum Product {
        /** A assinatura do profissional (Profissional ou Ilimitado). */
        PROFESSIONAL_PLAN,
        /** O Plus do cliente. */
        PLUS
    }

    /**
     * Uma cobrança confirmada.
     *
     * @param refundedAt o estorno ou o chargeback; nulo se não houve
     */
    record Payment(Product product, BigDecimal value, LocalDate dueDate, Instant confirmedAt, Instant refundedAt) {}

    /** As cobranças confirmadas da conta, da mais nova para a mais antiga, no máximo {@code limit}. */
    List<Payment> recentPayments(UUID accountId, int limit);
}

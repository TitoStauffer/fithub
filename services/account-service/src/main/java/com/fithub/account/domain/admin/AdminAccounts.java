package com.fithub.account.domain.admin;

import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * O que o account-service guarda de uma conta para o painel de admin (ADR-021) além do que as portas da assinatura e do
 * Plus já leem: as últimas cobranças, do plano do profissional e do Plus, juntas, para o detalhe (DEV-0330); e a
 * assinatura e o Plus de várias contas de uma vez, para a lista (DEV-0354).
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

    /**
     * A cobrança de uma assinatura do Asaas, para a lista (DEV-0354). O período pago vai até o dia seguinte ao
     * vencimento do ciclo seguinte (DEV-0100): a próxima cobrança vence no dia anterior ao fim do período pago, em São
     * Paulo. Só a assinatura viva cobra.
     *
     * @param nextChargeOn o vencimento da próxima cobrança; nulo sem assinatura viva ou antes do primeiro pagamento
     * @param overdue a assinatura viva sem período pago valendo: a cobrança venceu e não foi confirmada
     */
    record Charge(LocalDate nextChargeOn, boolean overdue) {

        private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

        /**
         * @param paidUntil até quando vale o período pago; nulo se nada foi pago
         * @param live se há assinatura viva no Asaas
         */
        public static Charge of(Instant paidUntil, boolean live, Instant now) {
            if (!live) {
                return new Charge(null, false);
            }
            boolean paid = paidUntil != null && now.isBefore(paidUntil);
            LocalDate next = paidUntil == null
                    ? null
                    : LocalDate.ofInstant(paidUntil, ZONE).minusDays(1);
            return new Charge(next, !paid);
        }
    }

    /**
     * A assinatura de um profissional, para a lista.
     *
     * @param subscription nula se o profissional não tem a linha da assinatura
     * @param live se há assinatura viva no Asaas
     */
    record ProfessionalBilling(UUID professionalId, Subscription subscription, boolean live) {}

    /**
     * O Plus pago de um cliente, para a lista.
     *
     * @param paidUntil até quando o Plus está pago; nulo se nunca foi pago
     * @param live se há assinatura viva do Plus no Asaas
     */
    record PlusBilling(UUID clientId, Instant paidUntil, boolean live) {}

    /** As assinaturas dos profissionais entre {@code accountIds}; quem não é profissional não aparece. */
    List<ProfessionalBilling> professionalBilling(Collection<UUID> accountIds);

    /** O Plus das contas entre {@code accountIds} que têm o Plus pago ou uma assinatura dele. */
    List<PlusBilling> plusBilling(Collection<UUID> accountIds);
}

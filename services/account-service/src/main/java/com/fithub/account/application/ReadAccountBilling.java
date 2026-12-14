package com.fithub.account.application;

import com.fithub.account.domain.admin.AdminAccounts;
import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A parte do account-service no detalhe da conta do painel de admin (DEV-0330, ADR-021): o cadastro de profissional com
 * a assinatura, o Plus pago do cliente e as últimas cobranças. Nada de saúde: o account-service não guarda nenhum. Cada
 * leitura fica na auditoria do admin, na mesma transação, com quem viu e qual conta.
 */
@Service
public class ReadAccountBilling {

    /** Quantas cobranças o detalhe mostra, das mais novas. */
    public static final int PAYMENTS = 10;

    private final ProfessionalRepository professionals;
    private final SubscriptionRepository subscriptions;
    private final PaymentRecords paymentRecords;
    private final PlusRecords plusRecords;
    private final AdminAccounts accounts;
    private final AdminAudit audit;
    private final Clock clock;

    public ReadAccountBilling(
            ProfessionalRepository professionals,
            SubscriptionRepository subscriptions,
            PaymentRecords paymentRecords,
            PlusRecords plusRecords,
            AdminAccounts accounts,
            AdminAudit audit,
            Clock clock) {
        this.professionals = professionals;
        this.subscriptions = subscriptions;
        this.paymentRecords = paymentRecords;
        this.plusRecords = plusRecords;
        this.accounts = accounts;
        this.audit = audit;
        this.clock = clock;
    }

    /**
     * @param professional o cadastro de profissional e a assinatura; vazio se a conta não é profissional
     * @param plus o Plus pago; vazio se o cliente nunca pagou nem tem assinatura viva
     * @param payments as últimas cobranças confirmadas, da mais nova para a mais antiga
     */
    public record View(
            Optional<ProfessionalPart> professional, Optional<PlusPart> plus, List<AdminAccounts.Payment> payments) {}

    /**
     * @param plan o plano em vigor agora
     * @param paidUntil até quando vale o período pago; vazio se nada foi pago
     * @param billingPlan o plano que a assinatura viva do Asaas cobra; vazio sem assinatura viva
     */
    public record ProfessionalPart(
            Professional professional,
            Subscription.Status status,
            Subscription.Plan plan,
            Optional<Instant> paidUntil,
            Optional<Subscription.Plan> billingPlan) {}

    /**
     * @param active se o Plus pago vale agora
     * @param paidUntil até quando o Plus está pago; vazio se nunca foi pago
     * @param renewingCycle o ciclo da assinatura viva do Asaas; vazio sem assinatura ou depois de cancelar
     */
    public record PlusPart(boolean active, Optional<Instant> paidUntil, Optional<PlusPlan.Cycle> renewingCycle) {}

    @Transactional
    public View read(UUID accountId, String adminId) {
        Instant now = clock.instant();
        Optional<ProfessionalPart> professional = professionals
                .findById(accountId)
                .map(found -> {
                    Optional<Subscription> subscription = subscriptions.findByProfessional(accountId);
                    return new ProfessionalPart(
                            found,
                            subscription.map(it -> it.status(now)).orElse(Subscription.Status.FREE),
                            subscription.map(it -> it.planAt(now)).orElse(Subscription.Plan.START),
                            subscription.map(Subscription::paidUntil),
                            paymentRecords.liveSubscription(accountId).map(PaymentRecords.SubscriptionRecord::plan));
                });
        Optional<Instant> plusPaidUntil = plusRecords.paidUntil(accountId);
        Optional<PlusPlan.Cycle> renewing =
                plusRecords.liveSubscription(accountId).map(PlusRecords.Subscription::cycle);
        Optional<PlusPart> plus = plusPaidUntil.isPresent() || renewing.isPresent()
                ? Optional.of(new PlusPart(plusPaidUntil.filter(now::isBefore).isPresent(), plusPaidUntil, renewing))
                : Optional.empty();
        View view = new View(professional, plus, accounts.recentPayments(accountId, PAYMENTS));
        audit.record(adminId, AdminAudit.Action.ACCOUNT_VIEWED, accountId, null, null, now);
        return view;
    }
}

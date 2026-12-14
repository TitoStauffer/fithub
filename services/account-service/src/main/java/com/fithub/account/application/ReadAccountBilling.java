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
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A parte do account-service no detalhe da conta (DEV-0330) e na lista de contas (DEV-0354) do painel de admin
 * (ADR-021): o cadastro de profissional com a assinatura, o Plus pago do cliente e as últimas cobranças; na lista, o
 * plano em vigor, a próxima cobrança e o atraso de cada conta da página. Nada de saúde: o account-service não guarda
 * nenhum. Cada leitura fica na auditoria do admin, na mesma transação, com quem viu e qual conta.
 */
@Service
public class ReadAccountBilling {

    /** Quantas cobranças o detalhe mostra, das mais novas. */
    public static final int PAYMENTS = 10;

    /** Quantas contas a lista pede de uma vez: uma página da lista do client-service. */
    public static final int MAX_ACCOUNTS = 50;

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

    /** Mais contas que uma página da lista. */
    public static final class TooManyAccountsException extends RuntimeException {

        public TooManyAccountsException() {
            super("Peça no máximo " + MAX_ACCOUNTS + " contas de uma vez.");
        }
    }

    /**
     * A cobrança de uma conta na lista.
     *
     * @param professional o plano em vigor e a cobrança do profissional; vazio se a conta não é profissional
     * @param plus a cobrança do Plus; vazio se a conta nunca teve o Plus pago nem uma assinatura dele
     */
    public record Listed(
            UUID accountId, Optional<ProfessionalCharge> professional, Optional<AdminAccounts.Charge> plus) {}

    /** O plano em vigor agora ({@link Subscription#planAt}) e a cobrança da assinatura do profissional. */
    public record ProfessionalCharge(Subscription.Plan plan, AdminAccounts.Charge charge) {}

    /**
     * O plano em vigor, a próxima cobrança e o atraso das contas pedidas (até {@link #MAX_ACCOUNTS}), só das que têm algo
     * aqui, sem ordem. Cada conta pedida fica na auditoria, tenha algo aqui ou não, como no detalhe.
     */
    @Transactional
    public List<Listed> list(List<UUID> accountIds, String adminId) {
        Set<UUID> ids = new LinkedHashSet<>(accountIds);
        if (ids.size() > MAX_ACCOUNTS) {
            throw new TooManyAccountsException();
        }
        if (ids.isEmpty()) {
            return List.of();
        }
        Instant now = clock.instant();
        Map<UUID, AdminAccounts.ProfessionalBilling> professionalsById = accounts.professionalBilling(ids).stream()
                .collect(Collectors.toMap(AdminAccounts.ProfessionalBilling::professionalId, Function.identity()));
        Map<UUID, AdminAccounts.PlusBilling> plusById = accounts.plusBilling(ids).stream()
                .collect(Collectors.toMap(AdminAccounts.PlusBilling::clientId, Function.identity()));
        // As contas que as consultas acharam: o filtro pelas contas pedidas é só delas.
        Set<UUID> found = new LinkedHashSet<>(professionalsById.keySet());
        found.addAll(plusById.keySet());
        List<Listed> listed = found.stream()
                .map(id -> new Listed(
                        id,
                        Optional.ofNullable(professionalsById.get(id)).map(billing -> professionalCharge(billing, now)),
                        Optional.ofNullable(plusById.get(id))
                                .map(plus -> AdminAccounts.Charge.of(plus.paidUntil(), plus.live(), now))))
                .toList();
        ids.forEach(id -> audit.record(adminId, AdminAudit.Action.ACCOUNT_LISTED, id, null, null, now));
        return listed;
    }

    private static ProfessionalCharge professionalCharge(AdminAccounts.ProfessionalBilling billing, Instant now) {
        Subscription subscription = billing.subscription();
        Subscription.Plan plan = subscription == null ? Subscription.Plan.START : subscription.planAt(now);
        Instant paidUntil = subscription == null ? null : subscription.paidUntil();
        return new ProfessionalCharge(plan, AdminAccounts.Charge.of(paidUntil, billing.live(), now));
    }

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

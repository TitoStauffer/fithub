package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.OptionalInt;
import org.springframework.stereotype.Service;

/**
 * A assinatura do profissional da conta autenticada (DEV-0099), com o estado e o plano no instante da leitura e o preço
 * de cada plano com o limite dele e o plano que a assinatura do Asaas cobra (DEV-0301), para a tela escolher e trocar o
 * plano sem repetir o catálogo. Com assinatura viva, traz o valor que ela cobra e, quando o catálogo mudou o preço do
 * plano dela, o preço que passa a valer (DEV-0361).
 */
@Service
public class MySubscription {

    private final ProfessionalRepository professionals;
    private final SubscriptionRepository subscriptions;
    private final PlanCatalogRepository catalogs;
    private final PaymentRecords records;
    private final Clock clock;

    public MySubscription(
            ProfessionalRepository professionals,
            SubscriptionRepository subscriptions,
            PlanCatalogRepository catalogs,
            PaymentRecords records,
            Clock clock) {
        this.professionals = professionals;
        this.subscriptions = subscriptions;
        this.catalogs = catalogs;
        this.records = records;
        this.clock = clock;
    }

    /**
     * A assinatura, o estado e o plano agora.
     *
     * @param plan o plano em vigor agora (DEV-0230)
     * @param terms o preço do plano em vigor
     * @param maxActiveClients o limite de clientes ativos em vigor, já com a conferência do registro (FR-60)
     * @param registration a situação do registro no conselho (DEV-0231)
     * @param offerValue o valor mensal do checkout sem plano escolhido: o do Ilimitado
     * @param plans cada plano com o preço e o limite, já com a conferência do registro (DEV-0301)
     * @param billingPlan o plano que a assinatura viva do Asaas cobra; vazio sem assinatura viva, inclusive depois de
     *     voltar ao Início
     * @param billingValue o valor mensal que a assinatura viva cobra hoje; vazio sem assinatura viva ou com o valor
     *     ainda desconhecido (assinatura ligada antes da DEV-0361, até a próxima cobrança confirmada)
     * @param nextBillingValue o preço do plano dela no catálogo, quando difere do valor que ela cobra (ou ele é
     *     desconhecido): a assinatura passa a ele quando a próxima cobrança confirmar, e a cobrança seguinte vem nele;
     *     vazio sem assinatura viva ou com o valor igual
     */
    public record View(
            Subscription subscription,
            Subscription.Status status,
            Subscription.Plan plan,
            PlanCatalog.Terms terms,
            OptionalInt maxActiveClients,
            Professional.Situation registration,
            BigDecimal offerValue,
            List<PlanOption> plans,
            Optional<Subscription.Plan> billingPlan,
            Optional<BigDecimal> billingValue,
            Optional<BigDecimal> nextBillingValue) {}

    /** Um plano do catálogo, com o preço mensal e o limite de clientes ativos (vazio é sem limite). */
    public record PlanOption(Subscription.Plan plan, BigDecimal price, OptionalInt maxActiveClients) {}

    /** Vazio se a conta não tem cadastro de profissional. */
    public Optional<View> of(String accountId) {
        Instant now = clock.instant();
        return professionals
                .findByAccountId(accountId)
                .flatMap(professional -> subscriptions
                        .findByProfessional(professional.id())
                        .map(subscription -> {
                            Subscription.Plan plan = subscription.planAt(now);
                            boolean verified = professional.registrationVerified();
                            PlanCatalog catalog = catalogs.current();
                            List<PlanOption> plans = Arrays.stream(Subscription.Plan.values())
                                    .map(option -> new PlanOption(
                                            option,
                                            catalog.of(option).price(),
                                            catalog.maxActiveClients(option, verified)))
                                    .toList();
                            Optional<PaymentRecords.SubscriptionRecord> live =
                                    records.liveSubscription(professional.id());
                            return new View(
                                    subscription,
                                    subscription.status(now),
                                    plan,
                                    catalog.of(plan),
                                    catalog.maxActiveClients(plan, verified),
                                    professional.situation(),
                                    catalog.of(Subscription.Plan.UNLIMITED).price(),
                                    plans,
                                    live.map(PaymentRecords.SubscriptionRecord::plan),
                                    live.map(PaymentRecords.SubscriptionRecord::value),
                                    live.map(billing ->
                                                    catalog.of(billing.plan()).price())
                                            .filter(price -> live.get().value() == null
                                                    || live.get().value().compareTo(price) != 0));
                        }));
    }
}

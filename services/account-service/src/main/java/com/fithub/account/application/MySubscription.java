package com.fithub.account.application;

import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.OptionalInt;
import org.springframework.stereotype.Service;

/**
 * A assinatura do profissional da conta autenticada (DEV-0099), com o estado e o plano no instante da leitura e o preço
 * do checkout sem plano escolhido, o do Ilimitado (DEV-0232), que a tela atual mostra até a escolha de plano (DEV-0301).
 */
@Service
public class MySubscription {

    private final ProfessionalRepository professionals;
    private final SubscriptionRepository subscriptions;
    private final PlanCatalog catalog;
    private final Clock clock;

    public MySubscription(
            ProfessionalRepository professionals,
            SubscriptionRepository subscriptions,
            PlanCatalog catalog,
            Clock clock) {
        this.professionals = professionals;
        this.subscriptions = subscriptions;
        this.catalog = catalog;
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
     */
    public record View(
            Subscription subscription,
            Subscription.Status status,
            Subscription.Plan plan,
            PlanCatalog.Terms terms,
            OptionalInt maxActiveClients,
            Professional.Situation registration,
            BigDecimal offerValue) {}

    /** Vazio se a conta não tem cadastro de profissional. */
    public Optional<View> of(String accountId) {
        Instant now = clock.instant();
        return professionals
                .findByAccountId(accountId)
                .flatMap(professional -> subscriptions
                        .findByProfessional(professional.id())
                        .map(subscription -> {
                            Subscription.Plan plan = subscription.planAt(now);
                            return new View(
                                    subscription,
                                    subscription.status(now),
                                    plan,
                                    catalog.of(plan),
                                    catalog.maxActiveClients(plan, professional.registrationVerified()),
                                    professional.situation(),
                                    catalog.of(Subscription.Plan.UNLIMITED).price());
                        }));
    }
}

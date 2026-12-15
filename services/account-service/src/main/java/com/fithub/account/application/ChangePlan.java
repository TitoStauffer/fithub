package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.OptionalInt;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Troca de plano do profissional (DEV-0300, decisão do Tito em 07/12/2026, PRD seção 9.2). A troca muda o valor da
 * assinatura do Asaas e o plano que ela paga; o período pago não muda e não há cobrança de diferença.
 * <ul>
 * <li><b>Subir</b> vale na hora: o plano pago passa ao novo, e o {@code AssinaturaAlterada} leva o limite maior.</li>
 * <li><b>Descer</b> vale no fim do período pago: o plano atual fica até lá, e a primeira cobrança confirmada do valor
 * menor estende o período já no plano novo.</li>
 * <li><b>Voltar ao Início</b> cancela a assinatura no Asaas; o plano pago vale até o fim do período, e o checkout novo
 * abre depois dele.</li>
 * <li>Pedir o plano que a assinatura já paga não muda nada, nem no Asaas. A troca é serializada por profissional pela
 * trava da linha da assinatura.</li>
 * <li>O account-service não conhece os clientes ativos: a resposta traz o limite do plano novo, e a tela compara. Com
 * mais clientes que o limite, valem as travas que já existem (DEV-0246).</li>
 * </ul>
 */
@Service
public class ChangePlan {

    private static final Logger log = LoggerFactory.getLogger(ChangePlan.class);

    private final ProfessionalRepository professionals;
    private final SubscriptionRepository subscriptions;
    private final PaymentRecords records;
    private final PaymentGateway gateway;
    private final SubscriptionEvents events;
    private final PlanCatalogRepository catalogs;
    private final Clock clock;

    public ChangePlan(
            ProfessionalRepository professionals,
            SubscriptionRepository subscriptions,
            PaymentRecords records,
            PaymentGateway gateway,
            SubscriptionEvents events,
            PlanCatalogRepository catalogs,
            Clock clock) {
        this.professionals = professionals;
        this.subscriptions = subscriptions;
        this.records = records;
        this.gateway = gateway;
        this.events = events;
        this.catalogs = catalogs;
        this.clock = clock;
    }

    /** O resultado da troca. */
    public sealed interface Result {
        /**
         * A troca aceita.
         *
         * @param plan o plano pedido
         * @param effectiveAt quando o plano pedido passa a valer: agora ao subir, o fim do período pago ao descer
         * @param maxActiveClients o limite de clientes ativos do plano pedido; vazio é sem limite
         * @param changed se a troca mudou alguma coisa; falso quando o plano já era o pedido
         */
        record Changed(Subscription.Plan plan, Instant effectiveAt, OptionalInt maxActiveClients, boolean changed)
                implements Result {}

        record NotProfessional() implements Result {}

        /** Plano pago sem assinatura viva no Asaas: a assinatura começa pelo checkout. */
        record NoSubscription() implements Result {}
    }

    @Transactional
    public Result change(String accountId, Subscription.Plan plan) {
        Optional<Professional> professional = professionals.findByAccountId(accountId);
        if (professional.isEmpty()) {
            return new Result.NotProfessional();
        }
        var professionalId = professional.get().id();
        Subscription subscription = subscriptions
                .lockByProfessional(professionalId)
                .orElseThrow(() -> new IllegalStateException("Profissional sem assinatura."));
        Instant now = clock.instant();
        boolean paid = subscription.status(now) == Subscription.Status.ACTIVE;
        Optional<PaymentRecords.SubscriptionRecord> live = records.liveSubscription(professionalId);
        PlanCatalog catalog = catalogs.current();
        OptionalInt max = catalog.maxActiveClients(plan, professional.get().registrationVerified());
        Instant endOfPeriod = paid ? subscription.paidUntil() : now;

        if (plan == Subscription.Plan.START) {
            if (live.isEmpty()) {
                return new Result.Changed(plan, endOfPeriod, max, false);
            }
            gateway.cancel(live.get().id());
            records.endSubscription(live.get().id(), now);
            log.info("Assinatura {} cancelada pela volta ao Início", live.get().id());
            return new Result.Changed(plan, endOfPeriod, max, true);
        }
        if (live.isEmpty()) {
            return new Result.NoSubscription();
        }
        // Descer só vale no fim do período pago; subir vale agora. Sem período valendo, o fim dele já é agora.
        boolean down = plan.ordinal() < subscription.plan().ordinal();
        Instant effectiveAt = down ? endOfPeriod : now;
        if (live.get().plan() == plan) {
            return new Result.Changed(plan, effectiveAt, max, false);
        }
        BigDecimal price = catalog.of(plan).price();
        gateway.changeValue(live.get().id(), price);
        // O valor gravado é o que o Asaas passa a cobrar: a conferência da próxima cobrança compara com ele (DEV-0361).
        records.changeSubscriptionPlan(live.get().id(), plan, price);
        if (paid && plan.ordinal() > subscription.plan().ordinal()) {
            subscriptions
                    .changePlan(professionalId, plan)
                    .ifPresent(changed -> events.changed(changed, clock.instant()));
        }
        log.info("Assinatura {} passou a pagar o plano {}", live.get().id(), plan);
        return new Result.Changed(plan, effectiveAt, max, true);
    }
}

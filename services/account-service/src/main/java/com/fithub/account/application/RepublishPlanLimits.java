package com.fithub.account.application;

import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Mudar um limite do catálogo dos planos é trocar a variável e reiniciar o serviço (DEV-0230). Ao subir, se os limites
 * não são os já publicados, o {@code AssinaturaAlterada} de todos os profissionais vai de novo para o outbox, na mesma
 * transação que registra os limites novos: uma vez por mudança, mesmo com duas instâncias subindo juntas. Mudar só o
 * preço não republica nada.
 */
@Service
public class RepublishPlanLimits {

    private static final Logger log = LoggerFactory.getLogger(RepublishPlanLimits.class);

    private final PlanCatalog catalog;
    private final SubscriptionRepository subscriptions;
    private final SubscriptionEvents events;
    private final TransactionOperations transaction;
    private final Clock clock;

    public RepublishPlanLimits(
            PlanCatalog catalog,
            SubscriptionRepository subscriptions,
            SubscriptionEvents events,
            TransactionOperations transaction,
            Clock clock) {
        this.catalog = catalog;
        this.subscriptions = subscriptions;
        this.events = events;
        this.transaction = transaction;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        int republished = republishIfChanged();
        if (republished > 0) {
            log.info("Limites dos planos mudaram; evento republicado para {} profissionais", republished);
        }
    }

    /** Devolve quantos eventos foram republicados: zero se os limites já eram os publicados. */
    public int republishIfChanged() {
        Integer count = transaction.execute(status -> {
            Instant now = clock.instant();
            if (!subscriptions.claimCatalog(catalog.limitsFingerprint(), now)) {
                return 0;
            }
            int published = 0;
            for (Subscription subscription : subscriptions.all()) {
                events.changed(subscription, now);
                published++;
            }
            return published;
        });
        return count == null ? 0 : count;
    }
}

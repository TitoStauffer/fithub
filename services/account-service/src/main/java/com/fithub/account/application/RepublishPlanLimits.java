package com.fithub.account.application;

import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Quando os limites do catálogo dos planos não são os já publicados, o {@code AssinaturaAlterada} de todos os
 * profissionais vai de novo para o outbox, na mesma transação que registra os limites novos: uma vez por mudança, mesmo
 * com duas instâncias juntas. Roda na subida (DEV-0230) e, desde a DEV-0331, na troca do catálogo pelo admin, dentro da
 * transação da troca. Mudar só o preço não republica nada.
 */
@Service
public class RepublishPlanLimits {

    private static final Logger log = LoggerFactory.getLogger(RepublishPlanLimits.class);

    private final PlanCatalogRepository catalogs;
    private final SubscriptionRepository subscriptions;
    private final SubscriptionEvents events;
    private final TransactionOperations transaction;
    private final Clock clock;

    public RepublishPlanLimits(
            PlanCatalogRepository catalogs,
            SubscriptionRepository subscriptions,
            SubscriptionEvents events,
            TransactionOperations transaction,
            Clock clock) {
        this.catalogs = catalogs;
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

    /**
     * Devolve quantos eventos foram republicados: zero se os limites já eram os publicados. Chamado dentro de uma
     * transação, entra nela.
     */
    public int republishIfChanged() {
        Integer count = transaction.execute(status -> {
            if (!subscriptions.claimCatalog(catalogs.current().limitsFingerprint(), clock.instant())) {
                return 0;
            }
            List<Subscription> locked = subscriptions.all();
            // O instante vem depois da trava (Code Review do PR #701): um pagamento que travou a linha antes gravou o
            // evento dele com os limites de antes da troca, e o desta republicação precisa sair mais novo que aquele.
            Instant now = clock.instant();
            int published = 0;
            for (Subscription subscription : locked) {
                events.changed(subscription, now);
                published++;
            }
            return published;
        });
        return count == null ? 0 : count;
    }
}

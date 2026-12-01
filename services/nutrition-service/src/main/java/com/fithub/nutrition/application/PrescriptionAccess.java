package com.fithub.nutrition.application;

import com.fithub.nutrition.domain.access.LinkProjection;
import com.fithub.nutrition.domain.access.SubscriptionProjection;
import com.fithub.nutrition.domain.access.SubscriptionRequiredException;
import com.fithub.nutrition.domain.access.SubscriptionState;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Quem pode criar e editar prescrições (DEV-0101, DEV-0246, FR-05, FR-06): o profissional com assinatura válida e,
 * desde os planos por faixa, com no máximo tantos clientes ativos quanto o plano em vigor permite. Cliente ativo é
 * vínculo ativo dentro do acompanhamento. Sem evento recebido do profissional, não bloqueia (só cadastros de
 * desenvolvimento anteriores à assinatura ficam assim).
 */
@Service
public class PrescriptionAccess {

    private final SubscriptionProjection subscriptions;
    private final LinkProjection links;
    private final Clock clock;

    public PrescriptionAccess(SubscriptionProjection subscriptions, LinkProjection links, Clock clock) {
        this.subscriptions = subscriptions;
        this.links = links;
        this.clock = clock;
    }

    /**
     * Lança {@link SubscriptionRequiredException} se a assinatura do profissional venceu ou se ele tem mais clientes
     * ativos que o plano em vigor permite.
     */
    public void requireSubscription(String professionalAccount) {
        UUID professionalId = UUID.fromString(professionalAccount);
        Optional<SubscriptionState> found = subscriptions.find(professionalId);
        if (found.isEmpty()) {
            return;
        }
        Instant now = clock.instant();
        SubscriptionState state = found.get();
        if (!state.allowsPrescribingAt(now)) {
            throw SubscriptionRequiredException.expired();
        }
        Integer max = state.maxActiveClientsAt(now);
        if (max == null) {
            return;
        }
        int activeClients = links.activeClients(professionalId).size();
        if (activeClients > max) {
            throw SubscriptionRequiredException.limitReached(activeClients, max);
        }
    }

    /** Projeta o {@code AssinaturaAlterada}. */
    public void subscriptionChanged(UUID professionalId, SubscriptionState state, Instant occurredAt) {
        subscriptions.update(professionalId, state, occurredAt);
    }
}

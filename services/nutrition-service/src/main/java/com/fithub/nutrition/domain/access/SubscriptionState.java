package com.fithub.nutrition.domain.access;

import java.time.Instant;

/**
 * A assinatura do profissional como chegou no último {@code AssinaturaAlterada} (DEV-0101, DEV-0246, FR-06). Evento
 * antigo, com {@code validUntil}, bloqueia nesse instante sem esperar outro evento; sem ele, vale o {@code active}.
 * Desde a DEV-0230, o evento vem sem {@code validUntil} e com os limites de clientes ativos: o do plano pago até o
 * {@code paidUntil} e o do Início depois. Limite nulo é sem limite.
 */
public record SubscriptionState(
        boolean active, Instant validUntil, Instant paidUntil, Integer maxActiveClients, Integer freeMaxActiveClients) {

    /** O estado de um evento anterior à DEV-0230, sem os limites. */
    public SubscriptionState(boolean active, Instant validUntil) {
        this(active, validUntil, null, null, null);
    }

    public boolean allowsPrescribingAt(Instant now) {
        return validUntil != null ? now.isBefore(validUntil) : active;
    }

    /**
     * O limite de clientes ativos em {@code now}: o do plano pago enquanto o {@code paidUntil} não chega, o do Início
     * depois. Nulo é sem limite; o evento antigo não traz limite e bloqueia só pela data.
     */
    public Integer maxActiveClientsAt(Instant now) {
        return paidUntil != null && now.isBefore(paidUntil) ? maxActiveClients : freeMaxActiveClients;
    }
}

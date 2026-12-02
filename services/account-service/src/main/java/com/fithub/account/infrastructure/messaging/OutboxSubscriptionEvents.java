package com.fithub.account.infrastructure.messaging;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava o {@code AssinaturaAlterada} no outbox (DEV-0101, DEV-0230): routing key
 * {@code account.subscription-changed.v1}. Com os planos por faixa, a assinatura nunca bloqueia por si: o evento leva
 * os limites de clientes ativos, o do plano pago até o {@code paidUntil} e o do Início depois, e cada serviço troca de
 * limite sozinho quando o período pago acaba, sem rotina agendada aqui para avisar.
 */
@Component
class OutboxSubscriptionEvents implements SubscriptionEvents {

    static final String CHANGED = "account.subscription-changed.v1";

    private final OutboxWriter outbox;
    private final PlanCatalog catalog;
    private final ProfessionalRepository professionals;

    OutboxSubscriptionEvents(OutboxWriter outbox, PlanCatalog catalog, ProfessionalRepository professionals) {
        this.outbox = outbox;
        this.catalog = catalog;
        this.professionals = professionals;
    }

    /**
     * Payload v1. Sem {@code validUntil}, o consumidor anterior à DEV-0246 segue o {@code active} e não bloqueia; os
     * limites são campos opcionais acrescentados de forma compatível. Campo nulo não sai no JSON: limite ausente é sem
     * limite.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Changed(
            UUID professionalId,
            boolean active,
            Instant occurredAt,
            Instant paidUntil,
            Integer maxActiveClients,
            Integer freeMaxActiveClients) {}

    @Override
    public void changed(Subscription subscription, Instant now) {
        boolean paid = subscription.status(now) == Subscription.Status.ACTIVE;
        // Lido na mesma transação de quem chama: no cadastro, o profissional acabou de ser gravado (DEV-0231).
        boolean verified = professionals
                .findById(subscription.professionalId())
                .map(Professional::registrationVerified)
                .orElse(false);
        outbox.append(
                CHANGED,
                new Changed(
                        subscription.professionalId(),
                        true,
                        now,
                        paid ? subscription.paidUntil() : null,
                        paid ? limitOf(subscription.plan(), verified) : null,
                        limitOf(Subscription.Plan.START, verified)));
    }

    private Integer limitOf(Subscription.Plan plan, boolean verified) {
        var max = catalog.maxActiveClients(plan, verified);
        return max.isPresent() ? max.getAsInt() : null;
    }
}

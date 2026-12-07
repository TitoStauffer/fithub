package com.fithub.client.infrastructure.messaging;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava o {@code DireitoDoClienteAlterado} no outbox (DEV-0233): routing key {@code client.entitlement-changed.v1},
 * na exchange do serviço. Leva só o vínculo e as datas, sem dado do perfil.
 */
@Component
class OutboxEntitlementEvents implements EntitlementEvents {

    static final String CHANGED = "client.entitlement-changed.v1";

    private final OutboxWriter outbox;

    OutboxEntitlementEvents(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    /** Payload v1. O {@code plusUntil} são os 30 dias de Plus depois do fim do vínculo (DEV-0236); nulo não sai. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Changed(UUID clientId, boolean linked, LocalDate linkedUntil, Instant plusUntil, Instant occurredAt) {}

    @Override
    public void changed(ClientEntitlement entitlement, Instant at) {
        outbox.append(
                CHANGED,
                new Changed(
                        entitlement.clientId(),
                        entitlement.linked(),
                        entitlement.linkedUntil(),
                        entitlement.plusUntil(),
                        at));
    }
}

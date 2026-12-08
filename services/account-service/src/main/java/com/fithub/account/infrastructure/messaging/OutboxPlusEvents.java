package com.fithub.account.infrastructure.messaging;

import com.fithub.account.domain.plus.PlusEvents;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava o {@code PlusDoClienteAlterado} no outbox (DEV-0302): routing key {@code account.client-plus-changed.v1}. O
 * client-service junta o Plus pago com o do vínculo no direito do cliente (DEV-0305).
 */
@Component
class OutboxPlusEvents implements PlusEvents {

    static final String CHANGED = "account.client-plus-changed.v1";

    private final OutboxWriter outbox;

    OutboxPlusEvents(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    /** Payload v1: o fim do Plus pago, sempre presente; no estorno, o instante dele. */
    record Changed(UUID clientId, Instant paidUntil, Instant occurredAt) {}

    @Override
    public void changed(UUID clientId, Instant paidUntil, Instant occurredAt) {
        outbox.append(CHANGED, new Changed(clientId, paidUntil, occurredAt));
    }
}

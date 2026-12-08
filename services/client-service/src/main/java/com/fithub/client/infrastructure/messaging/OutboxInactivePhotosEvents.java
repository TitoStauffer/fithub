package com.fithub.client.infrastructure.messaging;

import com.fithub.client.domain.assessment.InactivePhotosEvents;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava o {@code FotosApagadasPorInatividade} no outbox (DEV-0298): routing key
 * {@code client.inactive-photos-erased.v1}, na exchange do serviço. Leva só o cliente e o instante; o nutrition apaga
 * as fotos do prato ao receber (DEV-0299).
 */
@Component
class OutboxInactivePhotosEvents implements InactivePhotosEvents {

    static final String ERASED = "client.inactive-photos-erased.v1";

    private final OutboxWriter outbox;

    OutboxInactivePhotosEvents(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    /** Payload v1. */
    record Erased(UUID clientId, Instant occurredAt) {}

    @Override
    public void erased(UUID clientId, Instant at) {
        outbox.append(ERASED, new Erased(clientId, at));
    }
}

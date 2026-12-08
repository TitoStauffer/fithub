package com.fithub.nutrition.infrastructure.messaging;

import com.fithub.commons.messaging.OutboxWriter;
import com.fithub.nutrition.domain.log.MealPhotoEvents;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava o {@code FotosDoPratoAlteradas} no outbox (DEV-0312): routing key {@code nutrition.meal-photos-changed.v1}, na
 * exchange do serviço. Leva só o cliente, o estado e o instante; o client-service o usa no aviso e na exclusão das fotos
 * por inatividade (DEV-0310).
 */
@Component
class OutboxMealPhotoEvents implements MealPhotoEvents {

    static final String CHANGED = "nutrition.meal-photos-changed.v1";

    private final OutboxWriter outbox;

    OutboxMealPhotoEvents(OutboxWriter outbox) {
        this.outbox = outbox;
    }

    /** Payload v1. */
    record Changed(UUID clientId, boolean hasPhotos, Instant occurredAt) {}

    @Override
    public void changed(UUID clientId, boolean hasPhotos, Instant at) {
        outbox.append(CHANGED, new Changed(clientId, hasPhotos, at));
    }
}

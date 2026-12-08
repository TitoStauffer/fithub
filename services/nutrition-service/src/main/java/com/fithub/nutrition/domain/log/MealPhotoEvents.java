package com.fithub.nutrition.domain.log;

import java.time.Instant;
import java.util.UUID;

/** Eventos das fotos do prato (DEV-0312). */
public interface MealPhotoEvents {

    /**
     * Grava o {@code FotosDoPratoAlteradas} com o estado do cliente depois da mudança. Chamado na transação da mudança.
     */
    void changed(UUID clientId, boolean hasPhotos, Instant at);
}

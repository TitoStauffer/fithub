package com.fithub.client.domain.assessment;

import java.time.Instant;
import java.util.UUID;

/** O evento das fotos apagadas por inatividade (DEV-0298), que leva o nutrition a apagar as fotos do prato. */
public interface InactivePhotosEvents {

    /** Grava o evento na transação da exclusão das fotos. */
    void erased(UUID clientId, Instant at);
}

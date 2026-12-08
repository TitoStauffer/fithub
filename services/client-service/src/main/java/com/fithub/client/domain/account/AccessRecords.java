package com.fithub.client.domain.account;

import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/** O último acesso de cada cliente (DEV-0297, porta do domínio), para apagar as fotos do grátis inativo (DEV-0298). */
public interface AccessRecords {

    /**
     * Grava o dia do acesso, só se o cliente tem perfil e a data guardada é anterior: no máximo uma escrita por cliente
     * por dia.
     */
    void record(UUID clientId, LocalDate on);

    /** O dia do último acesso; vazio se nunca foi registrado. */
    Optional<LocalDate> lastAccessOf(UUID clientId);
}

package com.fithub.training.domain.access;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Projeção do {@code ProfissionalCadastrado} do account-service: o nome de exibição do profissional (DEV-0212). */
public interface ProfessionalDirectory {

    /** Guarda o nome do evento; um evento mais antigo que o guardado não muda nada (chegada fora de ordem). */
    void registered(UUID professionalId, String name, Instant occurredAt);

    Optional<String> name(UUID professionalId);
}

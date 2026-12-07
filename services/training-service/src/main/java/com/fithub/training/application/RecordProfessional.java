package com.fithub.training.application;

import com.fithub.training.domain.access.ProfessionalDirectory;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * O {@code ProfissionalCadastrado} do account-service (DEV-0212): guarda o nome de exibição do profissional, que a
 * ficha ativa do aluno mostra. Roda dentro da transação do consumo idempotente.
 */
@Service
public class RecordProfessional {

    private final ProfessionalDirectory professionals;

    public RecordProfessional(ProfessionalDirectory professionals) {
        this.professionals = professionals;
    }

    public void registered(UUID professionalId, String name, Instant occurredAt) {
        professionals.registered(professionalId, name, occurredAt);
    }
}

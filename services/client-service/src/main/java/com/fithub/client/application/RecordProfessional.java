package com.fithub.client.application;

import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.professional.RegistrationSituation;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Mantém a projeção de profissionais a partir do {@code ProfissionalCadastrado} (DEV-0035) e do {@code RegistroConferido}
 * (DEV-0268).
 */
@Service
public class RecordProfessional {

    private final ProfessionalDirectory professionals;

    public RecordProfessional(ProfessionalDirectory professionals) {
        this.professionals = professionals;
    }

    public void registered(UUID professionalId, ProfessionalType type, String name, Instant occurredAt) {
        professionals.register(professionalId, type, name, occurredAt);
    }

    public void registrationReviewed(UUID professionalId, RegistrationSituation situation, Instant occurredAt) {
        professionals.reviewRegistration(professionalId, situation, occurredAt);
    }
}

package com.fithub.client.application;

import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalPaidPlans;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.professional.RegistrationSituation;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Mantém a projeção de profissionais a partir do {@code ProfissionalCadastrado} (DEV-0035), do {@code RegistroConferido}
 * (DEV-0268) e do {@code AssinaturaAlterada} (DEV-0359, só o fim do período pago).
 */
@Service
public class RecordProfessional {

    private final ProfessionalDirectory professionals;
    private final ProfessionalPaidPlans paidPlans;

    public RecordProfessional(ProfessionalDirectory professionals, ProfessionalPaidPlans paidPlans) {
        this.professionals = professionals;
        this.paidPlans = paidPlans;
    }

    public void registered(UUID professionalId, ProfessionalType type, String name, Instant occurredAt) {
        professionals.register(professionalId, type, name, occurredAt);
    }

    public void registrationReviewed(UUID professionalId, RegistrationSituation situation, Instant occurredAt) {
        professionals.reviewRegistration(professionalId, situation, occurredAt);
    }

    /** {@code paidUntil} nulo: o profissional está sem período pago (no Início). */
    public void subscriptionChanged(UUID professionalId, Instant paidUntil, Instant occurredAt) {
        paidPlans.apply(professionalId, paidUntil, occurredAt);
    }
}

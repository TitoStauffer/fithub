package com.fithub.client.domain.professional;

import java.time.Instant;
import java.util.UUID;

/** O fim do período pago de cada profissional, projetado do {@code AssinaturaAlterada} (DEV-0359, porta do domínio). */
public interface ProfessionalPaidPlans {

    /**
     * Grava até quando vale o plano pago do profissional ({@code null}: sem período pago), se o evento não for mais
     * antigo que o último aplicado. O evento com o mesmo instante vale: é o último a chegar.
     */
    void apply(UUID professionalId, Instant paidUntil, Instant occurredAt);
}

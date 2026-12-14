package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.professional.ProfessionalPaidPlans;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** O plano pago do profissional no Postgres do client-service (DEV-0359, V31). */
@Repository
class JdbcProfessionalPaidPlans implements ProfessionalPaidPlans {

    private final JdbcClient jdbc;

    JdbcProfessionalPaidPlans(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void apply(UUID professionalId, Instant paidUntil, Instant occurredAt) {
        // Evento atrasado não volta o plano. Sem a lista de contas excluídas: o evento só existe para quem tem cadastro
        // de profissional, que a exclusão do lado cliente não apaga (ADR-012).
        jdbc.sql("""
                        insert into professional_paid_plan (professional_id, paid_until, occurred_at)
                        values (:professionalId, :paidUntil, :occurredAt)
                        on conflict (professional_id) do update
                           set paid_until = excluded.paid_until, occurred_at = excluded.occurred_at
                         where professional_paid_plan.occurred_at <= excluded.occurred_at
                        """)
                .param("professionalId", professionalId)
                .param("paidUntil", paidUntil == null ? null : Timestamp.from(paidUntil))
                .param("occurredAt", Timestamp.from(occurredAt))
                .update();
    }
}

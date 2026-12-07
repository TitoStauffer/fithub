package com.fithub.training.infrastructure.persistence;

import com.fithub.training.domain.access.ProfessionalDirectory;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Projeção dos profissionais (migration V24__nome_do_profissional). */
@Repository
class JdbcProfessionalDirectory implements ProfessionalDirectory {

    private final JdbcClient jdbc;

    JdbcProfessionalDirectory(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void registered(UUID professionalId, String name, Instant occurredAt) {
        // O mais novo vence: evento atrasado não volta o nome para trás.
        jdbc.sql("""
                        insert into professional (professional_id, name, occurred_at)
                        values (:id, :name, :occurredAt)
                        on conflict (professional_id) do update
                           set name = excluded.name, occurred_at = excluded.occurred_at
                         where professional.occurred_at < excluded.occurred_at
                        """)
                .param("id", professionalId)
                .param("name", name)
                .param("occurredAt", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public Optional<String> name(UUID professionalId) {
        return jdbc.sql("select name from professional where professional_id = :id")
                .param("id", professionalId)
                .query(String.class)
                .optional();
    }
}

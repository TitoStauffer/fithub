package com.fithub.health.infrastructure.persistence;

import com.fithub.health.domain.access.LinkProjection;
import com.fithub.health.domain.access.ProfessionalType;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Projeção de vínculos no Postgres do health-service (migration V2). O tipo do profissional entra na primeira gravação
 * do vínculo e não muda: o tipo de um vínculo é o do profissional que o aceitou.
 */
@Repository
class JdbcLinkProjection implements LinkProjection {

    private final JdbcClient jdbc;

    JdbcLinkProjection(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void activate(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            Instant occurredAt,
            LocalDate followUpUntil) {
        // Se o vínculo já existe (ativado antes, encerrado antes de a ativação chegar, ou criado por uma renovação que
        // chegou antes), o estado não muda. A data só entra se for de um evento mais novo que o da data guardada.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status,
                            activated_at, follow_up_until, follow_up_at)
                        values (:linkId, :clientId, :professionalId, :type, 'ACTIVE', :at, :until, :followUpAt)
                        on conflict (link_id) do update set
                            activated_at = coalesce(client_link.activated_at, excluded.activated_at),
                            follow_up_until = case when excluded.follow_up_at is not null
                                    and (client_link.follow_up_at is null or excluded.follow_up_at > client_link.follow_up_at)
                                then excluded.follow_up_until else client_link.follow_up_until end,
                            follow_up_at = case when excluded.follow_up_at is not null
                                    and (client_link.follow_up_at is null or excluded.follow_up_at > client_link.follow_up_at)
                                then excluded.follow_up_at else client_link.follow_up_at end
                        """)
                .param("linkId", linkId)
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .param("type", type.name())
                .param("at", Timestamp.from(occurredAt))
                .param("until", followUpUntil)
                .param("followUpAt", followUpUntil == null ? null : Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public void renew(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            LocalDate followUpUntil,
            Instant occurredAt) {
        // Renovação que chega antes da ativação cria o vínculo ativo; a ativação depois só completa o activated_at. O
        // status nunca muda aqui: encerrado continua encerrado.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status,
                            follow_up_until, follow_up_at)
                        values (:linkId, :clientId, :professionalId, :type, 'ACTIVE', :until, :at)
                        on conflict (link_id) do update set
                            follow_up_until = excluded.follow_up_until,
                            follow_up_at = excluded.follow_up_at
                        where client_link.follow_up_at is null or excluded.follow_up_at > client_link.follow_up_at
                        """)
                .param("linkId", linkId)
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .param("type", type.name())
                .param("until", followUpUntil)
                .param("at", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public void end(UUID linkId, UUID clientId, UUID professionalId, ProfessionalType type, Instant occurredAt) {
        // Encerramento sempre vence: cria o vínculo já encerrado se a ativação ainda não chegou, e nenhuma ativação
        // ou renovação atrasada o reativa.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status, ended_at)
                        values (:linkId, :clientId, :professionalId, :type, 'ENDED', :at)
                        on conflict (link_id) do update set status = 'ENDED',
                            ended_at = coalesce(client_link.ended_at, excluded.ended_at)
                        """)
                .param("linkId", linkId)
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .param("type", type.name())
                .param("at", Timestamp.from(occurredAt))
                .update();
    }
}

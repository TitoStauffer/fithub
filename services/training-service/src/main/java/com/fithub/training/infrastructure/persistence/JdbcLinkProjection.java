package com.fithub.training.infrastructure.persistence;

import com.fithub.training.domain.access.LinkProjection;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Projeção de vínculos no Postgres do training-service (migration V2). */
@Repository
class JdbcLinkProjection implements LinkProjection {

    private final JdbcClient jdbc;

    JdbcLinkProjection(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Vínculo dentro da data do acompanhamento (DEV-0240): até o dia da data, inclusive, no calendário de São Paulo. Sem
     * data (vínculo de antes da DEV-0240), vale.
     */
    static final String WITHIN_FOLLOW_UP =
            " and (follow_up_until is null or follow_up_until >= (now() at time zone 'America/Sao_Paulo')::date)";

    @Override
    public void activate(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            Instant occurredAt,
            LocalDate followUpUntil,
            boolean sharesTrainingHistory) {
        // Se o vínculo já existe (ativado antes, encerrado antes de a ativação chegar, ou criado por uma renovação que
        // chegou antes), o estado não muda. A data só entra se for de um evento mais novo que o da data guardada. A
        // escolha do histórico só vem na ativação (DEV-0291): ela completa o vínculo criado antes por outro evento.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at,
                            follow_up_until, follow_up_at, shares_training_history)
                        values (:linkId, :clientId, :professionalId, 'ACTIVE', :at, :until, :followUpAt, :shares)
                        on conflict (link_id) do update set
                            activated_at = coalesce(client_link.activated_at, excluded.activated_at),
                            shares_training_history = excluded.shares_training_history,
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
                .param("at", Timestamp.from(occurredAt))
                .param("until", followUpUntil)
                .param("followUpAt", followUpUntil == null ? null : Timestamp.from(occurredAt))
                .param("shares", sharesTrainingHistory)
                .update();
    }

    @Override
    public Optional<LocalDate> historyStart(UUID professionalId, UUID clientId) {
        // Sem a ativação (vínculo criado por uma renovação que chegou antes), a escolha ainda não chegou: a renovação
        // gravou não compartilhado, e o início vale a partir de hoje (minimização).
        return jdbc.sql("""
                        select (coalesce(activated_at, now()) at time zone 'America/Sao_Paulo')::date as start
                        from client_link
                        where professional_id = :professionalId and client_id = :clientId and status = 'ACTIVE'
                            and not shares_training_history""" + WITHIN_FOLLOW_UP + " order by activated_at desc nulls first limit 1")
                .param("professionalId", professionalId)
                .param("clientId", clientId)
                .query(LocalDate.class)
                .optional();
    }

    @Override
    public void renew(UUID linkId, UUID clientId, UUID professionalId, LocalDate followUpUntil, Instant occurredAt) {
        // Renovação que chega antes da ativação cria o vínculo ativo; a ativação depois completa o activated_at e a
        // escolha do histórico, que até lá vale como não compartilhado (DEV-0291). O status nunca muda aqui: encerrado
        // continua encerrado.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, follow_up_until, follow_up_at,
                            shares_training_history)
                        values (:linkId, :clientId, :professionalId, 'ACTIVE', :until, :at, false)
                        on conflict (link_id) do update set
                            follow_up_until = excluded.follow_up_until,
                            follow_up_at = excluded.follow_up_at
                        where client_link.follow_up_at is null or excluded.follow_up_at > client_link.follow_up_at
                        """)
                .param("linkId", linkId)
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .param("until", followUpUntil)
                .param("at", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public void end(UUID linkId, UUID clientId, UUID professionalId, Instant occurredAt) {
        // Encerramento sempre vence: cria o vínculo já encerrado se a ativação ainda não chegou.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, ended_at)
                        values (:linkId, :clientId, :professionalId, 'ENDED', :at)
                        on conflict (link_id) do update set status = 'ENDED',
                            ended_at = coalesce(client_link.ended_at, excluded.ended_at)
                        """)
                .param("linkId", linkId)
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .param("at", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public boolean hasAnyActiveLink(UUID clientId) {
        return jdbc.sql("select exists (select 1 from client_link where client_id = :clientId and status = 'ACTIVE')")
                .param("clientId", clientId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean followedByPersonal(UUID clientId) {
        // A projeção só tem vínculos de personal (BR-03).
        String activeWithinDate =
                "select exists (select 1 from client_link where client_id = :clientId and status = 'ACTIVE'"
                        + WITHIN_FOLLOW_UP + ")";
        return jdbc.sql(activeWithinDate)
                .param("clientId", clientId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean hasActiveLink(UUID professionalId, UUID clientId) {
        String activeWithinDate = "select exists (select 1 from client_link where professional_id = :professionalId"
                + " and client_id = :clientId and status = 'ACTIVE'" + WITHIN_FOLLOW_UP + ")";
        return jdbc.sql(activeWithinDate)
                .param("professionalId", professionalId)
                .param("clientId", clientId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public List<UUID> activeClients(UUID professionalId) {
        String clientsWithinDate = "select client_id from client_link where professional_id = :professionalId"
                + " and status = 'ACTIVE'" + WITHIN_FOLLOW_UP + " order by activated_at nulls last";
        return jdbc.sql(clientsWithinDate)
                .param("professionalId", professionalId)
                .query(UUID.class)
                .list();
    }
}

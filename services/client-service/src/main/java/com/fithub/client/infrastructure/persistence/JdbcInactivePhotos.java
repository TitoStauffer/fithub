package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.assessment.InactivePhotos;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Aviso e exclusão das fotos por inatividade no plano grátis (migration V27__fotos_apagadas_por_inatividade). */
@Repository
class JdbcInactivePhotos implements InactivePhotos {

    private final JdbcClient jdbc;

    JdbcInactivePhotos(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<NoticeDue> noticesDue(LocalDate lastAccessUpTo, Instant retryBefore, UUID after, int limit) {
        // O aviso do período é o do último acesso atual. O enviado sai da lista; o reservado sem envio confirmado volta
        // depois do retryBefore. Sem e-mail guardado, ou sem foto de evolução nem do prato (DEV-0310), ninguém é
        // avisado.
        return jdbc.sql("""
                        select a.client_id, a.last_access_on, e.email, c.name as client_name
                          from client_last_access a
                          join account_email e on e.account_id = a.client_id
                          left join client_profile c on c.account_id = a.client_id::text
                          left join inactive_photos_notice n
                            on n.client_id = a.client_id and n.last_access_on = a.last_access_on
                         where a.last_access_on <= :upTo
                           and a.client_id > :after
                           and (exists (select 1 from assessment_photo p where p.client_id = a.client_id)
                                or exists (select 1 from client_meal_photos m where m.client_id = a.client_id and m.has_photos))
                           and (n.client_id is null or (n.sent_at is null and n.claimed_at <= :retryBefore))
                         order by a.client_id
                         limit :limit
                        """)
                .param("upTo", Date.valueOf(lastAccessUpTo))
                .param("after", after)
                .param("retryBefore", Timestamp.from(retryBefore))
                .param("limit", limit)
                .query((row, index) -> new NoticeDue(
                        row.getObject("client_id", UUID.class),
                        row.getDate("last_access_on").toLocalDate(),
                        row.getString("email"),
                        row.getString("client_name")))
                .list();
    }

    @Override
    public boolean claimNotice(
            UUID clientId, LocalDate lastAccessOn, LocalDate eraseOn, Instant at, Instant retryBefore) {
        // A reserva nova grava a linha; a de um aviso sem envio confirmado há tempo bastante a renova, com o dia da
        // exclusão recalculado. Com duas instâncias, só uma das duas gravações acontece.
        return jdbc.sql("""
                                insert into inactive_photos_notice (client_id, last_access_on, erase_on, claimed_at)
                                values (:client, :lastAccess, :eraseOn, :at)
                                on conflict (client_id, last_access_on) do update
                                   set claimed_at = excluded.claimed_at, erase_on = excluded.erase_on
                                 where inactive_photos_notice.sent_at is null
                                   and inactive_photos_notice.claimed_at <= :retryBefore
                                """)
                        .param("client", clientId)
                        .param("lastAccess", Date.valueOf(lastAccessOn))
                        .param("eraseOn", Date.valueOf(eraseOn))
                        .param("at", Timestamp.from(at))
                        .param("retryBefore", Timestamp.from(retryBefore))
                        .update()
                == 1;
    }

    @Override
    public void noticeSent(UUID clientId, LocalDate lastAccessOn, Instant at) {
        jdbc.sql("""
                        update inactive_photos_notice set sent_at = :at
                         where client_id = :client and last_access_on = :lastAccess and sent_at is null
                        """)
                .param("at", Timestamp.from(at))
                .param("client", clientId)
                .param("lastAccess", Date.valueOf(lastAccessOn))
                .update();
    }

    @Override
    public List<ErasureDue> erasuresDue(LocalDate today, UUID after, int limit) {
        // Só o aviso do período atual vale: entrar no app troca o último acesso, e o aviso antigo não casa mais.
        return jdbc.sql("""
                        select n.client_id, n.last_access_on
                          from inactive_photos_notice n
                          join client_last_access a
                            on a.client_id = n.client_id and a.last_access_on = n.last_access_on
                         where n.sent_at is not null
                           and n.erase_on <= :today
                           and n.client_id > :after
                           and (exists (select 1 from assessment_photo p where p.client_id = n.client_id)
                                or exists (select 1 from client_meal_photos m where m.client_id = n.client_id and m.has_photos))
                         order by n.client_id
                         limit :limit
                        """)
                .param("today", Date.valueOf(today))
                .param("after", after)
                .param("limit", limit)
                .query((row, index) -> new ErasureDue(
                        row.getObject("client_id", UUID.class),
                        row.getDate("last_access_on").toLocalDate()))
                .list();
    }

    @Override
    public Optional<LocalDate> lockLastAccess(UUID clientId) {
        return jdbc.sql("select last_access_on from client_last_access where client_id = :client for update")
                .param("client", clientId)
                .query((row, index) -> row.getDate("last_access_on").toLocalDate())
                .optional();
    }

    @Override
    public List<String> erasePhotos(UUID clientId, Instant at) {
        // Primeiro a marca nas avaliações que têm foto; depois os registros das fotos, com as chaves dos objetos.
        jdbc.sql("""
                        update body_assessment set photos_erased_for_inactivity_at = :at
                         where id in (select assessment_id from assessment_photo where client_id = :client)
                        """).param("at", Timestamp.from(at)).param("client", clientId).update();
        return jdbc.sql("delete from assessment_photo where client_id = :client returning object_key")
                .param("client", clientId)
                .query(String.class)
                .list();
    }

    @Override
    public void recordMealPhotos(UUID clientId, boolean hasPhotos, Instant occurredAt) {
        // Como o Plus pago (DEV-0305): o evento de até o instante da exclusão da conta não recria o dado (ADR-012,
        // aprendizado lista-de-bloqueio-por-id-compara-o-instante); o posterior vale, porque o id pode voltar.
        jdbc.sql("""
                        insert into client_meal_photos (client_id, has_photos, occurred_at)
                        select :client, :hasPhotos, :occurredAt
                         where not exists (
                               select 1 from deleted_account
                                where client_id = :client and deleted_at >= :occurredAt)
                        on conflict (client_id) do update
                           set has_photos = excluded.has_photos, occurred_at = excluded.occurred_at
                         where client_meal_photos.occurred_at <= excluded.occurred_at
                        """)
                .param("client", clientId)
                .param("hasPhotos", hasPhotos)
                .param("occurredAt", Timestamp.from(occurredAt))
                .update();
    }

    @Override
    public Optional<Boolean> mealPhotosOf(UUID clientId) {
        return jdbc.sql("select has_photos from client_meal_photos where client_id = :client")
                .param("client", clientId)
                .query(Boolean.class)
                .optional();
    }

    @Override
    public List<Notice> noticesOf(UUID clientId) {
        return jdbc.sql("""
                        select last_access_on, erase_on, sent_at from inactive_photos_notice
                         where client_id = :client order by last_access_on
                        """)
                .param("client", clientId)
                .query((row, index) -> {
                    Timestamp sentAt = row.getTimestamp("sent_at");
                    return new Notice(
                            row.getDate("last_access_on").toLocalDate(),
                            row.getDate("erase_on").toLocalDate(),
                            sentAt == null ? null : sentAt.toInstant());
                })
                .list();
    }
}

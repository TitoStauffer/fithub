package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.link.FollowUpNotices;
import com.fithub.client.domain.professional.ProfessionalType;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Avisos do fim do acompanhamento (migration V22__email_e_aviso_do_acompanhamento). */
@Repository
class JdbcFollowUpNotices implements FollowUpNotices {

    private final JdbcClient jdbc;

    JdbcFollowUpNotices(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Due> due(LocalDate from, LocalDate to, Instant retryBefore, int limit) {
        // Uma linha por vínculo e destinatário; o e-mail é o do cliente ou o do profissional, conforme o destinatário.
        // O aviso reservado sai da lista; o que falhou volta depois do retryBefore, atrás dos nunca tentados. Sem isso,
        // um lote cheio de reservados ou de falhas permanentes voltaria a cada rodada, e os novos nunca entrariam.
        return jdbc.sql("""
                        select l.id, l.follow_up_until, r.recipient, e.email, p.name as professional_name,
                               p.professional_type, c.name as client_name
                          from client_link l
                          cross join (values ('CLIENT'), ('PROFESSIONAL')) as r (recipient)
                          join professional p on p.id = l.professional_id
                          join account_email e
                            on e.account_id = case r.recipient when 'CLIENT' then l.client_id else l.professional_id end
                          left join client_profile c on c.account_id = l.client_id::text
                          left join follow_up_notice n
                            on n.link_id = l.id and n.follow_up_until = l.follow_up_until and n.recipient = r.recipient
                         where l.status = 'ACTIVE'
                           and l.follow_up_until between :from and :to
                           and (n.link_id is null or n.failed_at <= :retryBefore)
                         order by n.failed_at nulls first, l.follow_up_until, l.id, r.recipient
                         limit :limit
                        """)
                .param("from", Date.valueOf(from))
                .param("to", Date.valueOf(to))
                .param("retryBefore", Timestamp.from(retryBefore))
                .param("limit", limit)
                .query((row, index) -> new Due(
                        row.getObject("id", UUID.class),
                        row.getDate("follow_up_until").toLocalDate(),
                        Recipient.valueOf(row.getString("recipient")),
                        row.getString("email"),
                        row.getString("professional_name"),
                        ProfessionalType.valueOf(row.getString("professional_type")),
                        row.getString("client_name")))
                .list();
    }

    @Override
    public boolean claim(UUID linkId, LocalDate followUpUntil, Recipient recipient, Instant at, Instant retryBefore) {
        // A reserva nova grava a linha; a de um aviso que falhou há tempo bastante limpa a falha. Com duas instâncias,
        // só
        // uma das duas gravações acontece.
        return jdbc.sql("""
                                insert into follow_up_notice (link_id, follow_up_until, recipient, claimed_at)
                                values (:link, :until, :recipient, :at)
                                on conflict (link_id, follow_up_until, recipient) do update
                                   set claimed_at = excluded.claimed_at, failed_at = null
                                 where follow_up_notice.failed_at <= :retryBefore
                                """)
                        .param("link", linkId)
                        .param("until", Date.valueOf(followUpUntil))
                        .param("recipient", recipient.name())
                        .param("at", Timestamp.from(at))
                        .param("retryBefore", Timestamp.from(retryBefore))
                        .update()
                == 1;
    }

    @Override
    public void fail(UUID linkId, LocalDate followUpUntil, Recipient recipient, Instant at) {
        jdbc.sql("""
                        update follow_up_notice set failed_at = :at
                         where link_id = :link and follow_up_until = :until and recipient = :recipient
                        """)
                .param("at", Timestamp.from(at))
                .param("link", linkId)
                .param("until", Date.valueOf(followUpUntil))
                .param("recipient", recipient.name())
                .update();
    }
}

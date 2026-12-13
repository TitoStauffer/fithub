package com.fithub.health.infrastructure.persistence;

import com.fithub.commons.ids.UuidV7;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.consent.HealthConsents;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Aceites dos dados de saúde e o histórico das mudanças no Postgres do health-service (migration V5). O histórico só
 * recebe linhas novas: nada aqui o altera, e ele sai só com a exclusão da conta.
 */
@Repository
class JdbcHealthConsents implements HealthConsents {

    /**
     * Os vínculos do cliente com o aceite de cada um. Sem linha de aceite, o vínculo está desligado: é assim que todo
     * vínculo novo começa (FR-68).
     */
    static final String LINKS_WITH_CONSENT = """
            select l.link_id, l.professional_id, l.professional_type, coalesce(c.granted, false) as granted,
                   c.terms_version, c.changed_at
              from client_link l
              left join health_consent c on c.link_id = l.link_id
             where l.client_id = :clientId
            """;

    /**
     * Vínculo ativo dentro da data do acompanhamento: até o dia da data, inclusive, no calendário de São Paulo. Sem data
     * (vínculo de antes da DEV-0240), vale. O vencimento não gera evento (FR-64): a leitura confere a data.
     */
    static final String ACTIVE_LINK = """
               and l.status = 'ACTIVE'
               and (l.follow_up_until is null or l.follow_up_until >= (now() at time zone 'America/Sao_Paulo')::date)
            """;

    private final JdbcClient jdbc;

    JdbcHealthConsents(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<LinkConsent> activeLinksOf(UUID clientId) {
        return jdbc.sql(LINKS_WITH_CONSENT + ACTIVE_LINK + " order by l.activated_at nulls last, l.link_id")
                .param("clientId", clientId)
                .query(JdbcHealthConsents::linkConsent)
                .list();
    }

    @Override
    public Optional<LinkConsent> lockActiveLink(UUID clientId, UUID professionalId) {
        // Trava o vínculo primeiro e lê o aceite num segundo comando: depois de esperar a trava, a leitura vê o aceite
        // que a outra mudança acabou de gravar, e não o de antes da espera.
        Optional<UUID> linkId = jdbc.sql("select l.link_id from client_link l where l.client_id = :clientId"
                        + ACTIVE_LINK
                        + " and l.professional_id = :professionalId order by l.link_id limit 1 for update")
                .param("clientId", clientId)
                .param("professionalId", professionalId)
                .query(UUID.class)
                .optional();
        return linkId.flatMap(id -> jdbc.sql(LINKS_WITH_CONSENT + " and l.link_id = :linkId")
                .param("clientId", clientId)
                .param("linkId", id)
                .query(JdbcHealthConsents::linkConsent)
                .optional());
    }

    @Override
    public Optional<LinkConsent> activeLink(UUID clientId, UUID professionalId) {
        // Entre os vínculos ativos, cada par (cliente, profissional) tem um só; o limit 1 é só defesa.
        return jdbc.sql(LINKS_WITH_CONSENT + ACTIVE_LINK + " and l.professional_id = :reader limit 1")
                .param("clientId", clientId)
                .param("reader", professionalId)
                .query(JdbcHealthConsents::linkConsent)
                .optional();
    }

    @Override
    public void record(Change change) {
        jdbc.sql("""
                        insert into health_consent (link_id, client_id, professional_id, granted, terms_version,
                            changed_at)
                        values (:linkId, :clientId, :professionalId, :granted, :version, :at)
                        on conflict (link_id) do update set granted = excluded.granted,
                            terms_version = excluded.terms_version, changed_at = excluded.changed_at
                        """)
                .param("linkId", change.linkId())
                .param("clientId", change.clientId())
                .param("professionalId", change.professionalId())
                .param("granted", change.granted())
                .param("version", change.termsVersion())
                .param("at", Timestamp.from(change.occurredAt()))
                .update();
        appendHistory(change);
    }

    @Override
    public void revokeForEndedLink(UUID linkId, Instant occurredAt) {
        List<Change> revoked = jdbc.sql("""
                        update health_consent set granted = false, changed_at = :at
                         where link_id = :linkId and granted
                        returning client_id, professional_id, terms_version
                        """)
                .param("linkId", linkId)
                .param("at", Timestamp.from(occurredAt))
                .query((row, index) -> new Change(
                        linkId,
                        row.getObject("client_id", UUID.class),
                        row.getObject("professional_id", UUID.class),
                        false,
                        row.getString("terms_version"),
                        Origin.LINK_ENDED,
                        occurredAt))
                .list();
        revoked.forEach(this::appendHistory);
    }

    @Override
    public List<LinkConsent> allOf(UUID clientId) {
        return jdbc.sql("""
                        select c.link_id, c.professional_id, l.professional_type, c.granted, c.terms_version,
                               c.changed_at
                          from health_consent c
                          left join client_link l on l.link_id = c.link_id
                         where c.client_id = :clientId
                         order by c.changed_at, c.link_id
                        """)
                .param("clientId", clientId)
                .query(JdbcHealthConsents::linkConsent)
                .list();
    }

    @Override
    public List<Change> historyOf(UUID clientId) {
        return jdbc.sql("""
                        select link_id, client_id, professional_id, granted, terms_version, origin, occurred_at
                          from health_consent_history
                         where client_id = :clientId
                         order by occurred_at, id
                        """)
                .param("clientId", clientId)
                .query((row, index) -> new Change(
                        row.getObject("link_id", UUID.class),
                        row.getObject("client_id", UUID.class),
                        row.getObject("professional_id", UUID.class),
                        row.getBoolean("granted"),
                        row.getString("terms_version"),
                        Origin.valueOf(row.getString("origin")),
                        row.getTimestamp("occurred_at").toInstant()))
                .list();
    }

    private void appendHistory(Change change) {
        jdbc.sql("""
                        insert into health_consent_history (id, link_id, client_id, professional_id, granted,
                            terms_version, origin, occurred_at)
                        values (:id, :linkId, :clientId, :professionalId, :granted, :version, :origin, :at)
                        """)
                .param("id", UuidV7.next())
                .param("linkId", change.linkId())
                .param("clientId", change.clientId())
                .param("professionalId", change.professionalId())
                .param("granted", change.granted())
                .param("version", change.termsVersion())
                .param("origin", change.origin().name())
                .param("at", Timestamp.from(change.occurredAt()))
                .update();
    }

    private static LinkConsent linkConsent(ResultSet row, int index) throws SQLException {
        String type = row.getString("professional_type");
        Timestamp changedAt = row.getTimestamp("changed_at");
        return new LinkConsent(
                row.getObject("link_id", UUID.class),
                row.getObject("professional_id", UUID.class),
                type == null ? null : ProfessionalType.valueOf(type),
                row.getBoolean("granted"),
                row.getString("terms_version"),
                changedAt == null ? null : changedAt.toInstant());
    }
}

package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PlusCourtesy;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.commons.ids.UuidV7;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Vínculos e consentimentos no Postgres do client-service (migrations V5 e V21). */
@Repository
class JdbcLinkRepository implements LinkRepository {

    /** O último termo aceito no vínculo: um reaceite (DEV-0160) grava uma linha nova, e vale a mais recente. */
    private static final String LATEST_CONSENT =
            "select c.terms_version from consent c where c.link_id = l.id order by c.granted_at desc, c.id desc limit 1";

    private static final String COLUMNS =
            "id, client_id, professional_id, professional_type, status, invitation_id, started_at, ended_at, ended_by,"
                    + " follow_up_until, shares_training_history";

    private final JdbcClient jdbc;
    private final Clock clock;

    JdbcLinkRepository(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public Optional<Link> findById(UUID id) {
        return jdbc.sql("select " + COLUMNS + " from client_link where id = :id")
                .param("id", id)
                .query(JdbcLinkRepository::map)
                .optional();
    }

    /** O que o direito precisa de cada vínculo do cliente. */
    private record CoveredLink(boolean active, LocalDate followUpUntil, Instant endedAt) {}

    @Override
    public ClientEntitlement entitlementOf(UUID clientId, LocalDate today) {
        // Todos os vínculos do cliente, ativos e encerrados: o encerrado ainda dá os 30 dias de Plus (DEV-0236).
        List<CoveredLink> coverage = jdbc.sql("""
                        select status, follow_up_until, ended_at from client_link where client_id = :clientId
                        """)
                .param("clientId", clientId)
                .query((row, index) -> {
                    Timestamp endedAt = row.getTimestamp("ended_at");
                    return new CoveredLink(
                            Link.Status.valueOf(row.getString("status")) == Link.Status.ACTIVE,
                            row.getObject("follow_up_until", LocalDate.class),
                            endedAt == null ? null : endedAt.toInstant());
                })
                .list();
        LocalDate until = coverage.stream()
                .filter(CoveredLink::active)
                .map(CoveredLink::followUpUntil)
                .max(LocalDate::compareTo)
                .orElse(null);
        Instant plusUntil = coverage.stream()
                .map(link -> ClientEntitlement.plusAfter(
                        ClientEntitlement.coverageEnd(link.followUpUntil(), link.active() ? null : link.endedAt())))
                .max(Instant::compareTo)
                .orElse(null);
        // O Plus pago (DEV-0305), do PlusDoClienteAlterado.
        Instant paidUntil = jdbc.sql("select paid_until from client_paid_plus where client_id = :clientId")
                .param("clientId", clientId)
                .query((row, index) -> row.getTimestamp("paid_until").toInstant())
                .optional()
                .orElse(null);
        // O Plus de cortesia do admin (DEV-0333): até o fim do último dia ou até o encerramento.
        Instant courtesyUntil = jdbc.sql(
                        "select until_on, reason, granted_at, ended_at, end_reason from client_plus_courtesy"
                                + " where client_id = :clientId")
                .param("clientId", clientId)
                .query((row, index) -> JdbcPlusCourtesies.courtesy(clientId, row))
                .optional()
                .map(PlusCourtesy::endsAt)
                .orElse(null);
        return new ClientEntitlement(
                clientId, until != null && !until.isBefore(today), until, plusUntil, paidUntil, courtesyUntil);
    }

    @Override
    public void lockEntitlement(UUID clientId) {
        // Lock consultivo do Postgres pela chave do cliente; solta sozinho no commit ou no rollback.
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))")
                .param("key", "entitlement:" + clientId)
                .query((row, index) -> 1)
                .single();
    }

    @Override
    public List<UUID> clientsWithLinks() {
        // Quem tem vínculo, quem tem o Plus pago (DEV-0305) e quem tem a cortesia (DEV-0333): todos têm direito a
        // publicar.
        return jdbc.sql("""
                        select client_id from client_link
                        union
                        select client_id from client_paid_plus
                        union
                        select client_id from client_plus_courtesy
                        order by client_id
                        """).query(UUID.class).list();
    }

    @Override
    public boolean claimEntitlementPublication(int version, Instant now) {
        // Insere na primeira vez; depois, só sobe a versão. A linha travada faz a segunda instância esperar.
        return jdbc.sql("""
                        insert into client_entitlement_publication (id, version, published_at)
                        values (1, :version, :now)
                        on conflict (id) do update
                           set version = excluded.version, published_at = excluded.published_at
                         where client_entitlement_publication.version < excluded.version
                        returning id
                        """)
                .param("version", version)
                .param("now", Timestamp.from(now))
                .query(Integer.class)
                .optional()
                .isPresent();
    }

    @Override
    public boolean hasActiveLink(UUID professionalId, UUID clientId, LocalDate today) {
        return jdbc.sql("""
                        select exists (select 1 from client_link
                                        where professional_id = :professionalId and client_id = :clientId
                                          and status = 'ACTIVE' and follow_up_until >= :today)
                        """)
                .param("professionalId", professionalId)
                .param("clientId", clientId)
                .param("today", today)
                .query(Boolean.class)
                .single();
    }

    @Override
    public List<WithProfessional> listByClient(UUID clientId) {
        return jdbc.sql("select " + prefixed("l") + ", p.name as professional_name, (" + LATEST_CONSENT
                        + ") as consent_version, coalesce(r.situation = 'VERIFIED', false) as registration_verified"
                        + " from client_link l join professional p on p.id = l.professional_id"
                        + " left join professional_registration_review r on r.professional_id = l.professional_id"
                        + " where l.client_id = :clientId order by l.started_at desc, l.id desc")
                .param("clientId", clientId)
                .query((row, index) -> new WithProfessional(
                        map(row, index),
                        row.getString("professional_name"),
                        row.getString("consent_version"),
                        row.getBoolean("registration_verified")))
                .list();
    }

    @Override
    public List<WithOtherParty> listByAccount(UUID accountId) {
        // A outra parte é o profissional quando a conta é o cliente; senão, o cliente, pelo nome do perfil.
        return jdbc.sql("select " + prefixed("l")
                        + ", case when l.client_id = :account then p.name else c.name end as other_party_name"
                        + " from client_link l join professional p on p.id = l.professional_id"
                        + " left join client_profile c on c.account_id = l.client_id::text"
                        + " where l.client_id = :account or l.professional_id = :account"
                        + " order by l.started_at desc, l.id desc")
                .param("account", accountId)
                .query((row, index) -> new WithOtherParty(map(row, index), row.getString("other_party_name")))
                .list();
    }

    @Override
    public List<ActiveClient> listActiveByProfessional(UUID professionalId, LocalDate today) {
        // O nome vem do perfil do cliente (o aceite exige o perfil); nada de saúde nesta lista. Os vencidos entram só
        // enquanto o profissional ainda pode renovar (DEV-0224).
        return jdbc.sql("""
                        select l.id, l.client_id, c.name, l.started_at, l.follow_up_until
                          from client_link l join client_profile c on c.account_id = l.client_id::text
                         where l.professional_id = :professionalId and l.status = 'ACTIVE'
                           and l.follow_up_until >= :lastRenewable
                         order by l.started_at desc, l.id desc
                        """)
                .param("professionalId", professionalId)
                .param("lastRenewable", today.minusDays(FollowUp.GRACE_DAYS))
                .query((row, index) -> {
                    LocalDate followUpUntil = row.getObject("follow_up_until", LocalDate.class);
                    return new ActiveClient(
                            row.getObject("id", UUID.class),
                            row.getObject("client_id", UUID.class),
                            row.getString("name"),
                            row.getTimestamp("started_at").toInstant(),
                            followUpUntil,
                            today.isAfter(followUpUntil));
                })
                .list();
    }

    @Override
    public boolean renew(Link renewed, LocalDate today) {
        return jdbc.sql("""
                                update client_link set follow_up_until = :until
                                 where id = :id and status = 'ACTIVE' and follow_up_until >= :lastRenewable
                                """)
                        .param("until", renewed.followUpUntil())
                        .param("id", renewed.id())
                        .param("lastRenewable", today.minusDays(FollowUp.GRACE_DAYS))
                        .update()
                == 1;
    }

    @Override
    public boolean end(Link ended) {
        return jdbc.sql("""
                                update client_link set status = 'ENDED', ended_at = :endedAt, ended_by = :endedBy
                                 where id = :id and status = 'ACTIVE'
                                """)
                        .param("endedAt", Timestamp.from(ended.endedAt()))
                        .param("endedBy", ended.endedBy().name())
                        .param("id", ended.id())
                        .update()
                == 1;
    }

    @Override
    public List<Link> findEndingAutomatically(LocalDate today, int limit) {
        return jdbc.sql("select " + COLUMNS
                        + " from client_link where status = 'ACTIVE' and follow_up_until < :lastRenewable"
                        + " order by follow_up_until, id limit :limit")
                .param("lastRenewable", today.minusDays(FollowUp.GRACE_DAYS))
                .param("limit", limit)
                .query(JdbcLinkRepository::map)
                .list();
    }

    @Override
    public boolean endAutomatically(Link ended, LocalDate today) {
        return jdbc.sql("""
                                update client_link set status = 'ENDED', ended_at = :endedAt, ended_by = 'SYSTEM'
                                 where id = :id and status = 'ACTIVE' and follow_up_until < :lastRenewable
                                """)
                        .param("endedAt", Timestamp.from(ended.endedAt()))
                        .param("id", ended.id())
                        .param("lastRenewable", today.minusDays(FollowUp.GRACE_DAYS))
                        .update()
                == 1;
    }

    private static String prefixed(String alias) {
        return java.util.Arrays.stream(COLUMNS.split(", "))
                .map(column -> alias + "." + column)
                .collect(java.util.stream.Collectors.joining(", "));
    }

    @Override
    public Optional<Link> findActive(UUID clientId, ProfessionalType type) {
        return jdbc.sql("select " + COLUMNS
                        + " from client_link where client_id = :clientId and professional_type = :type"
                        + " and status = 'ACTIVE'")
                .param("clientId", clientId)
                .param("type", type.name())
                .query(JdbcLinkRepository::map)
                .optional();
    }

    @Override
    public void saveWithConsent(Link link, Set<SharedData> scope, String termsVersion, Instant grantedAt) {
        try {
            jdbc.sql("""
                            insert into client_link (id, client_id, professional_id, professional_type, status,
                                invitation_id, started_at, follow_up_until, shares_training_history)
                            values (:id, :clientId, :professionalId, :type, :status, :invitationId, :startedAt,
                                :followUpUntil, :sharesTrainingHistory)
                            """)
                    .param("id", link.id())
                    .param("clientId", link.clientId())
                    .param("professionalId", link.professionalId())
                    .param("type", link.type().name())
                    .param("status", link.status().name())
                    .param("invitationId", link.invitationId())
                    .param("startedAt", Timestamp.from(link.startedAt()))
                    .param("followUpUntil", link.followUpUntil())
                    .param("sharesTrainingHistory", link.sharesTrainingHistory())
                    .update();
        } catch (DuplicateKeyException duplicate) {
            // O índice parcial ux_client_link_active_type recusou: outro aceite do mesmo tipo ganhou a corrida.
            throw new ActiveLinkConflict(duplicate);
        }
        addConsent(link, scope, termsVersion, grantedAt);
    }

    @Override
    public void addConsent(Link link, Set<SharedData> scope, String termsVersion, Instant grantedAt) {
        jdbc.sql("""
                        insert into consent (id, link_id, client_id, scope, terms_version, granted_at)
                        values (:id, :linkId, :clientId, :scope, :termsVersion, :grantedAt)
                        on conflict (link_id, terms_version) do nothing
                        """)
                .param("id", UuidV7.next(clock))
                .param("linkId", link.id())
                .param("clientId", link.clientId())
                .param("scope", scope.stream().map(Enum::name).toArray(String[]::new))
                .param("termsVersion", termsVersion)
                .param("grantedAt", Timestamp.from(grantedAt))
                .update();
    }

    private static Link map(ResultSet row, int index) throws SQLException {
        Timestamp endedAt = row.getTimestamp("ended_at");
        String endedBy = row.getString("ended_by");
        return new Link(
                row.getObject("id", UUID.class),
                row.getObject("client_id", UUID.class),
                row.getObject("professional_id", UUID.class),
                ProfessionalType.valueOf(row.getString("professional_type")),
                Link.Status.valueOf(row.getString("status")),
                row.getObject("invitation_id", UUID.class),
                row.getTimestamp("started_at").toInstant(),
                endedAt == null ? null : endedAt.toInstant(),
                endedBy == null ? null : Link.Party.valueOf(endedBy),
                row.getObject("follow_up_until", LocalDate.class),
                row.getBoolean("shares_training_history"));
    }
}

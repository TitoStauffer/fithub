package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.admin.AdminAccounts;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.professional.ProfessionalType;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Busca, detalhe (DEV-0330) e lista (DEV-0354) das contas para o admin, no perfil de cliente (V2), na projeção dos
 * profissionais (V4), no e-mail das contas (V22), no último acesso (V26 e V29), nos vínculos (V5), no Plus pago (V25),
 * no plano pago do profissional (V31) e no Plus de cortesia (V32). O id da conta é texto no perfil e UUID nas outras tabelas.
 */
@Repository
class JdbcAdminAccounts implements AdminAccounts {

    /**
     * A conta que um dos dois lados achou, com o nome, o e-mail e os papéis. A ordem do nome segue a collation do banco
     * (a padrão da imagem do Postgres, en_US.utf8, já põe "ana" antes de "Bruno").
     */
    private static final String SUMMARY = """
            select a.id, coalesce(c.name, p.name) as name, e.email, c.account_id is not null as client,
                   p.professional_type
              from (%s) a
              left join client_profile c on c.account_id = a.id
              left join professional p on p.id::text = a.id
              left join account_email e on e.account_id::text = a.id
             order by coalesce(c.name, p.name), a.id
             limit :limit
            """;

    /**
     * As contas da lista, uma linha por conta, com o plano de cada lado. O Plus do cliente é o mesmo do
     * {@link ClientEntitlement#planAt}: um vínculo cuja cobertura (o fim do último dia de acompanhamento ou o
     * encerramento, o que vier antes) termina depois de agora - 30 dias, o Plus pago valendo ou a cortesia valendo (o
     * último dia dela ainda não passou em São Paulo e ela não foi encerrada até agora). O vínculo ativo dentro
     * do acompanhamento já cai aí, porque a cobertura dele termina no futuro. Um vínculo ativo nunca tem
     * {@code ended_at} (ck_client_link_ended). As junções são por texto, como o id do perfil: hash, uma passada por
     * tabela.
     */
    private static final String LISTED = """
            with covered as (
                select distinct client_id::text as id
                  from client_link
                 where follow_up_until >= :coveredSince
                   and (ended_at is null or ended_at > :endedAfter)
            ),
            courtesy as (
                select client_id::text as id
                  from client_plus_courtesy
                 where until_on >= (cast(:now as timestamptz) at time zone 'America/Sao_Paulo')::date
                   and (ended_at is null or ended_at > :now)
            ),
            account as (
                select a.id, coalesce(profile.name, pro.name) as name, mail.email, pro.professional_type,
                       profile.created_at as client_since,
                       least(profile.created_at, pro.registered_at) as created_at,
                       greatest(cla.last_access_on, pla.last_access_on) as last_access_on,
                       least(cpp.paid_until, ppp.paid_until) as paid_until,
                       case
                           when profile.account_id is null then null
                           when cl.id is not null or cpp.paid_until > :now or cpc.id is not null then 'PLUS'
                           else 'FREE'
                       end as client_plan,
                       case
                           when pro.id is null then null
                           when ppp.paid_until > :now then 'PAID'
                           else 'FREE'
                       end as professional_plan
                  from (select account_id as id from client_profile union select id::text from professional) a
                  left join client_profile profile on profile.account_id = a.id
                  left join professional pro on pro.id::text = a.id
                  left join account_email mail on mail.account_id::text = a.id
                  left join client_last_access cla on cla.client_id::text = a.id
                  left join professional_last_access pla on pla.professional_id::text = a.id
                  left join client_paid_plus cpp on cpp.client_id::text = a.id
                  left join professional_paid_plan ppp on ppp.professional_id::text = a.id
                  left join covered cl on cl.id = a.id
                  left join courtesy cpc on cpc.id = a.id
            )
            select id, name, email, created_at, last_access_on, client_plan, professional_type, professional_plan
              from account
             where %s
             order by %s, id
             limit :limit offset :offset
            """;

    private final JdbcClient jdbc;

    JdbcAdminAccounts(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public List<Summary> findByEmail(String email, int limit) {
        return jdbc.sql(SUMMARY.formatted(
                        "select account_id::text as id from account_email where lower(email) = lower(:email)"))
                .param("email", email)
                .param("limit", limit)
                .query(JdbcAdminAccounts::summary)
                .list();
    }

    @Override
    public List<Summary> findByName(String fragment, int limit) {
        // O trecho é texto do admin: % e _ (e a própria barra) valem como letras, não como curinga.
        String pattern =
                "%" + fragment.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        // union, e não union all: a conta que é cliente e profissional com o mesmo trecho no nome aparece uma vez.
        return jdbc.sql(SUMMARY.formatted("""
                        select account_id as id from client_profile where name ilike :pattern escape '\\'
                        union
                        select id::text from professional where name ilike :pattern escape '\\'
                        """))
                .param("pattern", pattern)
                .param("limit", limit)
                .query(JdbcAdminAccounts::summary)
                .list();
    }

    @Override
    public Optional<Account> find(UUID id) {
        Account account = jdbc.sql("""
                        select c.name as client_name, c.created_at as client_since,
                               (select last_access_on from client_last_access where client_id = :id)
                                   as client_last_access,
                               p.name as professional_name, p.professional_type, p.registered_at,
                               (select last_access_on from professional_last_access where professional_id = :id)
                                   as professional_last_access,
                               (select email from account_email where account_id = :id) as email
                          from (select 1) as one
                          left join client_profile c on c.account_id = :account
                          left join professional p on p.id = :id
                        """)
                .param("id", id)
                .param("account", id.toString())
                .query((row, index) -> {
                    String clientName = row.getString("client_name");
                    String type = row.getString("professional_type");
                    return new Account(
                            id,
                            clientName != null ? clientName : row.getString("professional_name"),
                            row.getString("email"),
                            instant(row, "client_since"),
                            row.getObject("client_last_access", LocalDate.class),
                            type == null ? null : ProfessionalType.valueOf(type),
                            instant(row, "registered_at"),
                            row.getObject("professional_last_access", LocalDate.class));
                })
                .single();
        boolean known = account.clientSince() != null || account.professionalType() != null || account.email() != null;
        return known ? Optional.of(account) : Optional.empty();
    }

    @Override
    public List<Listed> list(ListFilter filter, Moment moment, int limit, long offset) {
        List<String> conditions = new ArrayList<>(List.of("true"));
        if (filter.type() == AccountType.CLIENT) {
            conditions.add("client_since is not null");
        } else if (filter.type() == AccountType.PROFESSIONAL) {
            conditions.add("professional_type is not null");
        }
        if (filter.plan() != null) {
            conditions.add(planCondition(filter));
        }
        if (filter.active() != null) {
            // Sem acesso registrado é inativo.
            conditions.add("coalesce(last_access_on >= :activeSince, false) = :active");
        }
        String order = switch (filter.sort()) {
            case CREATED_AT -> "created_at desc";
            case LAST_ACCESS -> "last_access_on desc nulls last";
            // Crescente já põe o nulo (quem nunca pagou) no fim.
            case PAID_UNTIL -> "paid_until asc";
        };
        return jdbc.sql(LISTED.formatted(String.join(" and ", conditions), order))
                .param("coveredSince", moment.coveredSince())
                .param("endedAfter", Timestamp.from(moment.endedAfter()))
                .param("now", Timestamp.from(moment.now()))
                .param("activeSince", moment.activeSince())
                .param("active", filter.active())
                .param("limit", limit)
                .param("offset", offset)
                .query((row, index) -> {
                    String clientPlan = row.getString("client_plan");
                    String type = row.getString("professional_type");
                    return new Listed(
                            UUID.fromString(row.getString("id")),
                            row.getString("name"),
                            row.getString("email"),
                            instant(row, "created_at"),
                            row.getObject("last_access_on", LocalDate.class),
                            clientPlan == null ? null : ClientEntitlement.Plan.valueOf(clientPlan),
                            type == null ? null : ProfessionalType.valueOf(type),
                            "PAID".equals(row.getString("professional_plan")));
                })
                .list();
    }

    /**
     * O plano de um lado: com o tipo, o daquele lado; sem o tipo, grátis é a conta sem o Plus e sem o plano pago (a
     * conta que é só profissional não tem o plano do cliente, e vice-versa).
     */
    private static String planCondition(ListFilter filter) {
        return switch (filter.plan()) {
            case PLUS -> "client_plan = 'PLUS'";
            case PAID -> "professional_plan = 'PAID'";
            case FREE -> {
                if (filter.type() == AccountType.CLIENT) yield "client_plan = 'FREE'";
                if (filter.type() == AccountType.PROFESSIONAL) yield "professional_plan = 'FREE'";
                yield "client_plan is distinct from 'PLUS' and professional_plan is distinct from 'PAID'";
            }
        };
    }

    private static Summary summary(ResultSet row, int index) throws SQLException {
        String type = row.getString("professional_type");
        return new Summary(
                UUID.fromString(row.getString("id")),
                row.getString("name"),
                row.getString("email"),
                row.getBoolean("client"),
                type == null ? null : ProfessionalType.valueOf(type));
    }

    private static Instant instant(ResultSet row, String column) throws SQLException {
        Timestamp value = row.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}

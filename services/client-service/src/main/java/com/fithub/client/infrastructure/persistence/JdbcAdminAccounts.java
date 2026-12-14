package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.admin.AdminAccounts;
import com.fithub.client.domain.professional.ProfessionalType;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Busca e detalhe das contas para o admin (DEV-0330), no perfil de cliente (V2), na projeção dos profissionais (V4), no
 * e-mail das contas (V22) e no último acesso (V26 e V29). O id da conta é texto no perfil e UUID nas outras tabelas.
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

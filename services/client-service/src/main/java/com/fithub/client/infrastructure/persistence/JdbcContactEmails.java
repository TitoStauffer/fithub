package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.account.ContactEmails;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** E-mail das contas (migration V22__email_e_aviso_do_acompanhamento). */
@Repository
class JdbcContactEmails implements ContactEmails {

    private final JdbcClient jdbc;

    JdbcContactEmails(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void remember(UUID accountId, String email, Instant at) {
        // Só grava quando o e-mail muda: o mesmo token chega a cada leitura do código pessoal.
        jdbc.sql("""
                        insert into account_email (account_id, email, updated_at) values (:id, :email, :at)
                        on conflict (account_id) do update
                           set email = excluded.email, updated_at = excluded.updated_at
                         where account_email.email is distinct from excluded.email
                        """)
                .param("id", accountId)
                .param("email", email)
                .param("at", Timestamp.from(at))
                .update();
    }

    @Override
    public Optional<String> find(UUID accountId) {
        return jdbc.sql("select email from account_email where account_id = :id")
                .param("id", accountId)
                .query(String.class)
                .optional();
    }
}

package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.link.PlusCourtesies;
import com.fithub.client.domain.link.PlusCourtesy;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** O Plus de cortesia no Postgres do client-service (V32, DEV-0333). */
@Repository
class JdbcPlusCourtesies implements PlusCourtesies {

    private final JdbcClient jdbc;

    JdbcPlusCourtesies(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public boolean lockClient(UUID clientId) {
        // A exclusão apaga o perfil; com a linha travada aqui, ela espera o commit da concessão e apaga a cortesia
        // gravada. Se a exclusão chegou antes, a trava espera o commit dela e não acha mais o perfil.
        return jdbc.sql("select account_id from client_profile where account_id = :account for share")
                .param("account", clientId.toString())
                .query(String.class)
                .optional()
                .isPresent();
    }

    @Override
    public Optional<PlusCourtesy> find(UUID clientId) {
        return jdbc.sql("""
                        select until_on, reason, granted_at, ended_at, end_reason
                          from client_plus_courtesy where client_id = :clientId
                        """)
                .param("clientId", clientId)
                .query((row, index) -> courtesy(clientId, row))
                .optional();
    }

    @Override
    public void grant(UUID clientId, LocalDate untilOn, String reason, Instant at) {
        jdbc.sql("""
                        insert into client_plus_courtesy (client_id, until_on, reason, granted_at)
                        values (:clientId, :untilOn, :reason, :at)
                        on conflict (client_id) do update
                           set until_on = excluded.until_on, reason = excluded.reason,
                               granted_at = excluded.granted_at, ended_at = null, end_reason = null
                        """)
                .param("clientId", clientId)
                .param("untilOn", untilOn)
                .param("reason", reason)
                .param("at", Timestamp.from(at))
                .update();
    }

    @Override
    public void end(UUID clientId, String reason, Instant at) {
        jdbc.sql("update client_plus_courtesy set ended_at = :at, end_reason = :reason where client_id = :clientId")
                .param("clientId", clientId)
                .param("reason", reason)
                .param("at", Timestamp.from(at))
                .update();
    }

    static PlusCourtesy courtesy(UUID clientId, ResultSet row) throws SQLException {
        Timestamp endedAt = row.getTimestamp("ended_at");
        return new PlusCourtesy(
                clientId,
                row.getObject("until_on", LocalDate.class),
                row.getString("reason"),
                row.getTimestamp("granted_at").toInstant(),
                endedAt == null ? null : endedAt.toInstant(),
                row.getString("end_reason"));
    }
}

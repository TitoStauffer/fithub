package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.commons.ids.UuidV7;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Auditoria das ações do admin no Postgres do account-service (V15). */
@Repository
class JdbcAdminAudit implements AdminAudit {

    private final JdbcClient jdbc;
    private final Clock clock;

    JdbcAdminAudit(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public void record(
            String adminId, Action action, UUID targetId, String previousValue, String newValue, Instant at) {
        jdbc.sql("""
                        insert into admin_action_log (id, admin_id, action, target_id, previous_value, new_value, acted_at)
                        values (:id, :adminId, :action, :targetId, :previousValue, :newValue, :at)
                        """)
                .param("id", UuidV7.next(clock))
                .param("adminId", adminId)
                .param("action", action.name())
                .param("targetId", targetId)
                .param("previousValue", previousValue)
                .param("newValue", newValue)
                .param("at", Timestamp.from(at))
                .update();
    }
}

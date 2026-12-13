package com.fithub.health.infrastructure.persistence;

import com.fithub.commons.ids.UuidV7;
import com.fithub.health.domain.access.ProfessionalAccessAudit;
import com.fithub.health.domain.day.SummaryPeriod;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Auditoria das leituras dos dados de saúde no Postgres do health-service (migration V8). */
@Repository
class JdbcProfessionalAccessAudit implements ProfessionalAccessAudit {

    private final JdbcClient jdbc;
    private final Clock clock;

    JdbcProfessionalAccessAudit(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Override
    public void record(UUID professionalId, UUID clientId, Resource resource, SummaryPeriod period, Instant at) {
        jdbc.sql("""
                        insert into professional_access_log (id, professional_id, client_id, resource, period,
                            accessed_at)
                        values (:id, :professionalId, :clientId, :resource, :period, :at)
                        """)
                .param("id", UuidV7.next(clock))
                .param("professionalId", professionalId)
                .param("clientId", clientId)
                .param("resource", resource.name())
                .param("period", period.name())
                .param("at", Timestamp.from(at))
                .update();
    }

    @Override
    public List<AccessRecord> logOf(UUID clientId) {
        return jdbc.sql("""
                        select professional_id, resource, period, accessed_at from professional_access_log
                         where client_id = :clientId order by accessed_at desc, id desc
                        """)
                .param("clientId", clientId)
                .query((row, index) -> new AccessRecord(
                        row.getObject("professional_id", UUID.class),
                        Resource.valueOf(row.getString("resource")),
                        SummaryPeriod.valueOf(row.getString("period")),
                        row.getTimestamp("accessed_at").toInstant()))
                .list();
    }

    @Override
    public int purgeBefore(Instant cutoff) {
        return jdbc.sql("delete from professional_access_log where accessed_at < :cutoff")
                .param("cutoff", Timestamp.from(cutoff))
                .update();
    }
}

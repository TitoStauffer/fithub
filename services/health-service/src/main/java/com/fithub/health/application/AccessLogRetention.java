package com.fithub.health.application;

import com.fithub.health.domain.access.ProfessionalAccessAudit;
import java.time.Clock;
import java.time.ZoneOffset;
import org.springframework.stereotype.Service;

/**
 * Prazo da auditoria das leituras dos dados de saúde pelo profissional (DEV-0319, ADR-012, item 6; ADR-019, item 9): 6
 * meses, como no client, no training e no nutrition. Depois disso, o registro sai.
 */
@Service
public class AccessLogRetention {

    /** Meses que o registro fica guardado. */
    static final int RETENTION_MONTHS = 6;

    private final ProfessionalAccessAudit audit;
    private final Clock clock;

    public AccessLogRetention(ProfessionalAccessAudit audit, Clock clock) {
        this.audit = audit;
        this.clock = clock;
    }

    /** Tira o que passou do prazo; devolve quantos registros saíram. */
    public int purge() {
        return audit.purgeBefore(clock.instant()
                .atZone(ZoneOffset.UTC)
                .minusMonths(RETENTION_MONTHS)
                .toInstant());
    }
}

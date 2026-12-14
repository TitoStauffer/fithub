package com.fithub.account.application;

import com.fithub.account.domain.admin.BusinessMetrics;
import java.time.Clock;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Os números do negócio do account-service para o painel de admin (DEV-0329, ADR-021): os de agora e os dos últimos 12
 * meses do calendário de São Paulo, o atual (ainda em curso) incluído. Só contagens e somas.
 */
@Service
public class ReadBusinessMetrics {

    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    static final int MONTHS = 12;

    private final BusinessMetrics metrics;
    private final Clock clock;

    public ReadBusinessMetrics(BusinessMetrics metrics, Clock clock) {
        this.metrics = metrics;
        this.clock = clock;
    }

    public record Result(BusinessMetrics.Snapshot snapshot, List<BusinessMetrics.Month> months) {}

    @Transactional(readOnly = true)
    public Result read() {
        Instant now = clock.instant();
        YearMonth current = YearMonth.from(now.atZone(ZONE));
        return new Result(metrics.snapshot(now), metrics.months(current.minusMonths(MONTHS - 1), current));
    }
}

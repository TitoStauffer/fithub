package com.fithub.client.application;

import com.fithub.client.domain.admin.BusinessMetrics;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Os números do negócio do client-service para o painel de admin (DEV-0329, ADR-021). Ativo é quem acessou nos últimos
 * 30 dias: hoje e os 29 dias anteriores, no calendário de São Paulo. A evolução cobre os últimos 12 meses, o atual
 * (ainda em curso) incluído.
 */
@Service
public class ReadBusinessMetrics {

    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    static final int ACTIVE_DAYS = 30;
    static final int MONTHS = 12;

    private final BusinessMetrics metrics;
    private final Clock clock;

    public ReadBusinessMetrics(BusinessMetrics metrics, Clock clock) {
        this.metrics = metrics;
        this.clock = clock;
    }

    /** Os números, com o primeiro dia da janela de ativos para a tela dizer de quando conta. */
    public record Result(
            LocalDate activeSince, BusinessMetrics.Snapshot snapshot, List<BusinessMetrics.Month> months) {}

    @Transactional(readOnly = true)
    public Result read() {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ZONE);
        LocalDate activeSince = today.minusDays(ACTIVE_DAYS - 1);
        YearMonth current = YearMonth.from(today);
        return new Result(
                activeSince,
                metrics.snapshot(activeSince, today),
                metrics.months(current.minusMonths(MONTHS - 1), current));
    }
}

package com.fithub.health.application;

import com.fithub.health.domain.day.HealthDayRules;
import com.fithub.health.domain.day.HealthDays;
import java.time.Clock;
import org.springframework.stereotype.Service;

/**
 * Guarda de 13 meses dos totais diários (DEV-0318, ADR-019, item 9, BR-18): cada total sai 13 meses depois do dia a
 * que se refere, em qualquer plano. O corte é hoje no calendário de São Paulo menos 13 meses; o dia do corte fica.
 */
@Service
public class PurgeOldHealthDays {

    private final HealthDays days;
    private final Clock clock;

    public PurgeOldHealthDays(HealthDays days, Clock clock) {
        this.days = days;
        this.clock = clock;
    }

    /** Devolve quantos totais saíram. */
    public int purge() {
        return days.purgeBefore(HealthDayRules.retentionCutoff(SyncHealthDays.today(clock)));
    }
}

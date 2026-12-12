package com.fithub.health.infrastructure.persistence;

import com.fithub.health.application.PurgeOldHealthDays;
import java.time.Duration;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Tarefa diária da guarda de 13 meses dos totais de saúde (DEV-0318, ADR-019, item 9). A primeira rodada é na subida,
 * e as seguintes a cada intervalo. O log traz só a quantidade, nunca cliente nem valor.
 */
@Component
class HealthDayPurgeScheduler implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(HealthDayPurgeScheduler.class);

    private final PurgeOldHealthDays purgeOldHealthDays;
    private final Duration interval;
    private ScheduledExecutorService scheduler;

    HealthDayPurgeScheduler(
            PurgeOldHealthDays purgeOldHealthDays,
            @Value("${fithub.health-days.purge-interval:PT24H}") Duration interval) {
        this.purgeOldHealthDays = purgeOldHealthDays;
        this.interval = interval;
    }

    void purge() {
        int removed = purgeOldHealthDays.purge();
        if (removed > 0) {
            log.info("Guarda de 13 meses: {} total(is) diário(s) apagado(s)", removed);
        }
    }

    @Override
    public synchronized void start() {
        if (scheduler != null) {
            return;
        }
        scheduler = Executors.newSingleThreadScheduledExecutor(
                Thread.ofVirtual().name("fithub-health-day-purge").factory());
        scheduler.scheduleWithFixedDelay(this::safely, 0, interval.toMillis(), TimeUnit.MILLISECONDS);
    }

    private void safely() {
        try {
            purge();
        } catch (RuntimeException failure) {
            // Banco fora do ar não derruba o serviço; tenta de novo no próximo ciclo.
            log.warn(
                    "Guarda de 13 meses falhou ({}); nova tentativa no próximo ciclo",
                    failure.getClass().getSimpleName());
        }
    }

    @Override
    public synchronized void stop() {
        if (scheduler == null) {
            return;
        }
        scheduler.shutdownNow();
        scheduler = null;
    }

    @Override
    public synchronized boolean isRunning() {
        return scheduler != null;
    }
}

package com.fithub.client.infrastructure.scheduling;

import com.fithub.client.application.EndExpiredLinks;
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
 * Rodada periódica do encerramento automático do vínculo vencido além do prazo (DEV-0241). A primeira rodada espera um
 * intervalo inteiro, para não disputar a subida do serviço. O log traz só a quantidade, nunca ids.
 */
@Component
class ExpiredLinkScheduler implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(ExpiredLinkScheduler.class);

    private final EndExpiredLinks endExpiredLinks;
    private final Duration interval;
    private ScheduledExecutorService scheduler;

    ExpiredLinkScheduler(
            EndExpiredLinks endExpiredLinks, @Value("${fithub.links.expiry-interval:PT1H}") Duration interval) {
        this.endExpiredLinks = endExpiredLinks;
        this.interval = interval;
    }

    void endExpired() {
        int ended = endExpiredLinks.run();
        if (ended > 0) {
            log.info("Encerramento automático: {} vínculo(s) vencido(s) há mais de 30 dias", ended);
        }
    }

    @Override
    public synchronized void start() {
        if (scheduler != null) {
            return;
        }
        scheduler = Executors.newSingleThreadScheduledExecutor(
                Thread.ofVirtual().name("fithub-link-expiry").factory());
        long period = interval.toMillis();
        scheduler.scheduleWithFixedDelay(this::safely, period, period, TimeUnit.MILLISECONDS);
    }

    private void safely() {
        try {
            endExpired();
        } catch (RuntimeException failure) {
            // Banco fora do ar não derruba o serviço; tenta de novo no próximo ciclo.
            log.warn(
                    "Encerramento automático dos vínculos falhou ({}); nova tentativa no próximo ciclo",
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

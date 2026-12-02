package com.fithub.client.infrastructure.scheduling;

import com.fithub.client.application.NotifyFollowUpEnding;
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
 * Rodada periódica do aviso do fim do acompanhamento (DEV-0244). A primeira rodada espera um intervalo inteiro, para não
 * disputar a subida do serviço. O log traz só a quantidade, nunca endereços nem ids.
 */
@Component
class FollowUpNoticeScheduler implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(FollowUpNoticeScheduler.class);

    private final NotifyFollowUpEnding notifyFollowUpEnding;
    private final Duration interval;
    private ScheduledExecutorService scheduler;

    FollowUpNoticeScheduler(
            NotifyFollowUpEnding notifyFollowUpEnding,
            @Value("${fithub.links.notice-interval:PT1H}") Duration interval) {
        this.notifyFollowUpEnding = notifyFollowUpEnding;
        this.interval = interval;
    }

    void notifyEnding() {
        int sent = notifyFollowUpEnding.run();
        if (sent > 0) {
            log.info("Aviso do acompanhamento: {} e-mail(s) enviado(s)", sent);
        }
    }

    @Override
    public synchronized void start() {
        if (scheduler != null) {
            return;
        }
        scheduler = Executors.newSingleThreadScheduledExecutor(
                Thread.ofVirtual().name("fithub-follow-up-notice").factory());
        long period = interval.toMillis();
        scheduler.scheduleWithFixedDelay(this::safely, period, period, TimeUnit.MILLISECONDS);
    }

    private void safely() {
        try {
            notifyEnding();
        } catch (RuntimeException failure) {
            // Banco fora do ar não derruba o serviço; tenta de novo no próximo ciclo.
            log.warn(
                    "Aviso do acompanhamento falhou ({}); nova tentativa no próximo ciclo",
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

package com.fithub.client.infrastructure.scheduling;

import com.fithub.client.application.EraseInactivePhotos;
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
 * Rodada periódica do aviso e da exclusão das fotos por inatividade no plano grátis (DEV-0298). As regras andam por
 * dia, então rodar mais de uma vez por dia não repete nada; o intervalo padrão de 6 horas garante a rodada diária mesmo
 * com o serviço reiniciado no meio do dia (a primeira rodada espera um intervalo inteiro, para não disputar a subida).
 * O log traz só as quantidades, nunca endereços nem ids.
 */
@Component
class InactivePhotosScheduler implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(InactivePhotosScheduler.class);

    private final EraseInactivePhotos eraseInactivePhotos;
    private final Duration interval;
    private ScheduledExecutorService scheduler;

    InactivePhotosScheduler(
            EraseInactivePhotos eraseInactivePhotos,
            @Value("${fithub.photos.inactivity-interval:PT6H}") Duration interval) {
        this.eraseInactivePhotos = eraseInactivePhotos;
        this.interval = interval;
    }

    void runOnce() {
        int notified = eraseInactivePhotos.notifyDue();
        int erased = eraseInactivePhotos.eraseDue();
        if (notified > 0 || erased > 0) {
            log.info("Fotos por inatividade: {} aviso(s) enviado(s), {} cliente(s) sem as fotos", notified, erased);
        }
    }

    @Override
    public synchronized void start() {
        if (scheduler != null) {
            return;
        }
        scheduler = Executors.newSingleThreadScheduledExecutor(
                Thread.ofVirtual().name("fithub-inactive-photos").factory());
        long period = interval.toMillis();
        scheduler.scheduleWithFixedDelay(this::safely, period, period, TimeUnit.MILLISECONDS);
    }

    private void safely() {
        try {
            runOnce();
        } catch (RuntimeException failure) {
            // Banco fora do ar não derruba o serviço; tenta de novo no próximo ciclo.
            log.warn(
                    "Rodada das fotos por inatividade falhou ({}); nova tentativa no próximo ciclo",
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

package com.fithub.account.infrastructure.payment;

import com.fithub.account.application.SyncSubscriptionValue;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Confere, de tempos em tempos, o valor das assinaturas do Asaas cuja cobrança confirmou (DEV-0361): a assinatura que
 * cobra um valor diferente do catálogo passa ao preço dele. Desligável por {@code fithub.payment.value-sync.enabled}
 * (os testes chamam o {@link SyncSubscriptionValue} direto).
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "fithub.payment.value-sync.enabled", matchIfMissing = true)
class SubscriptionValueSyncJob {

    private static final int BATCH = 50;

    private final SyncSubscriptionValue syncSubscriptionValue;

    SubscriptionValueSyncJob(SyncSubscriptionValue syncSubscriptionValue) {
        this.syncSubscriptionValue = syncSubscriptionValue;
    }

    @Scheduled(
            initialDelayString = "${fithub.payment.value-sync.interval:5m}",
            fixedDelayString = "${fithub.payment.value-sync.interval:5m}")
    void sync() {
        syncSubscriptionValue.syncDue(BATCH);
    }
}

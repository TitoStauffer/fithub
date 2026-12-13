package com.fithub.health.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.health.application.PurgeOldHealthDays;
import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDays;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * A tarefa da guarda de 13 meses (DEV-0318), sem banco: roda na subida, repete no intervalo e uma falha não derruba
 * as rodadas seguintes.
 */
class HealthDayPurgeSchedulerTest {

    private final AtomicInteger calls = new AtomicInteger();
    private final CountDownLatch threeRounds = new CountDownLatch(3);

    /** Falha na primeira rodada, como o banco fora do ar, e conta cada rodada. */
    private final HealthDays days = new HealthDays() {
        @Override
        public void save(UUID clientId, List<HealthDay> batch, Instant syncedAt) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<HealthDay> allOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<HealthDay> between(UUID clientId, LocalDate from, LocalDate to) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<Instant> lastSyncedAt(UUID clientId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public int purgeBefore(LocalDate cutoff) {
            threeRounds.countDown();
            if (calls.incrementAndGet() == 1) {
                throw new IllegalStateException("banco fora do ar");
            }
            return 1;
        }
    };

    @Test
    void itRunsOnStartAndKeepsRunningAfterAFailure() throws InterruptedException {
        HealthDayPurgeScheduler scheduler =
                new HealthDayPurgeScheduler(new PurgeOldHealthDays(days, Clock.systemUTC()), Duration.ofMillis(20));

        scheduler.start();
        try {
            assertThat(threeRounds.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(scheduler.isRunning()).isTrue();
        } finally {
            scheduler.stop();
        }
        assertThat(scheduler.isRunning()).isFalse();
    }

    // A primeira rodada é na subida, sem esperar o intervalo.
    @Test
    void theFirstRoundDoesNotWaitForTheInterval() throws InterruptedException {
        HealthDayPurgeScheduler scheduler =
                new HealthDayPurgeScheduler(new PurgeOldHealthDays(days, Clock.systemUTC()), Duration.ofHours(24));

        scheduler.start();
        try {
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (calls.get() == 0 && System.nanoTime() < deadline) {
                Thread.sleep(10);
            }
            assertThat(calls.get()).isEqualTo(1);
        } finally {
            scheduler.stop();
        }
    }
}

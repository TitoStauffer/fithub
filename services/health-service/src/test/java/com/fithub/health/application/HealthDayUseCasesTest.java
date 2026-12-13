package com.fithub.health.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDayRules;
import com.fithub.health.domain.day.HealthDays;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Sincronização e guarda de 13 meses dos totais diários, sem banco (DEV-0318): hoje é o dia de São Paulo, o lote
 * inválido não grava nada, a conta vem do token e o corte do expurgo é hoje menos 13 meses. A gravação no banco é
 * provada pelo {@code HealthDaySyncApiTest}.
 */
class HealthDayUseCasesTest {

    // 01:30 em UTC ainda é 08/12 em São Paulo (UTC-3).
    private static final Instant NOW = Instant.parse("2026-12-09T01:30:00Z");
    private static final LocalDate SAO_PAULO_TODAY = LocalDate.parse("2026-12-08");

    private final List<String> saved = new ArrayList<>();
    private final List<LocalDate> purgedBefore = new ArrayList<>();

    private final HealthDays days = new HealthDays() {
        @Override
        public void save(UUID clientId, List<HealthDay> batch, Instant syncedAt) {
            saved.add(clientId + " " + batch.size() + " " + syncedAt);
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
            purgedBefore.add(cutoff);
            return 0;
        }
    };

    private final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    private final SyncHealthDays sync = new SyncHealthDays(days, clock);

    private static List<HealthDay> on(LocalDate date) {
        return List.of(new HealthDay(date, 1000, null, null, null, null, null));
    }

    @Test
    void theBatchIsSavedForTheTokenAccountAtTheCurrentInstant() {
        UUID client = UUID.randomUUID();

        sync.sync(client.toString(), on(SAO_PAULO_TODAY));

        assertThat(saved).containsExactly(client + " 1 " + NOW);
    }

    // Amanhã é contado a partir do dia de São Paulo, não do dia em UTC.
    @Test
    void theFutureIsCountedFromTheSaoPauloDay() {
        sync.sync(UUID.randomUUID().toString(), on(SAO_PAULO_TODAY.plusDays(1)));

        assertThatThrownBy(() -> sync.sync(UUID.randomUUID().toString(), on(SAO_PAULO_TODAY.plusDays(2))))
                .isInstanceOf(HealthDayRules.InvalidHealthDayException.class);
        assertThat(saved).hasSize(1);
    }

    @Test
    void anInvalidBatchOrAnAccountThatIsNotAnIdSavesNothing() {
        assertThatThrownBy(() -> sync.sync(UUID.randomUUID().toString(), List.of()))
                .isInstanceOf(HealthDayRules.InvalidHealthDayException.class);
        assertThatThrownBy(() -> sync.sync("nao-e-uuid", on(SAO_PAULO_TODAY)))
                .isInstanceOf(SyncHealthDays.AccountNotFoundException.class);
        assertThat(saved).isEmpty();
    }

    @Test
    void thePurgeCutsThirteenMonthsBeforeTheSaoPauloDay() {
        new PurgeOldHealthDays(days, clock).purge();

        assertThat(purgedBefore).containsExactly(LocalDate.parse("2025-11-08"));
    }
}

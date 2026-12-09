package com.fithub.health.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.health.domain.account.ClientErasure;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Reaplicação da exclusão depois de uma restauração e expurgo da lista de contas excluídas (DEV-0316, ADR-012, item
 * 4), sem banco: a reaplicação só roda com o marcador da restore.sh e o tira no fim; o expurgo corta em 30 dias.
 */
class EraseDeletedClientTest {

    private static final Instant NOW = Instant.parse("2026-12-09T12:00:00Z");

    /** Lista e marcador em memória; registra cada exclusão aplicada e o corte do expurgo. */
    static class InMemoryErasure implements ClientErasure {

        final List<DeletedAccount> list = new ArrayList<>();
        final List<UUID> erased = new ArrayList<>();
        boolean restorePending;
        Instant purgeCutoff;

        @Override
        public void erase(UUID clientId, Instant at) {
            erased.add(clientId);
        }

        @Override
        public boolean deletedAtOrAfter(UUID clientId, Instant occurredAt) {
            return false;
        }

        @Override
        public int purgeDeletedBefore(Instant cutoff) {
            purgeCutoff = cutoff;
            return 0;
        }

        @Override
        public List<DeletedAccount> deletedAccounts() {
            return List.copyOf(list);
        }

        @Override
        public boolean restorePending() {
            return restorePending;
        }

        @Override
        public void clearRestorePending() {
            restorePending = false;
        }
    }

    private final InMemoryErasure erasure = new InMemoryErasure();
    private final EraseDeletedClient erase = new EraseDeletedClient(
            erasure, TransactionOperations.withoutTransaction(), Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void afterARestoreEveryAccountOnTheListIsErasedAgainAndTheMarkerIsCleared() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        erasure.list.add(new ClientErasure.DeletedAccount(first, NOW.minusSeconds(86_400)));
        erasure.list.add(new ClientErasure.DeletedAccount(second, NOW.minusSeconds(3_600)));
        erasure.restorePending = true;

        assertThat(erase.reapplyDeletions()).isEqualTo(2);

        assertThat(erasure.erased).containsExactly(first, second);
        assertThat(erasure.restorePending).isFalse();
    }

    @Test
    void withoutARestoreNothingIsErasedAgain() {
        erasure.list.add(new ClientErasure.DeletedAccount(UUID.randomUUID(), NOW.minusSeconds(86_400)));

        assertThat(erase.reapplyDeletions()).isZero();

        assertThat(erasure.erased).isEmpty();
    }

    @Test
    void thePurgeCutsTheListAtThirtyDays() {
        erase.purgeDeletedAccounts();

        assertThat(erasure.purgeCutoff).isEqualTo(Instant.parse("2026-11-09T12:00:00Z"));
    }
}

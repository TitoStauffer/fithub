package com.fithub.nutrition.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.fithub.nutrition.domain.log.MealLogRepository;
import com.fithub.nutrition.domain.log.MealPhotoEvents;
import com.fithub.nutrition.domain.log.MealPhotoStorage;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.transaction.support.TransactionOperations;

/**
 * A ordem dentro da mudança das fotos do prato (DEV-0312): a trava do cliente vem antes do relógio, da escrita e da
 * releitura do estado. Sem ela, duas mudanças ao mesmo tempo poderiam publicar por último, com o maior instante, um
 * estado que não viu a outra.
 */
class MealLogPhotosOrderTest {

    private final UUID client = UUID.randomUUID();
    private final Instant now = Instant.parse("2026-12-08T22:00:00Z");
    private final MealLogRepository logs = mock(MealLogRepository.class);
    private final MealPhotoEvents events = mock(MealPhotoEvents.class);
    private final Clock clock = mock(Clock.class);
    private final MealLogPhotos photos = new MealLogPhotos(
            logs, mock(MealPhotoStorage.class), events, TransactionOperations.withoutTransaction(), clock);

    @SuppressWarnings("unchecked")
    private final Supplier<Boolean> write = mock(Supplier.class);

    @Test
    void theLockComesBeforeTheClockTheWriteAndTheStateThatIsPublished() {
        when(clock.instant()).thenReturn(now);
        when(write.get()).thenReturn(true);
        when(logs.hasPhotos(client)).thenReturn(false);

        assertThat(photos.changing(client, write, Boolean::booleanValue)).isTrue();

        InOrder order = inOrder(logs, clock, write, events);
        order.verify(logs).lockPhotosOf(client);
        order.verify(clock).instant();
        order.verify(write).get();
        order.verify(logs).hasPhotos(client);
        order.verify(events).changed(client, false, now);
    }

    @Test
    void aWriteThatChangedNoPhotoTakesTheLockButPublishesNothing() {
        when(clock.instant()).thenReturn(now);
        when(write.get()).thenReturn(false);

        assertThat(photos.changing(client, write, Boolean::booleanValue)).isFalse();

        InOrder order = inOrder(logs, write);
        order.verify(logs).lockPhotosOf(client);
        order.verify(write).get();
        verifyNoInteractions(events);
    }
}

package com.fithub.client.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.LinkRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.transaction.support.TransactionOperations;

/**
 * A republicação do direito trava cada cliente e tira o instante depois da trava (Code Review do PR #490), não o
 * instante de quando reservou a versão.
 */
class ClientEntitlementsRepublishTest {

    private static final Instant CLAIM = Instant.parse("2026-12-01T10:00:00Z");
    private static final Instant AFTER_LOCK = Instant.parse("2026-12-01T10:00:07Z");

    /** Relógio que devolve o instante da reserva na primeira leitura e o de depois da trava nas seguintes. */
    private static final class SteppingClock extends Clock {

        private int reads;

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return reads++ == 0 ? CLAIM : AFTER_LOCK;
        }
    }

    @Test
    void eachClientIsLockedBeforeItsEntitlementIsReadAndCarriesTheTimeAfterTheLock() {
        LinkRepository links = mock(LinkRepository.class);
        EntitlementEvents events = mock(EntitlementEvents.class);
        UUID client = UUID.randomUUID();
        ClientEntitlement entitlement = new ClientEntitlement(client, false, null);
        when(links.claimEntitlementPublication(anyInt(), any())).thenReturn(true);
        when(links.clientsWithLinks()).thenReturn(List.of(client));
        when(links.entitlementOf(eq(client), any())).thenReturn(entitlement);
        ClientEntitlements republisher =
                new ClientEntitlements(links, events, TransactionOperations.withoutTransaction(), new SteppingClock());

        assertThat(republisher.republishIfBehind(2)).isEqualTo(1);

        InOrder order = inOrder(links);
        order.verify(links).lockEntitlement(client);
        order.verify(links).entitlementOf(eq(client), any());
        ArgumentCaptor<Instant> at = ArgumentCaptor.forClass(Instant.class);
        verify(events).changed(eq(entitlement), at.capture());
        assertThat(at.getValue()).isEqualTo(AFTER_LOCK);
    }
}

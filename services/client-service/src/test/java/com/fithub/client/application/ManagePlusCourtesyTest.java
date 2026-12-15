package com.fithub.client.application;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PlusCourtesies;
import com.fithub.client.domain.link.PlusCourtesy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/**
 * A concessão e o encerramento do Plus de cortesia (DEV-0333) travam o direito do cliente antes de tirar o instante do
 * evento (aprendizado instante-do-evento-depois-da-trava): uma mudança de vínculo ou do Plus pago em curso grava o
 * evento dela antes, e o desta sai mais novo, com o estado novo.
 */
class ManagePlusCourtesyTest {

    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");
    private static final LocalDate UNTIL = LocalDate.of(2027, 1, 31);

    private final PlusCourtesies courtesies = mock(PlusCourtesies.class);
    private final LinkRepository links = mock(LinkRepository.class);
    private final EntitlementEvents events = mock(EntitlementEvents.class);
    private final AdminAudit audit = mock(AdminAudit.class);
    private final Clock clock = mock(Clock.class);
    private final UUID client = UUID.randomUUID();
    private final ClientEntitlement entitlement = new ClientEntitlement(client, false, null);
    private final ManagePlusCourtesy manage = new ManagePlusCourtesy(courtesies, links, events, audit, clock);

    @Test
    void theGrantTakesTheInstantAfterLockingTheEntitlement() {
        when(clock.instant()).thenReturn(NOW);
        when(courtesies.lockClient(client)).thenReturn(true);
        when(courtesies.find(client))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new PlusCourtesy(client, UNTIL, "Motivo", NOW, null, null)));
        when(links.entitlementOf(eq(client), any())).thenReturn(entitlement);

        manage.grant("admin", client, UNTIL, "Motivo");

        InOrder order = inOrder(links, courtesies, clock, events);
        order.verify(links).lockEntitlement(client);
        order.verify(courtesies).lockClient(client);
        order.verify(clock).instant();
        order.verify(courtesies).grant(client, UNTIL, "Motivo", NOW);
        order.verify(links).entitlementOf(eq(client), any());
        order.verify(events).changed(entitlement, NOW);
    }

    @Test
    void theEndTakesTheInstantAfterLockingTheEntitlement() {
        when(clock.instant()).thenReturn(NOW);
        when(courtesies.find(client))
                .thenReturn(Optional.of(new PlusCourtesy(client, UNTIL, "Motivo", NOW, null, null)));
        when(links.entitlementOf(eq(client), any())).thenReturn(entitlement);

        manage.end("admin", client, "Fim");

        InOrder order = inOrder(links, courtesies, clock, events);
        order.verify(links).lockEntitlement(client);
        order.verify(clock).instant();
        order.verify(courtesies).end(client, "Fim", NOW);
        order.verify(links).entitlementOf(eq(client), any());
        order.verify(events).changed(entitlement, NOW);
        verify(audit)
                .record(
                        eq("admin"),
                        eq(AdminAudit.Action.PLUS_COURTESY_ENDED),
                        eq(client),
                        anyString(),
                        anyString(),
                        eq(NOW));
    }
}

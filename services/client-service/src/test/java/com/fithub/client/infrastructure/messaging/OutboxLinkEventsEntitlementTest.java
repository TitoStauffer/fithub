package com.fithub.client.infrastructure.messaging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;

/**
 * O direito do cliente sai depois da trava por cliente e com o instante de depois dela, não com o instante do evento
 * de vínculo (Code Review do PR #490): quem grava por último sai com o {@code occurredAt} mais novo.
 */
class OutboxLinkEventsEntitlementTest {

    private static final Instant LINK_TIME = Instant.parse("2026-12-01T10:00:00Z");
    private static final Instant AFTER_LOCK = Instant.parse("2026-12-01T10:00:05Z");

    @Test
    void theEntitlementIsReadAfterTheLockAndCarriesTheTimeAfterIt() {
        LinkRepository links = mock(LinkRepository.class);
        EntitlementEvents entitlements = mock(EntitlementEvents.class);
        Link link = Link.start(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                ProfessionalType.PERSONAL_TRAINER,
                null,
                LINK_TIME,
                3,
                true);
        ClientEntitlement entitlement = new ClientEntitlement(link.clientId(), true, link.followUpUntil());
        when(links.entitlementOf(eq(link.clientId()), any())).thenReturn(entitlement);
        OutboxLinkEvents events = new OutboxLinkEvents(
                mock(OutboxWriter.class), links, entitlements, Clock.fixed(AFTER_LOCK, ZoneOffset.UTC));

        events.activated(link, Set.of(SharedData.values()));

        InOrder order = inOrder(links);
        order.verify(links).lockEntitlement(link.clientId());
        order.verify(links).entitlementOf(eq(link.clientId()), any());
        ArgumentCaptor<Instant> at = ArgumentCaptor.forClass(Instant.class);
        verify(entitlements).changed(eq(entitlement), at.capture());
        assertThat(at.getValue()).isEqualTo(AFTER_LOCK);
    }
}

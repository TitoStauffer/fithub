package com.fithub.client.application;

import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PaidPlusRecords;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Aplica o {@code PlusDoClienteAlterado} (DEV-0305): grava até quando vale o Plus pago e republica o direito do cliente,
 * como a mudança de vínculo faz. Roda na transação do consumidor.
 */
@Service
public class RecordPaidPlus {

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final PaidPlusRecords paidPlus;
    private final LinkRepository links;
    private final EntitlementEvents events;
    private final Clock clock;

    public RecordPaidPlus(PaidPlusRecords paidPlus, LinkRepository links, EntitlementEvents events, Clock clock) {
        this.paidPlus = paidPlus;
        this.links = links;
        this.events = events;
        this.clock = clock;
    }

    public void changed(UUID clientId, Instant paidUntil, Instant occurredAt) {
        // A mesma ordem da mudança de vínculo (Code Review do PR #490): trava o cliente, grava, tira o instante e lê.
        links.lockEntitlement(clientId);
        if (!paidPlus.apply(clientId, paidUntil, occurredAt)) {
            return;
        }
        Instant now = clock.instant();
        events.changed(links.entitlementOf(clientId, LocalDate.ofInstant(now, ZONE)), now);
    }
}

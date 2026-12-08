package com.fithub.client.application;

import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.LinkRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O direito do cliente (DEV-0233): a leitura para a tela e a republicação do {@code DireitoDoClienteAlterado} de
 * todos, uma vez por versão, para os consumidores receberem o direito de quem já existe.
 */
@Service
public class ClientEntitlements {

    /**
     * Versão da republicação. Suba quando uma entrega precisar que os consumidores recebam o direito de todos de novo
     * (por exemplo, um consumidor novo, como a DEV-0234 e a DEV-0235).
     */
    // 2: o training passou a consumir o direito (DEV-0234).
    // 3: o nutrition passou a consumir o direito (DEV-0292).
    // 4: o evento passou a levar o plusUntil dos 30 dias depois do fim do vínculo (DEV-0236).
    // 5: o direito passou a considerar o Plus pago (DEV-0305).
    public static final int PUBLICATION_VERSION = 5;

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private static final Logger log = LoggerFactory.getLogger(ClientEntitlements.class);

    private final LinkRepository links;
    private final EntitlementEvents events;
    private final TransactionOperations transaction;
    private final Clock clock;

    public ClientEntitlements(
            LinkRepository links, EntitlementEvents events, TransactionOperations transaction, Clock clock) {
        this.links = links;
        this.events = events;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** O direito do cliente agora, o plano que vale nele e por que é Plus (vazio no grátis). */
    public record View(
            ClientEntitlement entitlement, ClientEntitlement.Plan plan, Optional<ClientEntitlement.Reason> reason) {}

    public View of(String clientAccount) {
        Instant now = clock.instant();
        ClientEntitlement entitlement =
                links.entitlementOf(UUID.fromString(clientAccount), LocalDate.ofInstant(now, ZONE));
        return new View(entitlement, entitlement.planAt(now), entitlement.plusReasonAt(now));
    }

    /** O plano do cliente hoje; os limites do grátis (DEV-0235) partem daqui. */
    public ClientEntitlement.Plan planOf(UUID clientId) {
        return of(clientId.toString()).plan();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        int republished = republishIfBehind(PUBLICATION_VERSION);
        if (republished > 0) {
            log.info("Direito do cliente republicado para {} clientes (versão {})", republished, PUBLICATION_VERSION);
        }
    }

    /** Devolve quantos eventos saíram: zero se a versão já tinha sido publicada. */
    public int republishIfBehind(int version) {
        Integer count = transaction.execute(status -> {
            Instant now = clock.instant();
            if (!links.claimEntitlementPublication(version, now)) {
                return 0;
            }
            int published = 0;
            for (UUID client : links.clientsWithLinks()) {
                // A mesma ordem da mudança de vínculo (Code Review do PR #490): trava o cliente, tira o instante e só
                // então lê, para não gravar um direito antigo com um occurredAt mais novo que o de uma mudança em
                // curso.
                links.lockEntitlement(client);
                Instant at = clock.instant();
                events.changed(links.entitlementOf(client, LocalDate.ofInstant(at, ZONE)), at);
                published++;
            }
            return published;
        });
        return count == null ? 0 : count;
    }
}

package com.fithub.client.application;

import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PlusCourtesies;
import com.fithub.client.domain.link.PlusCourtesy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O Plus de cortesia do admin (DEV-0333, ADR-021, item 12): conceder até uma data, com o motivo, e encerrar antes. A
 * cortesia entra no direito do cliente, que é republicado ({@code DireitoDoClienteAlterado}, o mesmo evento que leva o
 * Plus pago aos outros serviços); com o Plus pago junto, vale o fim mais distante. Não gera cobrança. Cada concessão e
 * cada encerramento ficam na auditoria do admin, com o motivo, na mesma transação.
 */
@Service
public class ManagePlusCourtesy {

    private final PlusCourtesies courtesies;
    private final LinkRepository links;
    private final EntitlementEvents events;
    private final AdminAudit audit;
    private final Clock clock;

    public ManagePlusCourtesy(
            PlusCourtesies courtesies, LinkRepository links, EntitlementEvents events, AdminAudit audit, Clock clock) {
        this.courtesies = courtesies;
        this.links = links;
        this.events = events;
        this.audit = audit;
        this.clock = clock;
    }

    /** A conta não tem o perfil de cliente: só profissional, excluída ou desconhecida. */
    public static final class NotAClientException extends RuntimeException {

        public NotAClientException() {
            super("A conta não tem o perfil de cliente.");
        }
    }

    /** Encerrar sem cortesia valendo. */
    public static final class NotActiveException extends RuntimeException {

        public NotActiveException() {
            super("A conta não tem Plus de cortesia valendo.");
        }
    }

    /** Concede (ou troca) a cortesia até o fim do dia {@code untilOn}, em São Paulo. */
    @Transactional
    public PlusCourtesy grant(String adminId, UUID clientId, LocalDate untilOn, String reason) {
        String motive = PlusCourtesy.validateGrant(untilOn, reason, FollowUp.today(clock.instant()));
        // A mesma ordem da mudança de vínculo e do Plus pago: trava o cliente, grava, tira o instante e lê (aprendizado
        // instante-do-evento-depois-da-trava).
        links.lockEntitlement(clientId);
        if (!courtesies.lockClient(clientId)) {
            throw new NotAClientException();
        }
        Optional<PlusCourtesy> previous = courtesies.find(clientId);
        Instant now = clock.instant();
        courtesies.grant(clientId, untilOn, motive, now);
        audit.record(
                adminId,
                AdminAudit.Action.PLUS_COURTESY_GRANTED,
                clientId,
                previous.filter(courtesy -> courtesy.activeAt(now))
                        .map(ManagePlusCourtesy::describe)
                        .orElse(null),
                "until=" + untilOn + ";reason=" + motive,
                now);
        publish(clientId, now);
        return courtesies.find(clientId).orElseThrow();
    }

    /** Encerra agora a cortesia que vale; a cortesia vencida ou já encerrada não encerra de novo. */
    @Transactional
    public PlusCourtesy end(String adminId, UUID clientId, String reason) {
        String motive = PlusCourtesy.validateEnd(reason);
        links.lockEntitlement(clientId);
        Instant now = clock.instant();
        PlusCourtesy current = courtesies
                .find(clientId)
                .filter(courtesy -> courtesy.activeAt(now))
                .orElseThrow(NotActiveException::new);
        courtesies.end(clientId, motive, now);
        audit.record(
                adminId,
                AdminAudit.Action.PLUS_COURTESY_ENDED,
                clientId,
                describe(current),
                "endedAt=" + now + ";reason=" + motive,
                now);
        publish(clientId, now);
        return courtesies.find(clientId).orElseThrow();
    }

    /** A cortesia que valia, para o valor anterior da auditoria. */
    private static String describe(PlusCourtesy courtesy) {
        return "until=" + courtesy.untilOn() + ";reason=" + courtesy.reason();
    }

    /** O direito novo, com o instante tirado depois da trava e da gravação. */
    private void publish(UUID clientId, Instant now) {
        events.changed(links.entitlementOf(clientId, FollowUp.today(now)), now);
    }
}

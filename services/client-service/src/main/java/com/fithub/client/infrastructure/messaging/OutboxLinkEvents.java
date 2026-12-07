package com.fithub.client.infrastructure.messaging;

import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.link.EntitlementEvents;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.commons.messaging.OutboxWriter;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Grava {@code VinculoAtivado} e {@code VinculoEncerrado} no outbox (DEV-0038), na exchange do serviço
 * ({@code fithub.client}). Os payloads seguem os contratos de {@code libs/event-contracts}: ids, tipo, escopo e
 * datas; nenhum dado do perfil ou da saúde.
 */
@Component
class OutboxLinkEvents implements LinkEvents {

    static final String ACTIVATED = "client.link-activated.v1";
    static final String ENDED = "client.link-ended.v1";
    static final String RENEWED = "client.link-renewed.v1";

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final OutboxWriter outbox;
    private final LinkRepository links;
    private final EntitlementEvents entitlements;
    private final Clock clock;

    OutboxLinkEvents(OutboxWriter outbox, LinkRepository links, EntitlementEvents entitlements, Clock clock) {
        this.outbox = outbox;
        this.links = links;
        this.entitlements = entitlements;
        this.clock = clock;
    }

    /**
     * Depois de cada evento de vínculo, o direito do cliente como ficou (DEV-0233). Quem chama já gravou a mudança do
     * vínculo na mesma transação, então a leitura vê o estado novo; na troca de profissional, o último evento (o do
     * vínculo novo) é o que vale.
     *
     * <p>A trava por cliente serializa duas mudanças de vínculo do mesmo cliente, e o instante do evento é o de depois
     * da trava: quem grava por último lê a mudança do outro já confirmada e sai com o {@code occurredAt} mais novo
     * (Code Review do PR #490).
     */
    private void entitlementOf(UUID clientId) {
        links.lockEntitlement(clientId);
        Instant now = clock.instant();
        entitlements.changed(links.entitlementOf(clientId, LocalDate.ofInstant(now, ZONE)), now);
    }

    /** Payload v1 do VinculoAtivado. */
    record Activated(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            String professionalType,
            List<String> consentScope,
            LocalDate followUpUntil,
            boolean sharesTrainingHistory,
            Instant occurredAt) {}

    /** Payload v1 do VinculoEncerrado. */
    record Ended(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            String professionalType,
            String endedBy,
            Instant occurredAt) {}

    /** Payload v1 do VinculoRenovado (DEV-0240). */
    record Renewed(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            String professionalType,
            LocalDate followUpUntil,
            Instant occurredAt) {}

    @Override
    public void activated(Link link, Set<SharedData> consentScope) {
        outbox.append(
                ACTIVATED,
                new Activated(
                        link.id(),
                        link.clientId(),
                        link.professionalId(),
                        link.type().contractValue(),
                        consentScope.stream().map(OutboxLinkEvents::scopeOf).toList(),
                        link.followUpUntil(),
                        link.sharesTrainingHistory(),
                        link.startedAt()));
        entitlementOf(link.clientId());
    }

    @Override
    public void ended(Link link) {
        outbox.append(
                ENDED,
                new Ended(
                        link.id(),
                        link.clientId(),
                        link.professionalId(),
                        link.type().contractValue(),
                        endedByOf(link.endedBy()),
                        link.endedAt()));
        entitlementOf(link.clientId());
    }

    @Override
    public void renewed(Link link, Instant at) {
        outbox.append(
                RENEWED,
                new Renewed(
                        link.id(),
                        link.clientId(),
                        link.professionalId(),
                        link.type().contractValue(),
                        link.followUpUntil(),
                        at));
        entitlementOf(link.clientId());
    }

    /** Valores do contrato v1 para quem encerrou; {@code system} desde a DEV-0241. */
    static String endedByOf(Link.Party party) {
        return switch (party) {
            case CLIENT -> "client";
            case PROFESSIONAL -> "professional";
            case SYSTEM -> "system";
        };
    }

    /** Valores do contrato v1 para o escopo do consentimento. */
    static String scopeOf(SharedData data) {
        return switch (data) {
            case PROFILE -> "profile";
            case HEALTH -> "health_profile";
            case ASSESSMENTS -> "body_assessments";
            case PHOTOS -> "photos";
        };
    }
}

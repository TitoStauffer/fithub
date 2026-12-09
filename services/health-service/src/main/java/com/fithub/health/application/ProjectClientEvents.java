package com.fithub.health.application;

import com.fithub.health.domain.access.ClientEntitlement;
import com.fithub.health.domain.access.ClientEntitlementProjection;
import com.fithub.health.domain.access.LinkProjection;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.account.ClientErasure;
import com.fithub.health.domain.consent.HealthConsents;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Mantém as projeções a partir dos eventos do client-service (DEV-0316, ADR-019, item 2): os vínculos dos dois tipos e
 * o direito do cliente. A ordem entre eventos fora de ordem fica na projeção (o encerramento vence, a data e o direito
 * do evento mais novo valem).
 */
@Service
public class ProjectClientEvents {

    private final LinkProjection links;
    private final ClientEntitlementProjection entitlements;
    private final ClientErasure erasure;
    private final HealthConsents consents;

    public ProjectClientEvents(
            LinkProjection links,
            ClientEntitlementProjection entitlements,
            ClientErasure erasure,
            HealthConsents consents) {
        this.links = links;
        this.entitlements = entitlements;
        this.erasure = erasure;
        this.consents = consents;
    }

    public void linkActivated(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            Instant occurredAt,
            LocalDate followUpUntil) {
        unlessDeleted(
                clientId,
                occurredAt,
                () -> links.activate(linkId, clientId, professionalId, type, occurredAt, followUpUntil));
    }

    /** {@code VinculoRenovado}: a data do acompanhamento mudou, e o acesso vale até ela. */
    public void linkRenewed(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            LocalDate followUpUntil,
            Instant occurredAt) {
        unlessDeleted(
                clientId,
                occurredAt,
                () -> links.renew(linkId, clientId, professionalId, type, followUpUntil, occurredAt));
    }

    public void linkEnded(UUID linkId, UUID clientId, UUID professionalId, ProfessionalType type, Instant occurredAt) {
        unlessDeleted(clientId, occurredAt, () -> links.end(linkId, clientId, professionalId, type, occurredAt));
        // O fim do vínculo desliga o aceite dos dados de saúde (FR-68, DEV-0317), com a linha no histórico.
        unlessDeleted(clientId, occurredAt, () -> consents.revokeForEndedLink(linkId, occurredAt));
    }

    /** {@code DireitoDoClienteAlterado}: o Plus do cliente, para o limite do grátis na leitura (ADR-019, item 8). */
    public void entitlementChanged(UUID clientId, ClientEntitlement entitlement, Instant occurredAt) {
        unlessDeleted(clientId, occurredAt, () -> entitlements.update(clientId, entitlement, occurredAt));
    }

    /**
     * Evento de quem excluiu a conta, até o instante da exclusão, é descartado e não recria dado (ADR-012). O
     * encerramento dos vínculos e o direito gravados pela exclusão saem na mesma transação do {@code ContaExcluida},
     * com o mesmo instante, e também são descartados. Evento posterior é de uma conta que voltou e é projetado. O
     * consumo marca o evento como processado nos dois casos.
     */
    private void unlessDeleted(UUID clientId, Instant occurredAt, Runnable projection) {
        if (!erasure.deletedAtOrAfter(clientId, occurredAt)) {
            projection.run();
        }
    }
}

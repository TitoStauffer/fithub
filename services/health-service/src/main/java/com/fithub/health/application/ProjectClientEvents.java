package com.fithub.health.application;

import com.fithub.health.domain.access.ClientEntitlement;
import com.fithub.health.domain.access.ClientEntitlementProjection;
import com.fithub.health.domain.access.LinkProjection;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.account.ClientErasure;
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

    public ProjectClientEvents(LinkProjection links, ClientEntitlementProjection entitlements, ClientErasure erasure) {
        this.links = links;
        this.entitlements = entitlements;
        this.erasure = erasure;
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

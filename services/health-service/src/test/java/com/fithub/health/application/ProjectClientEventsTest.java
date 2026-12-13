package com.fithub.health.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.health.domain.access.ClientEntitlement;
import com.fithub.health.domain.access.ClientEntitlementProjection;
import com.fithub.health.domain.access.LinkProjection;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.account.ClientErasure;
import com.fithub.health.domain.consent.HealthConsents;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Descarte dos eventos de quem excluiu a conta nas projeções do health (DEV-0316, ADR-012), sem banco nem broker: cada
 * evento até o instante da exclusão é descartado, e o posterior, de uma conta que voltou, é projetado. A comparação do
 * instante no banco é provada pelo {@code ClientEventsConsumerTest}. O encerramento também desliga o aceite dos dados
 * de saúde do vínculo (DEV-0317), com a mesma guarda.
 */
class ProjectClientEventsTest {

    private static final Instant DELETED_AT = Instant.parse("2026-12-09T12:00:00Z");

    private final List<String> projected = new ArrayList<>();
    private final Map<UUID, Instant> deleted = new HashMap<>();

    private final LinkProjection links = new LinkProjection() {
        @Override
        public void activate(
                UUID linkId,
                UUID clientId,
                UUID professionalId,
                ProfessionalType type,
                Instant occurredAt,
                LocalDate followUpUntil) {
            projected.add("activate " + clientId);
        }

        @Override
        public void renew(
                UUID linkId,
                UUID clientId,
                UUID professionalId,
                ProfessionalType type,
                LocalDate followUpUntil,
                Instant occurredAt) {
            projected.add("renew " + clientId);
        }

        @Override
        public void end(UUID linkId, UUID clientId, UUID professionalId, ProfessionalType type, Instant occurredAt) {
            projected.add("end " + clientId);
        }
    };

    private final ClientEntitlementProjection entitlements = new ClientEntitlementProjection() {
        @Override
        public void update(UUID clientId, ClientEntitlement entitlement, Instant occurredAt) {
            projected.add("entitlement " + clientId);
        }

        @Override
        public Optional<ClientEntitlement> find(UUID clientId) {
            throw new UnsupportedOperationException();
        }
    };

    /** Lista de contas excluídas em memória, com a mesma comparação do instante da projeção no banco. */
    private final ClientErasure erasure = new ClientErasure() {
        @Override
        public void erase(UUID clientId, Instant at) {
            deleted.put(clientId, at);
        }

        @Override
        public boolean deletedAtOrAfter(UUID clientId, Instant occurredAt) {
            Instant at = deleted.get(clientId);
            return at != null && !at.isBefore(occurredAt);
        }

        @Override
        public int purgeDeletedBefore(Instant cutoff) {
            return 0;
        }

        @Override
        public List<DeletedAccount> deletedAccounts() {
            return List.of();
        }

        @Override
        public boolean restorePending() {
            return false;
        }

        @Override
        public void clearRestorePending() {}
    };

    private final List<UUID> revoked = new ArrayList<>();

    /** Só o desligamento pelo fim do vínculo interessa aqui; o resto não é chamado pela projeção. */
    private final HealthConsents consents = new HealthConsents() {
        @Override
        public List<LinkConsent> activeLinksOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<LinkConsent> lockActiveLink(UUID clientId, UUID professionalId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public Optional<LinkConsent> activeLink(UUID clientId, UUID professionalId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void record(Change change) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void revokeForEndedLink(UUID linkId, Instant occurredAt) {
            revoked.add(linkId);
        }

        @Override
        public List<LinkConsent> allOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<Change> historyOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }
    };

    private final ProjectClientEvents project = new ProjectClientEvents(links, entitlements, erasure, consents);

    /** Os quatro eventos do cliente, todos no instante dado. */
    private void allEvents(UUID client, Instant at) {
        UUID link = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        project.linkActivated(link, client, professional, ProfessionalType.NUTRITIONIST, at, null);
        project.linkRenewed(
                link, client, professional, ProfessionalType.PERSONAL_TRAINER, LocalDate.parse("2027-03-01"), at);
        project.linkEnded(link, client, professional, ProfessionalType.NUTRITIONIST, at);
        project.entitlementChanged(client, new ClientEntitlement(null, null), at);
    }

    @Test
    void eventsUpToTheDeletionAreDiscarded() {
        UUID client = UUID.randomUUID();
        deleted.put(client, DELETED_AT);

        allEvents(client, DELETED_AT.minusSeconds(3600));
        allEvents(client, DELETED_AT);

        assertThat(projected).isEmpty();
        assertThat(revoked).isEmpty();
    }

    @Test
    void eventsAfterTheDeletionAndOfOtherClientsAreProjected() {
        UUID returned = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        deleted.put(returned, DELETED_AT);

        allEvents(returned, DELETED_AT.plusSeconds(1));
        allEvents(other, DELETED_AT.minusSeconds(3600));

        assertThat(projected)
                .containsExactly(
                        "activate " + returned,
                        "renew " + returned,
                        "end " + returned,
                        "entitlement " + returned,
                        "activate " + other,
                        "renew " + other,
                        "end " + other,
                        "entitlement " + other);
        // O encerramento de cada um desligou o aceite do próprio vínculo.
        assertThat(revoked).hasSize(2).doesNotHaveDuplicates();
    }
}

package com.fithub.health.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.consent.HealthConsents;
import com.fithub.health.domain.consent.HealthDataTerms;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Regras do aceite dos dados de saúde, sem banco (DEV-0317, FR-68): só o vínculo ativo do próprio cliente muda, ligar
 * exige a versão vigente do termo, desligar mantém a versão do último aceite, e só a mudança de estado vai para o
 * histórico, com a origem do cliente. O filtro do vínculo no banco é provado pelo {@code HealthConsentApiTest}.
 */
class ManageHealthConsentsTest {

    private static final Instant NOW = Instant.parse("2026-12-09T12:00:00Z");

    private final UUID client = UUID.randomUUID();
    private final UUID professional = UUID.randomUUID();
    private final UUID link = UUID.randomUUID();

    /** Vínculos ativos por (cliente, profissional), com o aceite; e o histórico gravado. */
    static class InMemoryConsents implements HealthConsents {

        final Map<List<UUID>, LinkConsent> active = new HashMap<>();
        final List<Change> history = new ArrayList<>();

        @Override
        public List<LinkConsent> activeLinksOf(UUID clientId) {
            return active.entrySet().stream()
                    .filter(entry -> entry.getKey().getFirst().equals(clientId))
                    .map(Map.Entry::getValue)
                    .toList();
        }

        @Override
        public Optional<LinkConsent> lockActiveLink(UUID clientId, UUID professionalId) {
            return Optional.ofNullable(active.get(List.of(clientId, professionalId)));
        }

        @Override
        public Optional<LinkConsent> activeLink(UUID clientId, UUID professionalId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public void record(Change change) {
            LinkConsent current = active.get(List.of(change.clientId(), change.professionalId()));
            active.put(
                    List.of(change.clientId(), change.professionalId()),
                    new LinkConsent(
                            change.linkId(),
                            change.professionalId(),
                            current.professionalType(),
                            change.granted(),
                            change.termsVersion(),
                            change.occurredAt()));
            history.add(change);
        }

        @Override
        public void revokeForEndedLink(UUID linkId, Instant occurredAt) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<LinkConsent> allOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<Change> historyOf(UUID clientId) {
            throw new UnsupportedOperationException();
        }
    }

    private final InMemoryConsents consents = new InMemoryConsents();
    private final ManageHealthConsents manage = new ManageHealthConsents(consents, Clock.fixed(NOW, ZoneOffset.UTC));

    /** Vínculo ativo do cliente com o profissional, com o aceite como está. */
    private void linked(boolean granted, String termsVersion) {
        consents.active.put(
                List.of(client, professional),
                new HealthConsents.LinkConsent(
                        link, professional, ProfessionalType.PERSONAL_TRAINER, granted, termsVersion, null));
    }

    @Test
    void grantingWithTheCurrentTermsTurnsTheConsentOnAndAuditsIt() {
        linked(false, null);

        HealthConsents.LinkConsent result =
                manage.change(client.toString(), professional, true, HealthDataTerms.CURRENT_VERSION);

        assertThat(result.granted()).isTrue();
        assertThat(result.termsVersion()).isEqualTo(HealthDataTerms.CURRENT_VERSION);
        assertThat(result.changedAt()).isEqualTo(NOW);
        assertThat(consents.history)
                .containsExactly(new HealthConsents.Change(
                        link,
                        client,
                        professional,
                        true,
                        HealthDataTerms.CURRENT_VERSION,
                        HealthConsents.Origin.CLIENT,
                        NOW));
    }

    @Test
    void grantingWithAnotherVersionOrWithoutOneIsRefusedAndNothingChanges() {
        linked(false, null);

        for (String version : new String[] {"v0", null}) {
            assertThatThrownBy(() -> manage.change(client.toString(), professional, true, version))
                    .as(String.valueOf(version))
                    .isInstanceOf(ManageHealthConsents.TermsOutdatedException.class);
        }
        assertThat(consents.history).isEmpty();
    }

    @Test
    void revokingDoesNotNeedTheTermsAndKeepsTheVersionOfTheLastGrant() {
        linked(true, HealthDataTerms.CURRENT_VERSION);

        HealthConsents.LinkConsent result = manage.change(client.toString(), professional, false, null);

        assertThat(result.granted()).isFalse();
        assertThat(result.termsVersion()).isEqualTo(HealthDataTerms.CURRENT_VERSION);
        assertThat(consents.history).singleElement().satisfies(change -> {
            assertThat(change.granted()).isFalse();
            assertThat(change.termsVersion()).isEqualTo(HealthDataTerms.CURRENT_VERSION);
            assertThat(change.origin()).isEqualTo(HealthConsents.Origin.CLIENT);
        });
    }

    @Test
    void askingForTheStateItAlreadyHasDoesNotAudit() {
        linked(true, HealthDataTerms.CURRENT_VERSION);
        manage.change(client.toString(), professional, true, HealthDataTerms.CURRENT_VERSION);

        linked(false, null);
        manage.change(client.toString(), professional, false, null);

        assertThat(consents.history).isEmpty();
    }

    // Uma versão nova do termo, aceita com o aceite já ligado, é uma mudança: o histórico registra o aceite da versão.
    @Test
    void grantingAgainOverAnOlderVersionIsAudited() {
        linked(true, "v0");

        manage.change(client.toString(), professional, true, HealthDataTerms.CURRENT_VERSION);

        assertThat(consents.history)
                .singleElement()
                .extracting(HealthConsents.Change::termsVersion)
                .isEqualTo(HealthDataTerms.CURRENT_VERSION);
    }

    @Test
    void aProfessionalWithoutAnActiveLinkToThisClientIsNotFound() {
        linked(false, null);

        assertThatThrownBy(() -> manage.change(
                        UUID.randomUUID().toString(), professional, true, HealthDataTerms.CURRENT_VERSION))
                .isInstanceOf(ManageHealthConsents.LinkNotFoundException.class);
        assertThatThrownBy(() ->
                        manage.change(client.toString(), UUID.randomUUID(), true, HealthDataTerms.CURRENT_VERSION))
                .isInstanceOf(ManageHealthConsents.LinkNotFoundException.class);
        assertThatThrownBy(() -> manage.change("nao-e-uuid", professional, true, HealthDataTerms.CURRENT_VERSION))
                .isInstanceOf(ManageHealthConsents.LinkNotFoundException.class);
        assertThat(consents.history).isEmpty();
    }

    // O 404 vem antes da versão: a resposta não revela o vínculo de outro cliente.
    @Test
    void aMissingLinkIsReportedBeforeAnOutdatedVersion() {
        assertThatThrownBy(() -> manage.change(client.toString(), professional, true, "v0"))
                .isInstanceOf(ManageHealthConsents.LinkNotFoundException.class);
    }

    @Test
    void theOverviewBringsTheCurrentTermsAndOnlyThisClientLinks() {
        linked(false, null);
        consents.active.put(
                List.of(UUID.randomUUID(), professional),
                new HealthConsents.LinkConsent(
                        UUID.randomUUID(), professional, ProfessionalType.NUTRITIONIST, true, "v1", NOW));

        ManageHealthConsents.Overview overview = manage.mine(client.toString());

        assertThat(overview.termsVersion()).isEqualTo(HealthDataTerms.CURRENT_VERSION);
        assertThat(overview.termsText()).isEqualTo(HealthDataTerms.CURRENT_TEXT);
        assertThat(overview.links())
                .extracting(HealthConsents.LinkConsent::linkId)
                .containsExactly(link);
        assertThat(manage.mine("nao-e-uuid").links()).isEmpty();
    }
}

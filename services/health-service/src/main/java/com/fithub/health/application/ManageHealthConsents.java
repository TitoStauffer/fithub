package com.fithub.health.application;

import com.fithub.health.domain.consent.HealthConsents;
import com.fithub.health.domain.consent.HealthDataTerms;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O cliente liga ou desliga o aceite dos dados de saúde de cada profissional vinculado (DEV-0317, FR-68, ADR-019, item
 * 5), sem encerrar o vínculo. A conta vem sempre do token. Só um vínculo ativo do próprio cliente pode mudar: o de
 * outro cliente responde como inexistente. Ligar exige a versão vigente do termo. Cada mudança de estado grava uma linha
 * no histórico; pedir o estado que já está não grava nada.
 */
@Service
public class ManageHealthConsents {

    private final HealthConsents consents;
    private final Clock clock;

    public ManageHealthConsents(HealthConsents consents, Clock clock) {
        this.consents = consents;
        this.clock = clock;
    }

    /** O termo vigente e os vínculos ativos do cliente, com o aceite de cada um. */
    public record Overview(String termsVersion, String termsText, List<HealthConsents.LinkConsent> links) {}

    /** Não há vínculo ativo deste cliente com o profissional. */
    public static class LinkNotFoundException extends RuntimeException {
        public LinkNotFoundException() {
            super("Não há vínculo ativo com este profissional.");
        }
    }

    /** A versão do termo que a tela mostrou não é mais a vigente. */
    public static class TermsOutdatedException extends RuntimeException {
        public TermsOutdatedException() {
            super("O termo dos dados de saúde mudou. Leia a versão nova antes de ligar o aceite.");
        }
    }

    public Overview mine(String clientAccount) {
        UUID clientId = accountId(clientAccount);
        List<HealthConsents.LinkConsent> links = clientId == null ? List.of() : consents.activeLinksOf(clientId);
        return new Overview(HealthDataTerms.CURRENT_VERSION, HealthDataTerms.CURRENT_TEXT, links);
    }

    @Transactional
    public HealthConsents.LinkConsent change(
            String clientAccount, UUID professionalId, boolean granted, String termsVersion) {
        UUID clientId = accountId(clientAccount);
        if (clientId == null) {
            throw new LinkNotFoundException();
        }
        HealthConsents.LinkConsent link =
                consents.lockActiveLink(clientId, professionalId).orElseThrow(LinkNotFoundException::new);
        if (granted && !HealthDataTerms.isCurrent(termsVersion)) {
            throw new TermsOutdatedException();
        }
        // Desligar mantém a versão do último aceite ligado, como registro do que foi aceito.
        String version = granted ? HealthDataTerms.CURRENT_VERSION : link.termsVersion();
        boolean changes = link.granted() != granted || !Objects.equals(link.termsVersion(), version);
        if (!changes) {
            return link;
        }
        Instant now = clock.instant();
        consents.record(new HealthConsents.Change(
                link.linkId(), clientId, professionalId, granted, version, HealthConsents.Origin.CLIENT, now));
        return new HealthConsents.LinkConsent(
                link.linkId(), professionalId, link.professionalType(), granted, version, now);
    }

    /** O {@code sub} da conta como id; um {@code sub} que não é UUID não tem vínculo nenhum. */
    static UUID accountId(String account) {
        if (account == null) {
            return null;
        }
        try {
            return UUID.fromString(account);
        } catch (IllegalArgumentException notAnId) {
            return null;
        }
    }
}

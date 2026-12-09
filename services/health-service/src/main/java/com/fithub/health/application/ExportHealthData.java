package com.fithub.health.application;

import com.fithub.health.domain.consent.HealthConsents;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Exportação dos dados que o health tem do cliente (DEV-0317, NFR-01, LGPD art. 18, II e V): os aceites dos dados de
 * saúde de cada vínculo, ativo ou não, e o histórico das mudanças. Os totais diários entram com a DEV-0318. A conta vem
 * sempre do token.
 */
@Service
public class ExportHealthData {

    private final HealthConsents consents;
    private final Clock clock;

    public ExportHealthData(HealthConsents consents, Clock clock) {
        this.consents = consents;
        this.clock = clock;
    }

    public record Export(
            Instant exportedAt,
            List<HealthConsents.LinkConsent> consents,
            List<HealthConsents.Change> consentHistory) {}

    public Export mine(String clientAccount) {
        UUID clientId = ManageHealthConsents.accountId(clientAccount);
        if (clientId == null) {
            return new Export(clock.instant(), List.of(), List.of());
        }
        return new Export(clock.instant(), consents.allOf(clientId), consents.historyOf(clientId));
    }
}

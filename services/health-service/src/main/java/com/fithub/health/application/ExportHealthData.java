package com.fithub.health.application;

import com.fithub.health.domain.consent.HealthConsents;
import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDays;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Exportação dos dados que o health tem do cliente (DEV-0317, NFR-01, LGPD art. 18, II e V): os aceites dos dados de
 * saúde de cada vínculo, ativo ou não, o histórico das mudanças e os totais diários guardados (DEV-0318). A conta vem
 * sempre do token.
 */
@Service
public class ExportHealthData {

    private final HealthConsents consents;
    private final HealthDays days;
    private final Clock clock;

    public ExportHealthData(HealthConsents consents, HealthDays days, Clock clock) {
        this.consents = consents;
        this.days = days;
        this.clock = clock;
    }

    public record Export(
            Instant exportedAt,
            List<HealthConsents.LinkConsent> consents,
            List<HealthConsents.Change> consentHistory,
            List<HealthDay> days) {}

    public Export mine(String clientAccount) {
        UUID clientId = ManageHealthConsents.accountId(clientAccount);
        if (clientId == null) {
            return new Export(clock.instant(), List.of(), List.of(), List.of());
        }
        return new Export(
                clock.instant(), consents.allOf(clientId), consents.historyOf(clientId), days.allOf(clientId));
    }
}

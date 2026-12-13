package com.fithub.health.application;

import com.fithub.health.domain.access.ProfessionalAccessAudit;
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
 * saúde de cada vínculo, ativo ou não, o histórico das mudanças, os totais diários guardados (DEV-0318) e as leituras
 * dos dados de saúde pelos profissionais, sem o conteúdo (DEV-0319). A conta vem sempre do token.
 */
@Service
public class ExportHealthData {

    private final HealthConsents consents;
    private final HealthDays days;
    private final ProfessionalAccessAudit audit;
    private final Clock clock;

    public ExportHealthData(HealthConsents consents, HealthDays days, ProfessionalAccessAudit audit, Clock clock) {
        this.consents = consents;
        this.days = days;
        this.audit = audit;
        this.clock = clock;
    }

    public record Export(
            Instant exportedAt,
            List<HealthConsents.LinkConsent> consents,
            List<HealthConsents.Change> consentHistory,
            List<HealthDay> days,
            List<ProfessionalAccessAudit.AccessRecord> accessLog) {}

    public Export mine(String clientAccount) {
        UUID clientId = ManageHealthConsents.accountId(clientAccount);
        if (clientId == null) {
            return new Export(clock.instant(), List.of(), List.of(), List.of(), List.of());
        }
        return new Export(
                clock.instant(),
                consents.allOf(clientId),
                consents.historyOf(clientId),
                days.allOf(clientId),
                audit.logOf(clientId));
    }
}

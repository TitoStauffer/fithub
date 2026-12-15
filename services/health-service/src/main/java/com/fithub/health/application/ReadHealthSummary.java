package com.fithub.health.application;

import com.fithub.health.domain.access.ClientEntitlement;
import com.fithub.health.domain.access.ClientEntitlementProjection;
import com.fithub.health.domain.access.FreePlanLimitException;
import com.fithub.health.domain.access.ProfessionalAccessAudit;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.consent.HealthConsents;
import com.fithub.health.domain.day.HealthAlert;
import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDays;
import com.fithub.health.domain.day.HealthSummary;
import com.fithub.health.domain.day.SummaryPeriod;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O resumo de saúde por período (DEV-0319, ADR-019, itens 6 e 8), do próprio cliente e do cliente vinculado ao
 * profissional. Hoje é o dia de São Paulo, o mesmo da sincronização. No grátis, só a semana e sem os avisos (DEV-0344);
 * o plano vem da projeção do direito do cliente (DEV-0316) e vale também para o que o profissional vê.
 *
 * <p>A leitura do profissional confere, nesta ordem: o vínculo ativo dentro da data (sem ele, 404, sem revelar se o
 * cliente existe), o aceite ligado para esse vínculo (sem ele, 403: o vínculo o profissional já conhece), o plano do
 * cliente e só então lê, corta pelo tipo do profissional e grava a auditoria, na mesma transação. A leitura do próprio
 * cliente não entra na auditoria.
 */
@Service
public class ReadHealthSummary {

    private final HealthDays days;
    private final HealthConsents consents;
    private final ClientEntitlementProjection entitlements;
    private final ProfessionalAccessAudit audit;
    private final Clock clock;

    public ReadHealthSummary(
            HealthDays days,
            HealthConsents consents,
            ClientEntitlementProjection entitlements,
            ProfessionalAccessAudit audit,
            Clock clock) {
        this.days = days;
        this.consents = consents;
        this.entitlements = entitlements;
        this.audit = audit;
        this.clock = clock;
    }

    /** O período pedido não é {@code week}, {@code month} nem {@code 12w}. */
    public static class InvalidPeriodException extends RuntimeException {
        public InvalidPeriodException() {
            super("Escolha o período: week, month ou 12w.");
        }
    }

    /**
     * Não há vínculo ativo entre o profissional e o cliente; a resposta não diz se o cliente existe. Sem vínculo não há
     * o tipo dele, e o texto fica no termo comum às duas profissões (DEV-0360).
     */
    public static class ClientNotFoundException extends RuntimeException {
        public ClientNotFoundException() {
            super("Aluno ou paciente não encontrado.");
        }
    }

    /** Há vínculo ativo, mas o cliente não ligou o aceite dos dados de saúde para este profissional. */
    public static class ConsentNotGrantedException extends RuntimeException {
        public ConsentNotGrantedException(String followed) {
            super("O " + followed + " não liberou os dados de saúde para você. O aceite é ligado no app.");
        }
    }

    public HealthSummary mine(String clientAccount, String period) {
        SummaryPeriod chosen = period(period);
        UUID clientId = ManageHealthConsents.accountId(clientAccount);
        if (clientId == null) {
            throw new SyncHealthDays.AccountNotFoundException();
        }
        boolean plus = plusNow(clientId);
        if (blockedByFreePlan(chosen, plus)) {
            throw FreePlanLimitException.summaryPeriod();
        }
        return summary(clientId, chosen, plus);
    }

    @Transactional
    public HealthSummary ofClient(String professionalAccount, UUID clientId, String period) {
        SummaryPeriod chosen = period(period);
        UUID professionalId = ManageHealthConsents.accountId(professionalAccount);
        if (professionalId == null) {
            throw new ClientNotFoundException();
        }
        HealthConsents.LinkConsent link =
                consents.activeLink(clientId, professionalId).orElseThrow(ClientNotFoundException::new);
        if (!link.granted()) {
            throw new ConsentNotGrantedException(followedTerm(link.professionalType()));
        }
        boolean plus = plusNow(clientId);
        if (blockedByFreePlan(chosen, plus)) {
            throw FreePlanLimitException.clientSummaryPeriod(followedTerm(link.professionalType()));
        }
        HealthSummary summary = summary(clientId, chosen, plus);
        recordRead(professionalId, clientId, chosen);
        // Só o personal vê tudo; qualquer outro tipo recebe o corte da nutricionista (ADR-019, item 6).
        return link.professionalType() == ProfessionalType.PERSONAL_TRAINER ? summary : summary.forNutritionist();
    }

    /**
     * O termo de quem é acompanhado, pelo tipo do vínculo (DEV-0360, PRD "Termo por profissão"): o personal acompanha
     * alunos; a nutricionista, pacientes.
     */
    private static String followedTerm(ProfessionalType type) {
        return type == ProfessionalType.PERSONAL_TRAINER ? "aluno" : "paciente";
    }

    /** Quem leu, de quem, o período e quando; nunca o valor lido (NFR-03). */
    private void recordRead(UUID professionalId, UUID clientId, SummaryPeriod period) {
        audit.record(
                professionalId, clientId, ProfessionalAccessAudit.Resource.HEALTH_SUMMARY, period, clock.instant());
    }

    private static SummaryPeriod period(String value) {
        return SummaryPeriod.fromContract(value).orElseThrow(InvalidPeriodException::new);
    }

    /** O mês e as 12 semanas são do Plus; a semana fica aberta no grátis. */
    private static boolean blockedByFreePlan(SummaryPeriod period, boolean plus) {
        return !period.freePlan() && !plus;
    }

    /** Se o cliente está no Plus agora: o vínculo ativo conta como Plus (ADR-019, item 8). */
    private boolean plusNow(UUID clientId) {
        ClientEntitlement entitlement = entitlements.find(clientId).orElse(ClientEntitlement.FREE);
        return entitlement.plusAt(SyncHealthDays.today(clock), clock.instant());
    }

    /**
     * Lê de uma vez o que o período e os avisos pedem: os avisos olham os 35 dias antes de hoje (DEV-0320), mais que a
     * semana, e valem em qualquer período. São do Plus (DEV-0344): no grátis, a leitura fica na semana e os avisos nem
     * são calculados. O resumo ignora o dia fora da janela dele.
     */
    private HealthSummary summary(UUID clientId, SummaryPeriod period, boolean plus) {
        LocalDate today = SyncHealthDays.today(clock);
        Instant lastSyncedAt = days.lastSyncedAt(clientId).orElse(null);
        if (!plus) {
            List<HealthDay> inPeriod = days.between(clientId, period.firstDay(today), today);
            return HealthSummary.of(period, today, inPeriod, lastSyncedAt);
        }
        LocalDate from = earliest(period.firstDay(today), HealthAlert.firstDay(today));
        List<HealthDay> stored = days.between(clientId, from, today);
        return HealthSummary.of(period, today, stored, lastSyncedAt)
                .withAlerts(HealthAlert.evaluate(today, clock.instant(), stored, lastSyncedAt));
    }

    private static LocalDate earliest(LocalDate first, LocalDate second) {
        return first.isBefore(second) ? first : second;
    }
}

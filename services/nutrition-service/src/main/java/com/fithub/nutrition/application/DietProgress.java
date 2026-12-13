package com.fithub.nutrition.application;

import com.fithub.nutrition.domain.access.FreePlanLimitException;
import com.fithub.nutrition.domain.access.LinkProjection;
import com.fithub.nutrition.domain.access.ProfessionalAccessAudit;
import com.fithub.nutrition.domain.log.MealLogRepository;
import com.fithub.nutrition.domain.log.MealPhotoStorage;
import com.fithub.nutrition.domain.progress.DailyNutrition;
import com.fithub.nutrition.domain.progress.DailyPeriod;
import com.fithub.nutrition.domain.progress.DietAdherence;
import com.fithub.nutrition.domain.progress.InvalidProgressException;
import com.fithub.nutrition.domain.progress.ProgressPeriod;
import com.fithub.nutrition.domain.progress.ProgressRepository;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Evolução da dieta (DEV-0092, FR-57, FR-58, FR-59): aderência, alternativas mais usadas, desvios e a última atividade
 * de cada paciente, calculados na leitura. A nutricionista com vínculo ativo vê os planos dela (BR-02); o paciente vê
 * os dele. O personal não tem rota (BR-03).
 */
@Service
public class DietProgress {

    /** O "hoje" e os dias são os do Brasil, não os do servidor. */
    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    /** As alternativas mais usadas que a consulta traz. */
    public static final int TOP_ALTERNATIVES = 10;

    private final ProgressRepository progress;
    private final LinkProjection links;
    private final ClientAccess clientAccess;
    /** O período máximo da leitura dos registros: um mês do calendário com as semanas das pontas (DEV-0276). */
    public static final int MAX_LOG_DAYS = 45;

    private final MealPhotoStorage storage;
    private final MealLogRepository mealLogs;
    private final MealLogPhotos photos;
    private final ProfessionalAccessAudit audit;
    private final ClientPlan clientPlan;
    private final Clock clock;

    public DietProgress(
            ProgressRepository progress,
            LinkProjection links,
            ClientAccess clientAccess,
            MealPhotoStorage storage,
            MealLogRepository mealLogs,
            MealLogPhotos photos,
            ProfessionalAccessAudit audit,
            ClientPlan clientPlan,
            Clock clock) {
        this.progress = progress;
        this.links = links;
        this.clientAccess = clientAccess;
        this.storage = storage;
        this.mealLogs = mealLogs;
        this.photos = photos;
        this.audit = audit;
        this.clientPlan = clientPlan;
        this.clock = clock;
    }

    /** Um desvio com a URL temporária da foto, quando ela existe. */
    public record DeviationView(ProgressRepository.Deviation deviation, URI photoUrl, Instant photoUrlExpiresAt) {}

    /** A evolução do período. */
    public record View(
            ProgressPeriod period,
            DietAdherence.Result adherence,
            List<ProgressRepository.AlternativeUse> alternatives,
            List<DeviationView> deviations) {}

    /** O período máximo da adesão de todos os pacientes numa chamada só (DEV-0279): um mês. */
    public static final int MAX_ADHERENCE_DAYS = 31;

    /** A adesão de um paciente vinculado no período, nos planos da nutricionista. */
    public record ClientAdherence(UUID clientId, DietAdherence.Result adherence) {}

    /** A última atividade de um paciente vinculado; vazia se ele nunca registrou refeição nos planos da nutricionista. */
    public record Activity(UUID clientId, Instant lastActivityAt) {}

    /**
     * A evolução do paciente vinculado, nos planos da nutricionista. Sem vínculo ativo, 404. Os desvios (texto e foto do
     * prato) são dado sensível (DEV-0280, NFR-02, NFR-03): a leitura que devolve algum desvio fica registrada.
     */
    public View ofClient(String nutritionistAccount, UUID clientId, LocalDate from, LocalDate to) {
        clientAccess.requireActiveLink(nutritionistAccount, clientId);
        View view = view(clientId, ViewFood.accountId(nutritionistAccount), from, to);
        if (!view.deviations().isEmpty()) {
            recordAccess(nutritionistAccount, clientId, ProfessionalAccessAudit.Resource.MEAL_DEVIATIONS);
        }
        return view;
    }

    /**
     * Os registros de refeição do paciente vinculado no período, só nos planos da nutricionista (DEV-0276, BR-02), com a
     * URL temporária da foto. Sem vínculo ativo, 404; período invertido ou acima de {@link #MAX_LOG_DAYS} dias, 400. A
     * leitura que devolve foto do prato ou desvio em texto fica registrada (DEV-0280, NFR-03).
     */
    public List<MealLogPhotos.LogView> logsOfClient(
            String nutritionistAccount, UUID clientId, LocalDate from, LocalDate to) {
        clientAccess.requireActiveLink(nutritionistAccount, clientId);
        ProgressPeriod period = ProgressPeriod.of(from, to, LocalDate.now(clock.withZone(ZONE)));
        if (ChronoUnit.DAYS.between(period.from(), period.to()) + 1 > MAX_LOG_DAYS) {
            throw new InvalidProgressException("from", "O período dos registros vai até " + MAX_LOG_DAYS + " dias.");
        }
        List<MealLogPhotos.LogView> logs = mealLogs
                .findByClientInPeriod(clientId, ViewFood.accountId(nutritionistAccount), period.from(), period.to())
                .stream()
                .map(photos::view)
                .toList();
        if (logs.stream()
                .anyMatch(each -> each.log().photo() != null || each.log().deviation() != null)) {
            recordAccess(nutritionistAccount, clientId, ProfessionalAccessAudit.Resource.MEAL_LOGS);
        }
        return logs;
    }

    /** Quem leu, de quem, o quê e quando; nunca o conteúdo (DEV-0171). */
    private void recordAccess(String nutritionistAccount, UUID clientId, ProfessionalAccessAudit.Resource resource) {
        audit.record(UUID.fromString(nutritionistAccount), clientId, resource, clock.instant());
    }

    /**
     * A evolução do próprio paciente, em todos os planos dele. No grátis (DEV-0292, PRD 9.2), o período começa no máximo
     * 90 dias antes de hoje, contando hoje, como no training; os registros continuam completos (FR-62).
     */
    public View mine(String clientAccount, LocalDate from, LocalDate to) {
        UUID clientId = ViewFood.accountId(clientAccount);
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        LocalDate freeStart = today.minusDays(ClientPlan.FREE_PROGRESS_DAYS - 1L);
        if (clientId != null
                && ProgressPeriod.of(from, to, today).from().isBefore(freeStart)
                && clientPlan.isFree(clientId)) {
            throw FreePlanLimitException.progressPeriod();
        }
        return view(clientId, null, from, to);
    }

    /**
     * A proteína estimada e a adesão por dia do próprio cliente, em todos os planos dele (DEV-0325, FR-70). No grátis,
     * só a semana (FR-72); o mês e as 12 semanas respondem 403.
     */
    public DailyNutrition.Result dailyMine(String clientAccount, String period) {
        DailyPeriod chosen = dailyPeriod(period);
        UUID clientId = ViewFood.accountId(clientAccount);
        boolean beyondTheFreeWeek = !chosen.freePlan();
        if (clientId != null && beyondTheFreeWeek && clientPlan.isFree(clientId)) {
            throw FreePlanLimitException.dailyPeriod();
        }
        return daily(clientId, null, chosen);
    }

    /**
     * A proteína estimada e a adesão por dia do paciente vinculado, nos planos da nutricionista (DEV-0325, FR-69, BR-02).
     * Sem vínculo ativo, 404; cliente no grátis fora da semana, 403 (FR-72). Toda leitura que devolve os números fica
     * registrada, sem os valores (NFR-03).
     */
    public DailyNutrition.Result dailyOfClient(String nutritionistAccount, UUID clientId, String period) {
        DailyPeriod chosen = dailyPeriod(period);
        clientAccess.requireActiveLink(nutritionistAccount, clientId); // sem vínculo ativo, 404 antes do plano
        if (!chosen.freePlan() && clientPlan.isFree(clientId)) {
            throw FreePlanLimitException.clientDailyPeriod();
        }
        DailyNutrition.Result result = daily(clientId, ViewFood.accountId(nutritionistAccount), chosen);
        recordAccess(nutritionistAccount, clientId, ProfessionalAccessAudit.Resource.DAILY_NUTRITION);
        return result;
    }

    private static DailyPeriod dailyPeriod(String period) {
        return DailyPeriod.fromContract(period)
                .orElseThrow(() -> new InvalidProgressException("period", "Escolha o período: week, month ou 12w."));
    }

    private DailyNutrition.Result daily(UUID clientId, UUID nutritionistId, DailyPeriod period) {
        LocalDate today = LocalDate.now(clock.withZone(ZONE));
        ProgressPeriod window = new ProgressPeriod(period.firstDay(today), today);
        return DailyNutrition.of(
                period,
                today,
                adherence(clientId, nutritionistId, window).days(),
                progress.loggedItems(clientId, nutritionistId, window.from(), window.to()));
    }

    /** A última atividade de cada paciente com vínculo ativo, nos planos da nutricionista (base da lista de inativos). */
    public List<Activity> activity(String nutritionistAccount) {
        UUID nutritionistId = ViewFood.accountId(nutritionistAccount);
        if (nutritionistId == null) {
            return List.of();
        }
        List<UUID> clients = links.activeClients(nutritionistId);
        Map<UUID, Instant> last = progress.lastLogged(nutritionistId, clients);
        return clients.stream()
                .map(client -> new Activity(client, last.get(client)))
                .toList();
    }

    /**
     * A adesão de cada paciente com vínculo ativo no período, nos planos da nutricionista (DEV-0279), com o mesmo
     * cálculo da evolução de cada um. Só os números: sem desvio nem foto, a leitura não entra no registro de acesso.
     * Período invertido ou acima de {@link #MAX_ADHERENCE_DAYS} dias, 400.
     */
    public List<ClientAdherence> adherence(String nutritionistAccount, LocalDate from, LocalDate to) {
        ProgressPeriod period = ProgressPeriod.of(from, to, LocalDate.now(clock.withZone(ZONE)));
        if (ChronoUnit.DAYS.between(period.from(), period.to()) + 1 > MAX_ADHERENCE_DAYS) {
            throw new InvalidProgressException(
                    "from", "O período da adesão de todos os pacientes vai até " + MAX_ADHERENCE_DAYS + " dias.");
        }
        UUID nutritionistId = ViewFood.accountId(nutritionistAccount);
        if (nutritionistId == null) {
            return List.of();
        }
        return links.activeClients(nutritionistId).stream()
                .map(client -> new ClientAdherence(client, adherence(client, nutritionistId, period)))
                .toList();
    }

    private View view(UUID clientId, UUID nutritionistId, LocalDate from, LocalDate to) {
        ProgressPeriod period = ProgressPeriod.of(from, to, LocalDate.now(clock.withZone(ZONE)));
        return new View(
                period,
                adherence(clientId, nutritionistId, period),
                progress.topAlternatives(clientId, nutritionistId, period.from(), period.to(), TOP_ALTERNATIVES),
                progress.deviations(clientId, nutritionistId, period.from(), period.to()).stream()
                        .map(this::withPhotoUrl)
                        .toList());
    }

    private DietAdherence.Result adherence(UUID clientId, UUID nutritionistId, ProgressPeriod period) {
        List<DietAdherence.PlanWindow> windows = progress.publishedPlans(clientId, nutritionistId).stream()
                .map(plan -> new DietAdherence.PlanWindow(
                        plan.planId(),
                        plan.replacedAt() == null ? null : day(plan.replacedAt()),
                        plan.versions().stream()
                                .map(version -> new DietAdherence.Version(day(version.publishedAt()), version.meals()))
                                .toList()))
                .toList();
        List<DietAdherence.Log> logs = progress.logs(clientId, nutritionistId, period.from(), period.to()).stream()
                .map(log -> new DietAdherence.Log(log.day(), log.planId(), log.status(), log.eatenFraction()))
                .toList();
        return DietAdherence.of(period, windows, logs);
    }

    private DeviationView withPhotoUrl(ProgressRepository.Deviation deviation) {
        if (deviation.photoKey() == null) {
            return new DeviationView(deviation, null, null);
        }
        return new DeviationView(
                deviation,
                storage.presignDownload(deviation.photoKey()),
                clock.instant().plus(MealPhotoStorage.URL_VALIDITY));
    }

    private static LocalDate day(Instant instant) {
        return instant.atZone(ZONE).toLocalDate();
    }
}

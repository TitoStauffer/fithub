package com.fithub.training.application;

import com.fithub.training.domain.access.FreePlanLimitException;
import com.fithub.training.domain.access.LinkProjection;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.progress.InvalidProgressException;
import com.fithub.training.domain.progress.ProgressPeriod;
import com.fithub.training.domain.progress.ProgressRepository;
import com.fithub.training.domain.progress.TrainingAdherence;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Evolução do treino (DEV-0091, FR-56, FR-58, FR-59): aderência, carga e volume por exercício e a última atividade de
 * cada aluno, calculadas na leitura. O personal com vínculo ativo vê a aderência nas fichas dele (BR-02) e a evolução
 * dos exercícios nas sessões de todas as fichas do aluno, inclusive a própria; sem o histórico compartilhado, só do
 * dia do início do vínculo em diante (FR-65, DEV-0291). O aluno vê todas as dele. A nutricionista não tem rota (BR-03).
 */
@Service
public class TrainingProgress {

    /** O "hoje" e os dias são os do Brasil, não os do servidor. */
    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final ProgressRepository progress;
    private final ExerciseRepository exercises;
    private final LinkProjection links;
    private final ClientAccess clientAccess;
    private final ClientPlan clientPlan;
    private final Clock clock;

    public TrainingProgress(
            ProgressRepository progress,
            ExerciseRepository exercises,
            LinkProjection links,
            ClientAccess clientAccess,
            ClientPlan clientPlan,
            Clock clock) {
        this.progress = progress;
        this.exercises = exercises;
        this.links = links;
        this.clientAccess = clientAccess;
        this.clientPlan = clientPlan;
        this.clock = clock;
    }

    /** Um ponto da evolução de um exercício: a data do treino, a maior carga e o volume. */
    public record Point(LocalDate date, BigDecimal maxLoadKg, BigDecimal volumeKg) {}

    /** A evolução de um exercício no período, com o exercício para a tela mostrar o nome. */
    public record ExerciseProgress(UUID exerciseId, Exercise exercise, List<Point> points) {}

    /** A evolução do período. */
    public record View(ProgressPeriod period, TrainingAdherence.Result adherence, List<ExerciseProgress> exercises) {}

    /** O período máximo da adesão de todos os alunos numa chamada só (DEV-0288): um mês. */
    public static final int MAX_ADHERENCE_DAYS = 31;

    /** A adesão de um aluno vinculado no período, nas fichas do personal. */
    public record ClientAdherence(UUID clientId, TrainingAdherence.Result adherence) {}

    /** A última atividade de um aluno vinculado; vazia se ele nunca finalizou um treino nas fichas do personal. */
    public record Activity(UUID clientId, Instant lastActivityAt) {}

    /**
     * A evolução do aluno vinculado. Sem vínculo ativo, 404. A aderência é às fichas do personal. A evolução dos
     * exercícios vem das sessões do aluno em todas as fichas (DEV-0291): com o histórico compartilhado no aceite, todas;
     * sem ele, só as do dia em que o vínculo começou em diante.
     */
    public View ofClient(String personalAccount, UUID clientId, LocalDate from, LocalDate to) {
        Optional<LocalDate> since = clientAccess.historyStart(personalAccount, clientId);
        ProgressPeriod period = ProgressPeriod.of(from, to, today());
        Instant start = since.map(day -> day.atStartOfDay(ZONE).toInstant())
                .filter(linkStart -> linkStart.isAfter(start(period)))
                .orElse(start(period));
        // Com o vínculo começando depois do período, o início passa do fim, e a consulta não traz sessão nenhuma.
        List<ProgressRepository.ExerciseSession> sessions =
                progress.exerciseSessions(clientId, null, start, end(period));
        return new View(
                period, adherence(clientId, ViewExercise.accountId(personalAccount), period), exercises(sessions));
    }

    /**
     * A evolução do próprio aluno, em todas as fichas dele (inclusive a própria). No grátis (DEV-0234, PRD 9.2), o
     * período começa no máximo 90 dias antes de hoje, contando hoje; a lista dos treinos continua completa.
     */
    public View mine(String clientAccount, LocalDate from, LocalDate to) {
        UUID clientId = ViewExercise.accountId(clientAccount);
        if (clientId == null) {
            ProgressPeriod period = ProgressPeriod.of(from, to, today());
            return new View(period, TrainingAdherence.of(period, List.of(), List.of()), List.of());
        }
        LocalDate freeStart = today().minusDays(ClientPlan.FREE_PROGRESS_DAYS - 1L);
        if (ProgressPeriod.of(from, to, today()).from().isBefore(freeStart) && clientPlan.isFree(clientId)) {
            throw FreePlanLimitException.progressPeriod();
        }
        return view(clientId, null, from, to);
    }

    /** A última atividade de cada aluno com vínculo ativo, nas fichas do personal (base da lista de inativos). */
    public List<Activity> activity(String personalAccount) {
        UUID personalId = ViewExercise.accountId(personalAccount);
        if (personalId == null) {
            return List.of();
        }
        List<UUID> clients = links.activeClients(personalId);
        Map<UUID, Instant> last = progress.lastFinished(personalId, clients);
        return clients.stream()
                .map(client -> new Activity(client, last.get(client)))
                .toList();
    }

    /**
     * A adesão de cada aluno com vínculo ativo no período, nas fichas do personal (DEV-0288), com o mesmo cálculo da
     * evolução de cada um. Período invertido ou acima de {@link #MAX_ADHERENCE_DAYS} dias, 400.
     */
    public List<ClientAdherence> adherence(String personalAccount, LocalDate from, LocalDate to) {
        ProgressPeriod period = ProgressPeriod.of(from, to, today());
        if (ChronoUnit.DAYS.between(period.from(), period.to()) + 1 > MAX_ADHERENCE_DAYS) {
            throw new InvalidProgressException(
                    "from", "O período da adesão de todos os alunos vai até " + MAX_ADHERENCE_DAYS + " dias.");
        }
        UUID personalId = ViewExercise.accountId(personalAccount);
        if (personalId == null) {
            return List.of();
        }
        return links.activeClients(personalId).stream()
                .map(client -> new ClientAdherence(client, adherence(client, personalId, period)))
                .toList();
    }

    private View view(UUID clientId, UUID personalId, LocalDate from, LocalDate to) {
        ProgressPeriod period = ProgressPeriod.of(from, to, today());
        return new View(
                period,
                adherence(clientId, personalId, period),
                exercises(progress.exerciseSessions(clientId, personalId, start(period), end(period))));
    }

    private static Instant start(ProgressPeriod period) {
        return period.from().atStartOfDay(ZONE).toInstant();
    }

    private static Instant end(ProgressPeriod period) {
        return period.to().plusDays(1).atStartOfDay(ZONE).toInstant();
    }

    private TrainingAdherence.Result adherence(UUID clientId, UUID personalId, ProgressPeriod period) {
        List<TrainingAdherence.PlanWindow> windows = progress.publishedPlans(clientId, personalId).stream()
                .map(plan -> new TrainingAdherence.PlanWindow(
                        plan.planId(),
                        day(plan.firstPublishedAt()),
                        plan.replacedAt() == null ? null : day(plan.replacedAt()),
                        plan.divisions()))
                .toList();
        List<LocalDate> finished = progress.finishedSessions(clientId, personalId, start(period), end(period)).stream()
                .map(TrainingProgress::day)
                .toList();
        return TrainingAdherence.of(period, windows, finished);
    }

    /** Os pontos de cada exercício, na ordem em que foram treinados pela primeira vez no período. */
    private List<ExerciseProgress> exercises(List<ProgressRepository.ExerciseSession> sessions) {
        Map<UUID, List<Point>> byExercise = new LinkedHashMap<>();
        for (ProgressRepository.ExerciseSession session : sessions) {
            byExercise
                    .computeIfAbsent(session.exerciseId(), id -> new ArrayList<>())
                    .add(new Point(day(session.finishedAt()), session.maxLoadKg(), session.volumeKg()));
        }
        Map<UUID, Optional<Exercise>> cache = new HashMap<>();
        return byExercise.entrySet().stream()
                .map(entry -> new ExerciseProgress(
                        entry.getKey(),
                        cache.computeIfAbsent(entry.getKey(), exercises::findById)
                                .orElse(null),
                        entry.getValue()))
                .toList();
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(ZONE));
    }

    private static LocalDate day(Instant instant) {
        return instant.atZone(ZONE).toLocalDate();
    }
}

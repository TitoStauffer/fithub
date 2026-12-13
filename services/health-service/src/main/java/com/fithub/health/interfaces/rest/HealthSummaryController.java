package com.fithub.health.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.commons.web.RuleProblems;
import com.fithub.health.application.ReadHealthSummary;
import com.fithub.health.application.SyncHealthDays;
import com.fithub.health.domain.access.FreePlanLimitException;
import com.fithub.health.domain.day.HealthAlert;
import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthSummary;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * O resumo de saúde por período (DEV-0319, ADR-019, itens 6 e 8): o do próprio cliente e o do cliente vinculado, para
 * o profissional. Nenhum valor de saúde vai para log nem para a mensagem de erro.
 */
@RestController
@Tag(name = "Resumo de saúde", description = "Os totais e as médias de saúde por período")
class HealthSummaryController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;
    private static final String PERIOD_DESCRIPTION = "week: os últimos 7 dias, um total por dia; month: os últimos 30"
            + " dias, um total por dia; 12w: as últimas 12 semanas, em blocos de 7 dias corridos terminando hoje. Hoje é"
            + " o dia de São Paulo. No grátis, só week.";

    private final ReadHealthSummary readHealthSummary;

    HealthSummaryController(ReadHealthSummary readHealthSummary) {
        this.readHealthSummary = readHealthSummary;
    }

    @Schema(
            name = "HealthActivityTotal",
            description = "Um tipo de atividade no dia ou no bloco: os minutos e as sessões somados.")
    record ActivityTotalResponse(String type, int minutes, int sessions) {}

    @Schema(
            name = "HealthActivityAverage",
            description = "Os minutos de um tipo de atividade por dia com atividades sincronizadas.")
    record ActivityAverageResponse(String type, int minutes) {}

    @Schema(
            name = "HealthSummaryTotals",
            description = "Os totais de um dia (week e month) ou de um bloco de 7 dias (12w), de from a to. Passos,"
                    + " distância, calorias e atividades são somados; o sono é a média por dia com sono; a frequência"
                    + " cardíaca traz a média das médias e das de repouso, a menor mínima e a maior máxima. A métrica"
                    + " sem dado fica fora. Para a nutricionista, só passos, calorias ativas e sono.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // métrica sem dado no bloco fica fora
    record TotalsResponse(
            LocalDate from,
            LocalDate to,
            Integer steps,
            @Schema(description = "Em metros.") Integer distanceMeters,
            @Schema(description = "Em kcal.") Integer activeCalories,
            HealthDayController.SleepPayload sleep,
            HealthDayController.HeartRatePayload heartRate,
            List<ActivityTotalResponse> activities) {

        static TotalsResponse of(HealthSummary.Totals totals) {
            return new TotalsResponse(
                    totals.from(),
                    totals.to(),
                    totals.steps(),
                    totals.distanceMeters(),
                    totals.activeCalories(),
                    sleepOf(totals.sleep()),
                    heartRateOf(totals.heartRate()),
                    totals.activities() == null
                            ? null
                            : totals.activities().stream()
                                    .map(item ->
                                            new ActivityTotalResponse(item.type(), item.minutes(), item.sessions()))
                                    .toList());
        }
    }

    @Schema(
            name = "HealthSummaryAverages",
            description = "As médias por dia do período, cada métrica contando só os dias em que veio. Na frequência"
                    + " cardíaca, a mínima e a máxima são as do período. A métrica sem dado fica fora. Para a"
                    + " nutricionista, só passos, calorias ativas e sono.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // métrica sem dado no período fica fora
    record AveragesResponse(
            Integer steps,
            @Schema(description = "Em metros.") Integer distanceMeters,
            @Schema(description = "Em kcal.") Integer activeCalories,
            HealthDayController.SleepPayload sleep,
            HealthDayController.HeartRatePayload heartRate,
            List<ActivityAverageResponse> activities) {

        static AveragesResponse of(HealthSummary.Averages averages) {
            return new AveragesResponse(
                    averages.steps(),
                    averages.distanceMeters(),
                    averages.activeCalories(),
                    sleepOf(averages.sleep()),
                    heartRateOf(averages.heartRate()),
                    averages.activities() == null
                            ? null
                            : averages.activities().stream()
                                    .map(item -> new ActivityAverageResponse(item.type(), item.minutes()))
                                    .toList());
        }
    }

    @Schema(
            name = "HealthAlert",
            description =
                    "Um aviso por regra fixa, sem IA: a última semana do cliente comparada com a base, a média por"
                            + " dia das 4 semanas anteriores dele. As janelas terminam ontem (São Paulo) e o limiar exato já dá o"
                            + " aviso. SLEEP_BELOW_NORMAL: sono total dos últimos 3 dias 15% ou mais abaixo da base, em minutos"
                            + " por dia. ACTIVITY_BELOW_NORMAL: passos da semana 30% ou mais abaixo da base, por dia."
                            + " RESTING_HEART_RATE_HIGH: frequência cardíaca de repouso dos últimos 3 dias 10% ou mais acima da"
                            + " base, em bpm. DATA_STALE: nenhuma sincronização há 3 dias ou mais, sem current nem baseline."
                            + " Sem 14 dias com a métrica na base, o aviso daquela métrica não sai.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // DATA_STALE não traz valores
    record AlertResponse(
            @Schema(
                    allowableValues = {
                        "SLEEP_BELOW_NORMAL",
                        "ACTIVITY_BELOW_NORMAL",
                        "RESTING_HEART_RATE_HIGH",
                        "DATA_STALE"
                    })
            String type,

            @Schema(description = "A média por dia da janela recente, arredondada; ausente em DATA_STALE.")
            Integer current,

            @Schema(description = "A média por dia da base, arredondada; ausente em DATA_STALE.")
            Integer baseline) {

        static AlertResponse of(HealthAlert alert) {
            return new AlertResponse(alert.type().name(), alert.current(), alert.baseline());
        }
    }

    @Schema(name = "HealthSummary", description = "Os totais e as médias de saúde do período.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // sem sincronização, sem lastSyncedAt
    record SummaryResponse(
            @Schema(allowableValues = {"week", "month", "12w"})
            String period,

            @Schema(
                    description = "DAY em week e month; WEEK (blocos de 7 dias) em 12w.",
                    allowableValues = {"DAY", "WEEK"})
            String grouping,

            @Schema(description = "O primeiro dia da janela.")
            LocalDate from,

            @Schema(description = "O último dia da janela: hoje, em São Paulo.")
            LocalDate to,

            @Schema(description = "O último envio do app, de qualquer dia; ausente se o cliente nunca sincronizou.")
            Instant lastSyncedAt,

            @Schema(
                    description =
                            "Um item por dia ou por bloco, do mais antigo para o mais novo, inclusive os sem dado.")
            List<TotalsResponse> totals,

            AveragesResponse averages,

            @Schema(
                    description =
                            "Os avisos, sempre sobre a última semana, em qualquer período; lista vazia sem nenhum."
                                    + " A nutricionista não recebe o de frequência cardíaca.")
            List<AlertResponse> alerts) {

        static SummaryResponse of(HealthSummary summary) {
            return new SummaryResponse(
                    summary.period().contractValue(),
                    summary.period().bucketDays() == 1 ? "DAY" : "WEEK",
                    summary.from(),
                    summary.to(),
                    summary.lastSyncedAt(),
                    summary.totals().stream().map(TotalsResponse::of).toList(),
                    AveragesResponse.of(summary.averages()),
                    summary.alerts().stream().map(AlertResponse::of).toList());
        }
    }

    private static HealthDayController.SleepPayload sleepOf(HealthDay.Sleep sleep) {
        return sleep == null
                ? null
                : new HealthDayController.SleepPayload(
                        sleep.totalMinutes(),
                        sleep.lightMinutes(),
                        sleep.deepMinutes(),
                        sleep.remMinutes(),
                        sleep.awakeMinutes());
    }

    private static HealthDayController.HeartRatePayload heartRateOf(HealthDay.HeartRate heartRate) {
        return heartRate == null
                ? null
                : new HealthDayController.HeartRatePayload(
                        heartRate.average(), heartRate.minimum(), heartRate.maximum(), heartRate.resting());
    }

    @GetMapping(path = "/me/health/summary", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasRole('CLIENT')")
    @Operation(
            operationId = "getMyHealthSummary",
            summary = "O resumo de saúde do cliente no período",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os totais e as médias do período."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período fora de week, month e 12w, com o campo em errors[].",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente, ou o período está fora do plano grátis"
                                + " (título \"Limite do plano grátis\").",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "O token não traz o id de uma conta.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    SummaryResponse mine(
            @AuthenticationPrincipal Jwt jwt,
            @Parameter(description = PERIOD_DESCRIPTION, schema = @Schema(allowableValues = {"week", "month", "12w"}))
                    @RequestParam
                    String period) {
        return SummaryResponse.of(readHealthSummary.mine(jwt.getSubject(), period));
    }

    @GetMapping(path = "/clients/{clientId}/health/summary", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('PERSONAL', 'NUTRITIONIST')")
    @Operation(
            operationId = "getClientHealthSummary",
            summary = "O resumo de saúde de um cliente vinculado, para o profissional",
            description = "Exige o vínculo ativo e o aceite dos dados de saúde ligado para este profissional. O"
                    + " personal recebe tudo; a nutricionista, só passos, calorias ativas e sono, sem o aviso de"
                    + " frequência cardíaca. Cada leitura entra na auditoria, sem o conteúdo.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os totais e as médias do período."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período fora de week, month e 12w, com o campo em errors[].",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é de profissional; o cliente não ligou o aceite para ele (título"
                                + " \"Dados de saúde não liberados\"); ou o cliente está no grátis e o período não é week"
                                + " (título \"Limite do plano grátis\").",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Não há vínculo ativo com o cliente (a resposta não diz se ele existe).",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    SummaryResponse ofClient(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID clientId,
            @Parameter(description = PERIOD_DESCRIPTION, schema = @Schema(allowableValues = {"week", "month", "12w"}))
                    @RequestParam
                    String period) {
        return SummaryResponse.of(readHealthSummary.ofClient(jwt.getSubject(), clientId, period));
    }

    @ExceptionHandler(ReadHealthSummary.InvalidPeriodException.class)
    ProblemDetail invalidPeriod(ReadHealthSummary.InvalidPeriodException exception) {
        ProblemDetail problem =
                ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Um ou mais campos são inválidos.");
        problem.setTitle("Dados inválidos");
        problem.setProperty("errors", List.of(Map.of("field", "period", "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(FreePlanLimitException.class)
    ProblemDetail freePlanLimit(FreePlanLimitException exception) {
        return RuleProblems.of(
                HttpStatus.FORBIDDEN, ProblemReason.FREE_PLAN_LIMIT, "Limite do plano grátis", exception.getMessage());
    }

    @ExceptionHandler(ReadHealthSummary.ConsentNotGrantedException.class)
    ProblemDetail consentNotGranted(ReadHealthSummary.ConsentNotGrantedException exception) {
        return RuleProblems.of(
                HttpStatus.FORBIDDEN,
                ProblemReason.HEALTH_CONSENT_REQUIRED,
                "Dados de saúde não liberados",
                exception.getMessage());
    }

    @ExceptionHandler(ReadHealthSummary.ClientNotFoundException.class)
    ProblemDetail clientNotFound(ReadHealthSummary.ClientNotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Não encontrado");
        return problem;
    }

    @ExceptionHandler(SyncHealthDays.AccountNotFoundException.class)
    ProblemDetail accountNotFound(SyncHealthDays.AccountNotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Não encontrado");
        return problem;
    }
}

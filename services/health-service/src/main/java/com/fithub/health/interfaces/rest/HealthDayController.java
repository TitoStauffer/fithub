package com.fithub.health.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.health.application.SyncHealthDays;
import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDayRules;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Sincronização dos totais diários de saúde pelo app do próprio cliente (DEV-0318, ADR-019, itens 3 e 4). A conta vem
 * sempre do {@code sub} do token. Nenhum valor enviado volta na resposta de erro.
 */
@RestController
@PreAuthorize("hasRole('CLIENT')")
@Tag(name = "Dados de saúde", description = "Os totais diários de saúde que o app lê do celular")
class HealthDayController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final SyncHealthDays syncHealthDays;

    HealthDayController(SyncHealthDays syncHealthDays) {
        this.syncHealthDays = syncHealthDays;
    }

    @Schema(name = "HealthSleep", description = "O sono do dia, em minutos.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // estágio ausente não vira nulo
    record SleepPayload(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, minimum = "0", maximum = "1440")
            Integer totalMinutes,

            @Schema(minimum = "0", maximum = "1440") Integer lightMinutes,
            @Schema(minimum = "0", maximum = "1440") Integer deepMinutes,
            @Schema(minimum = "0", maximum = "1440") Integer remMinutes,
            @Schema(minimum = "0", maximum = "1440") Integer awakeMinutes) {}

    @Schema(
            name = "HealthHeartRate",
            description = "A frequência cardíaca do dia, em bpm, de 20 a 250. Ao menos um valor; mínima ≤ média ≤"
                    + " máxima.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // valor ausente da FC não vira nulo
    record HeartRatePayload(
            @Schema(minimum = "20", maximum = "250") Integer average,
            @Schema(minimum = "20", maximum = "250") Integer minimum,
            @Schema(minimum = "20", maximum = "250") Integer maximum,
            @Schema(minimum = "20", maximum = "250") Integer resting) {}

    @Schema(name = "HealthActivity", description = "Um tipo de atividade no dia, sem repetir o tipo.")
    record ActivityPayload(
            @Schema(
                    requiredMode = Schema.RequiredMode.REQUIRED,
                    pattern = "^[a-z][a-z0-9_]{0,63}$",
                    example = "running")
            String type,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, minimum = "0", maximum = "1440")
            Integer minutes,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED, minimum = "1")
            Integer sessions) {}

    @Schema(
            name = "HealthDay",
            description = "Os totais de um dia, no fuso do aparelho. Cada métrica é opcional: a que vem substitui a"
                    + " guardada, e a ausente fica como estava. As atividades, quando vêm, substituem a lista do dia.")
    @JsonInclude(JsonInclude.Include.NON_NULL) // métrica ausente do dia não vira nulo
    record DayPayload(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            LocalDate date,

            @Schema(minimum = "0", maximum = "200000") Integer steps,

            @Schema(minimum = "0", description = "Em metros.")
            Integer distanceMeters,

            @Schema(minimum = "0", description = "Em kcal.") Integer activeCalories,
            SleepPayload sleep,
            HeartRatePayload heartRate,
            List<ActivityPayload> activities) {

        HealthDay toDomain() {
            return new HealthDay(
                    date,
                    steps,
                    distanceMeters,
                    activeCalories,
                    sleep == null
                            ? null
                            : new HealthDay.Sleep(
                                    sleep.totalMinutes(),
                                    sleep.lightMinutes(),
                                    sleep.deepMinutes(),
                                    sleep.remMinutes(),
                                    sleep.awakeMinutes()),
                    heartRate == null
                            ? null
                            : new HealthDay.HeartRate(
                                    heartRate.average(), heartRate.minimum(), heartRate.maximum(), heartRate.resting()),
                    activities == null
                            ? null
                            : activities.stream()
                                    .map(item -> item == null
                                            ? null
                                            : new HealthDay.Activity(item.type(), item.minutes(), item.sessions()))
                                    .toList());
        }

        static DayPayload of(HealthDay day) {
            HealthDay.Sleep sleep = day.sleep();
            HealthDay.HeartRate heartRate = day.heartRate();
            return new DayPayload(
                    day.date(),
                    day.steps(),
                    day.distanceMeters(),
                    day.activeCalories(),
                    sleep == null
                            ? null
                            : new SleepPayload(
                                    sleep.totalMinutes(),
                                    sleep.lightMinutes(),
                                    sleep.deepMinutes(),
                                    sleep.remMinutes(),
                                    sleep.awakeMinutes()),
                    heartRate == null
                            ? null
                            : new HeartRatePayload(
                                    heartRate.average(), heartRate.minimum(), heartRate.maximum(), heartRate.resting()),
                    day.activities() == null
                            ? null
                            : day.activities().stream()
                                    .map(item -> new ActivityPayload(item.type(), item.minutes(), item.sessions()))
                                    .toList());
        }
    }

    @Schema(name = "HealthDaysRequest", description = "Um lote de 1 a 31 dias, sem dia repetido.")
    record SyncRequest(
            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            List<DayPayload> days) {}

    @PutMapping(path = "/me/health/days", consumes = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(
            operationId = "syncMyHealthDays",
            summary = "Grava os totais diários de saúde do cliente",
            description = "Lote de até 31 dias. Reenviar não duplica. Dia futuro (mais de um dia à frente de São"
                    + " Paulo) ou de antes dos 13 meses guardados é recusado, e um dia inválido recusa o lote inteiro.",
            responses = {
                @ApiResponse(responseCode = "204", description = "Lote gravado.", content = @Content()),
                @ApiResponse(
                        responseCode = "400",
                        description = "Lote fora das regras, com o campo em errors[].",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "O token não traz o id de uma conta.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    void sync(@AuthenticationPrincipal Jwt jwt, @RequestBody SyncRequest request) {
        List<HealthDay> days = request.days() == null
                ? null
                : request.days().stream()
                        .map(day -> day == null ? null : day.toDomain())
                        .toList();
        syncHealthDays.sync(jwt.getSubject(), days);
    }

    @ExceptionHandler(HealthDayRules.InvalidHealthDayException.class)
    ProblemDetail invalid(HealthDayRules.InvalidHealthDayException exception) {
        ProblemDetail problem =
                ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Um ou mais campos são inválidos.");
        problem.setTitle("Dados inválidos");
        problem.setProperty("errors", List.of(Map.of("field", exception.field(), "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(SyncHealthDays.AccountNotFoundException.class)
    ProblemDetail accountNotFound(SyncHealthDays.AccountNotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Não encontrado");
        return problem;
    }
}

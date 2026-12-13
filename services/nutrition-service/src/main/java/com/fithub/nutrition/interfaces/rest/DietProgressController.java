package com.fithub.nutrition.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.nutrition.application.DietProgress;
import com.fithub.nutrition.domain.access.ClientNotFoundException;
import com.fithub.nutrition.domain.access.FreePlanLimitException;
import com.fithub.nutrition.domain.progress.InvalidProgressException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.format.annotation.DateTimeFormat;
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
 * Evolução da dieta para a nutricionista (DEV-0092, FR-57, FR-59): a do paciente vinculado, nos planos dela, e a última
 * atividade de cada paciente. Sem vínculo ativo, 404 (BR-02); o personal não tem rota (BR-03).
 */
@RestController
@PreAuthorize("hasRole('NUTRITIONIST')")
@Tag(name = "Evolução da dieta", description = "Aderência, alternativas, desvios e a última atividade dos pacientes")
class DietProgressController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;
    static final String DAILY_PERIOD =
            "week: os últimos 7 dias; month: os últimos 30; 12w: 12 blocos de 7 dias, o último"
                    + " terminando hoje (São Paulo). No grátis, só week.";

    private final DietProgress progress;

    DietProgressController(DietProgress progress) {
        this.progress = progress;
    }

    @Schema(name = "PatientActivity", description = "A última atividade de um paciente vinculado.")
    record ActivityResponse(
            UUID clientId,

            @JsonInclude(JsonInclude.Include.NON_NULL)
            @Schema(description = "O último registro de refeição nos planos da nutricionista; ausente se não houver.")
            Instant lastActivityAt) {}

    @GetMapping(path = "/clients/{clientId}/progress/nutrition", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "getClientNutritionProgress",
            summary = "A evolução da dieta do paciente vinculado no período (padrão: últimas 4 semanas)",
            responses = {
                @ApiResponse(responseCode = "200", description = "Aderência, alternativas e desvios."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período invertido ou maior que 26 semanas; o campo vem em errors.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é nutricionista.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Sem vínculo ativo com o paciente.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class)))
            })
    DietProgressResponses.ProgressResponse ofClient(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID clientId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return DietProgressResponses.ProgressResponse.of(progress.ofClient(jwt.getSubject(), clientId, from, to));
    }

    @GetMapping(path = "/clients/{clientId}/meal-logs", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listClientMealLogs",
            summary = "Os registros de refeição do paciente vinculado no período, nos planos da nutricionista"
                    + " (padrão: últimas 4 semanas; no máximo 45 dias)",
            responses = {
                @ApiResponse(responseCode = "200", description = "Por dia e pela ordem das refeições."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período invertido ou maior que 45 dias; o campo vem em errors.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é nutricionista.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Sem vínculo ativo com o paciente.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class)))
            })
    List<MyMealLogController.LogResponse> mealLogs(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID clientId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return progress.logsOfClient(jwt.getSubject(), clientId, from, to).stream()
                .map(MyMealLogController.LogResponse::of)
                .toList();
    }

    @GetMapping(path = "/professionals/me/clients/activity", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listPatientNutritionActivity",
            summary = "A última atividade de cada paciente com vínculo ativo, nos planos da nutricionista",
            responses = {
                @ApiResponse(responseCode = "200", description = "Um item por paciente vinculado."),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é nutricionista.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class)))
            })
    List<ActivityResponse> activity(@AuthenticationPrincipal Jwt jwt) {
        return progress.activity(jwt.getSubject()).stream()
                .map(each -> new ActivityResponse(each.clientId(), each.lastActivityAt()))
                .toList();
    }

    @Schema(name = "PatientDietAdherence", description = "A adesão de um paciente vinculado no período.")
    record ClientAdherenceResponse(
            UUID clientId,

            @Schema(description = "Feita vale 1, parcial 0,5.")
            BigDecimal done,

            int prescribed,

            @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "Ausente sem refeição prescrita.")
            BigDecimal percent) {}

    @GetMapping(path = "/professionals/me/clients/adherence", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listPatientDietAdherence",
            summary = "A adesão de cada paciente com vínculo ativo no período, nos planos da nutricionista"
                    + " (padrão: últimas 4 semanas; no máximo 31 dias)",
            responses = {
                @ApiResponse(responseCode = "200", description = "Um item por paciente vinculado."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período invertido ou maior que 31 dias; o campo vem em errors.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é nutricionista.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class)))
            })
    List<ClientAdherenceResponse> adherence(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return progress.adherence(jwt.getSubject(), from, to).stream()
                .map(each -> new ClientAdherenceResponse(
                        each.clientId(),
                        each.adherence().done(),
                        each.adherence().prescribed(),
                        each.adherence().percent()))
                .toList();
    }

    @GetMapping(path = "/clients/{clientId}/progress/nutrition/daily", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "getClientDailyNutrition",
            summary =
                    "A proteína estimada e a adesão à dieta por dia do paciente vinculado, nos planos da nutricionista",
            description = "Exige o vínculo ativo. O personal não tem acesso (BR-03). Cada leitura entra na auditoria,"
                    + " sem os valores.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Um item por dia ou por bloco de 7 dias."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Período fora de week, month e 12w, com o campo em errors[].",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é nutricionista (o personal também recebe 403), ou o cliente está no"
                                + " grátis e o período não é week (título \"Limite do plano grátis\").",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Sem vínculo ativo com o paciente.",
                        content =
                                @Content(
                                        mediaType = PROBLEM,
                                        schema = @Schema(implementation = ClientController.ApiProblem.class)))
            })
    DietProgressResponses.DailyResponse dailyOfClient(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID clientId,
            @Parameter(description = DAILY_PERIOD, schema = @Schema(allowableValues = {"week", "month", "12w"}))
                    @RequestParam
                    String period) {
        return DietProgressResponses.DailyResponse.of(progress.dailyOfClient(jwt.getSubject(), clientId, period));
    }

    @ExceptionHandler(FreePlanLimitException.class)
    ProblemDetail freePlanLimit(FreePlanLimitException exception) {
        return DietProgressResponses.freePlanLimit(exception);
    }

    @ExceptionHandler(InvalidProgressException.class)
    ProblemDetail invalid(InvalidProgressException exception) {
        return DietProgressResponses.invalid(exception);
    }

    @ExceptionHandler(ClientNotFoundException.class)
    ProblemDetail notFound(ClientNotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Não encontrado");
        return problem;
    }
}

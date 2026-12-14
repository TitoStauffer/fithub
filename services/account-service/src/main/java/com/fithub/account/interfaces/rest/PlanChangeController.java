package com.fithub.account.interfaces.rest;

import com.fithub.account.application.ChangePlan;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Troca de plano do profissional da conta autenticada (DEV-0300). */
@RestController
@Tag(name = "Assinatura", description = "Plano e estado da assinatura do profissional")
class PlanChangeController {

    private final ChangePlan changePlan;

    PlanChangeController(ChangePlan changePlan) {
        this.changePlan = changePlan;
    }

    @Schema(name = "PlanChangeRequest")
    record PlanChangeRequest(
            @Schema(
                    description =
                            "O plano novo: START cancela a assinatura no Asaas; PROFESSIONAL ou UNLIMITED trocam o"
                                    + " valor dela.",
                    requiredMode = Schema.RequiredMode.REQUIRED)
            Subscription.Plan plan) {}

    @Schema(name = "PlanChange")
    record PlanChangeResponse(
            @Schema(description = "O plano pedido.") Subscription.Plan plan,

            @Schema(
                    description = "Quando o plano pedido passa a valer: agora ao subir, o fim do período pago ao descer"
                            + " ou ao voltar ao Início.")
            Instant effectiveAt,

            @Schema(
                    description = "Limite de clientes ativos do plano pedido; nulo é sem limite. Com mais clientes"
                            + " ativos que ele, valem as travas de clientes acima do limite (DEV-0246).",
                    nullable = true,
                    minimum = "0")
            Integer maxActiveClients,

            @Schema(description = "Falso quando a assinatura já pagava o plano pedido: nada mudou.")
            boolean changed) {}

    @PutMapping(
            path = "/professionals/me/subscription/plan",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "changeSubscriptionPlan",
            summary = "Troca o plano: subir vale na hora, descer no fim do período pago, o Início cancela no Asaas",
            responses = {
                @ApiResponse(responseCode = "200", description = "A troca, com quando ela vale e o limite novo."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem plano, ou plano inválido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "A conta ainda não tem cadastro de profissional.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "Plano pago sem assinatura no Asaas: a assinatura começa pelo checkout.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    PlanChangeResponse change(@AuthenticationPrincipal Jwt jwt, @RequestBody PlanChangeRequest request) {
        if (request.plan() == null) {
            throw problem(HttpStatus.BAD_REQUEST, "Plano obrigatório", "Informe o plano novo.");
        }
        return switch (changePlan.change(jwt.getSubject(), request.plan())) {
            case ChangePlan.Result.Changed changed ->
                new PlanChangeResponse(
                        changed.plan(),
                        changed.effectiveAt(),
                        changed.maxActiveClients().isPresent()
                                ? changed.maxActiveClients().getAsInt()
                                : null,
                        changed.changed());
            case ChangePlan.Result.NotProfessional ignored ->
                throw problem(
                        HttpStatus.NOT_FOUND,
                        "Cadastro não encontrado",
                        "Esta conta ainda não tem cadastro de profissional.");
            case ChangePlan.Result.NoSubscription ignored ->
                throw conflict(
                        ProblemReason.SUBSCRIPTION_NOT_FOUND,
                        "Sem assinatura",
                        "Ainda não há assinatura no Asaas para trocar. Assine o plano pelo checkout.");
        };
    }

    private static ErrorResponseException problem(HttpStatus status, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        return new ErrorResponseException(status, problem, null);
    }

    /** O 409 de regra de negócio, com o {@code reason} estável (DEV-0347). */
    private static ErrorResponseException conflict(ProblemReason reason, String title, String detail) {
        return new ErrorResponseException(
                HttpStatus.CONFLICT, RuleProblems.of(HttpStatus.CONFLICT, reason, title, detail), null);
    }
}

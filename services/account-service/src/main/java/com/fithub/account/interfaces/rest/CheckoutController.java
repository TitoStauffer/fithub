package com.fithub.account.interfaces.rest;

import com.fithub.account.application.StartCheckout;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Checkout da assinatura mensal no Asaas (DEV-0100), do plano escolhido (DEV-0232), para o profissional autenticado. */
@RestController
@Tag(name = "Assinatura", description = "Plano e estado da assinatura do profissional")
class CheckoutController {

    private final StartCheckout startCheckout;

    CheckoutController(StartCheckout startCheckout) {
        this.startCheckout = startCheckout;
    }

    @Schema(name = "SubscriptionCheckoutRequest")
    record CheckoutRequest(
            @Schema(
                    description = "O plano pago: PROFESSIONAL ou UNLIMITED. START é grátis e responde 400. Sem corpo ou"
                            + " sem plano vale o UNLIMITED, o plano que a tela atual vende até a escolha de plano"
                            + " (DEV-0301).",
                    nullable = true)
            Subscription.Plan plan) {}

    @Schema(name = "SubscriptionCheckout")
    record CheckoutResponse(
            @Schema(description = "Página de pagamento do Asaas, só com cartão de crédito.")
            String checkoutUrl,

            @Schema(description = "Valor mensal do plano.") BigDecimal value,

            @Schema(
                    description =
                            "O plano do checkout. Um checkout ainda aberto é reaproveitado com o plano dele, mesmo"
                                    + " que outro tenha sido pedido.")
            Subscription.Plan plan,

            @Schema(description = "Sempre falso: o preço de lançamento saiu (DEV-0232).", deprecated = true)
            boolean launchPrice) {}

    @PostMapping(path = "/professionals/me/subscription/checkout", produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "startSubscriptionCheckout",
            summary = "Cria o checkout da assinatura mensal do plano escolhido no Asaas e devolve o link de pagamento",
            responses = {
                @ApiResponse(responseCode = "201", description = "O checkout, com o link, o plano e o valor."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Plano inválido, ou o Início, que é grátis.",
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
                        description = "A assinatura já tem período pago valendo, ou já existe assinatura no Asaas.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    CheckoutResponse start(@AuthenticationPrincipal Jwt jwt, @RequestBody(required = false) CheckoutRequest request) {
        Subscription.Plan plan =
                request == null || request.plan() == null ? Subscription.Plan.UNLIMITED : request.plan();
        return switch (startCheckout.start(jwt.getSubject(), plan)) {
            case StartCheckout.Result.Created created ->
                new CheckoutResponse(created.link(), created.value(), created.plan(), false);
            case StartCheckout.Result.FreePlan ignored ->
                throw problem(
                        HttpStatus.BAD_REQUEST,
                        "Plano sem checkout",
                        "O plano Início é grátis e não tem checkout. Escolha o Profissional ou o Ilimitado.");
            case StartCheckout.Result.NotProfessional ignored ->
                throw problem(
                        HttpStatus.NOT_FOUND,
                        "Cadastro não encontrado",
                        "Esta conta ainda não tem cadastro de profissional.");
            case StartCheckout.Result.AlreadyActive ignored ->
                throw conflict(
                        ProblemReason.SUBSCRIPTION_ACTIVE,
                        "Assinatura ativa",
                        "A assinatura já tem período pago valendo.");
            case StartCheckout.Result.AlreadySubscribed ignored ->
                throw conflict(
                        ProblemReason.SUBSCRIPTION_IN_PROGRESS,
                        "Assinatura em andamento",
                        "Já existe uma assinatura no Asaas para esta conta. O cartão é atualizado pela fatura do Asaas.");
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

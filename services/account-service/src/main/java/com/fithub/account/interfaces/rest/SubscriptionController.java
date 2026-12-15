package com.fithub.account.interfaces.rest;

import com.fithub.account.application.MySubscription;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.subscription.Subscription;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.OptionalInt;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** A assinatura do profissional da conta autenticada (DEV-0099). Só existe "a minha": a conta vem do token. */
@RestController
@Tag(name = "Assinatura", description = "Plano e estado da assinatura do profissional")
class SubscriptionController {

    private final MySubscription mySubscription;

    SubscriptionController(MySubscription mySubscription) {
        this.mySubscription = mySubscription;
    }

    @Schema(name = "Subscription")
    record SubscriptionResponse(
            @Schema(
                    description =
                            "O plano em vigor agora (DEV-0230): o pago enquanto o período pago vale, o START depois.")
            Subscription.Plan plan,

            @Schema(description = "ACTIVE com período pago valendo; FREE no plano Início.")
            Subscription.Status status,

            @Schema(description = "Até quando o período pago vale; nulo enquanto nada foi pago.", nullable = true)
            Instant paidUntil,

            @Schema(
                    description = "Limite de clientes ativos do plano em vigor; nulo é sem limite.",
                    nullable = true,
                    minimum = "0")
            Integer maxActiveClients,

            @Schema(
                    description =
                            "Situação do registro no conselho (DEV-0231): sem VERIFIED, o Início não libera clientes"
                                    + " (FR-60); os planos pagos não exigem a conferência.")
            Professional.Situation registration,

            @Schema(
                    description =
                            "A oferta do checkout sem plano escolhido, o Ilimitado. Obsoleto: o preço de cada plano vem"
                                    + " do catálogo (DEV-0232), e a tela de planos (DEV-0301) deixa de usar este campo.",
                    deprecated = true)
            OfferResponse offer,

            @Schema(description = "Os planos, com o preço mensal e o limite de clientes ativos (DEV-0301).")
            List<PlanOptionResponse> plans,

            @Schema(
                    description = "O plano que a assinatura do Asaas cobra (DEV-0301): diferente do plano em vigor"
                            + " quando a descida está agendada para o fim do período; nulo sem assinatura viva,"
                            + " inclusive depois de voltar ao Início.",
                    nullable = true)
            Subscription.Plan billingPlan,

            @Schema(
                    description = "O valor mensal que a assinatura do Asaas cobra hoje (DEV-0361); nulo sem assinatura"
                            + " viva ou com o valor ainda desconhecido (assinatura anterior à DEV-0361, até a próxima"
                            + " cobrança confirmada).",
                    nullable = true)
            BigDecimal billingValue,

            @Schema(
                    description = "O preço que a assinatura passa a cobrar (DEV-0361): o do plano dela no catálogo,"
                            + " quando o admin o mudou. A assinatura passa a ele quando a próxima cobrança confirmar, e"
                            + " a cobrança seguinte vem nele. Nulo sem assinatura viva ou sem mudança de preço.",
                    nullable = true)
            BigDecimal nextBillingValue) {

        static SubscriptionResponse of(MySubscription.View view) {
            Subscription subscription = view.subscription();
            OptionalInt max = view.maxActiveClients();
            return new SubscriptionResponse(
                    view.plan(),
                    view.status(),
                    subscription.paidUntil(),
                    max.isPresent() ? max.getAsInt() : null,
                    view.registration(),
                    // O preço de lançamento saiu (DEV-0232): os campos dele ficam, para a tela atual, sem lançamento.
                    new OfferResponse(view.offerValue(), false, 0, view.offerValue()),
                    view.plans().stream()
                            .map(option -> new PlanOptionResponse(
                                    option.plan(),
                                    option.price(),
                                    option.maxActiveClients().isPresent()
                                            ? option.maxActiveClients().getAsInt()
                                            : null))
                            .toList(),
                    view.billingPlan().orElse(null),
                    view.billingValue().orElse(null),
                    view.nextBillingValue().orElse(null));
        }
    }

    @Schema(name = "PlanOption")
    record PlanOptionResponse(
            Subscription.Plan plan,

            @Schema(description = "Preço mensal; zero no Início.")
            BigDecimal price,

            @Schema(description = "Limite de clientes ativos; nulo é sem limite.", nullable = true, minimum = "0")
            Integer maxActiveClients) {}

    @Schema(name = "SubscriptionOffer")
    record OfferResponse(
            @Schema(description = "Valor mensal do Ilimitado.")
            BigDecimal value,

            @Schema(description = "Sempre falso: o preço de lançamento saiu (DEV-0232).", deprecated = true)
            boolean launchPrice,

            @Schema(description = "Sempre zero: o preço de lançamento saiu (DEV-0232).", deprecated = true)
            int launchMonths,

            @Schema(description = "O mesmo valor mensal do Ilimitado.", deprecated = true)
            BigDecimal regularValue) {}

    @GetMapping(path = "/professionals/me/subscription", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "getMySubscription",
            summary = "Plano e estado da assinatura do profissional da conta autenticada",
            responses = {
                @ApiResponse(responseCode = "200", description = "A assinatura, com o estado agora."),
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
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    SubscriptionResponse mine(@AuthenticationPrincipal Jwt jwt) {
        return mySubscription.of(jwt.getSubject()).map(SubscriptionResponse::of).orElseThrow(() -> {
            ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                    HttpStatus.NOT_FOUND, "Esta conta ainda não tem cadastro de profissional.");
            problem.setTitle("Cadastro não encontrado");
            return new ErrorResponseException(HttpStatus.NOT_FOUND, problem, null);
        });
    }
}

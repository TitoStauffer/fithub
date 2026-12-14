package com.fithub.account.interfaces.rest;

import com.fithub.account.application.CancelPlus;
import com.fithub.account.application.MyPlus;
import com.fithub.account.application.StartPlusCheckout;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.ErrorResponseException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * O Plus do cliente da conta autenticada (DEV-0302, PRD seção 9.2): o estado do Plus pago, o checkout mensal ou anual no
 * Asaas e o cancelamento. Vendido só pela web (DEV-0303): o app não mostra preço nem link.
 */
@RestController
@PreAuthorize("hasRole('CLIENT')")
@Tag(name = "Plus", description = "Plus do cliente: estado, checkout e cancelamento")
class PlusController {

    private final MyPlus myPlus;
    private final StartPlusCheckout startCheckout;
    private final CancelPlus cancelPlus;

    PlusController(MyPlus myPlus, StartPlusCheckout startCheckout, CancelPlus cancelPlus) {
        this.myPlus = myPlus;
        this.startCheckout = startCheckout;
        this.cancelPlus = cancelPlus;
    }

    @Schema(name = "PlusPrice")
    record PlusPrice(
            PlusPlan.Cycle cycle,

            @Schema(description = "Preço da cobrança do ciclo.")
            BigDecimal price) {}

    @Schema(name = "ClientPlus")
    record PlusResponse(
            @Schema(
                    description = "Até quando o Plus está pago, em UTC; nulo se a conta nunca pagou. Depois de um"
                            + " estorno, o instante dele.",
                    nullable = true)
            Instant paidUntil,

            @Schema(description = "Se o Plus pago vale agora.")
            boolean active,

            @Schema(
                    description = "O ciclo da assinatura do Asaas que renova o Plus; nulo sem assinatura ou depois de"
                            + " cancelar, quando o Plus vale só até o paidUntil.",
                    nullable = true)
            PlusPlan.Cycle renewingCycle,

            @Schema(description = "Os preços do Plus, mensal e anual.")
            List<PlusPrice> prices) {}

    @Schema(name = "PlusExport", description = "Tudo o que o FitHub guarda do Plus da conta (NFR-01, LGPD art. 18).")
    record ExportResponse(
            @Schema(description = "Até quando o Plus está pago, em UTC; nulo se a conta nunca pagou.", nullable = true)
            Instant paidUntil,

            @Schema(description = "A última mudança do período pago; nula se a conta nunca pagou.", nullable = true)
            Instant updatedAt,

            @Schema(description = "Os checkouts do Asaas criados para a conta.")
            List<ExportCheckout> checkouts,

            @Schema(description = "As assinaturas do Asaas que os checkouts geraram.")
            List<ExportSubscription> subscriptions,

            @Schema(description = "As cobranças confirmadas das assinaturas.")
            List<ExportPayment> payments) {}

    @Schema(name = "PlusExportCheckout")
    record ExportCheckout(
            @Schema(description = "Id do checkout no Asaas.")
            String id,

            PlusPlan.Cycle cycle,
            BigDecimal value,
            Instant createdAt) {}

    @Schema(name = "PlusExportSubscription")
    record ExportSubscription(
            @Schema(description = "Id da assinatura no Asaas.")
            String id,

            PlusPlan.Cycle cycle,
            Instant linkedAt,

            @Schema(description = "O fim da assinatura; nulo se ela ainda renova.", nullable = true)
            Instant endedAt) {}

    @Schema(name = "PlusExportPayment")
    record ExportPayment(
            @Schema(description = "Id da cobrança no Asaas.")
            String id,

            String subscriptionId,
            BigDecimal value,
            LocalDate dueDate,
            Instant confirmedAt,

            @Schema(description = "O estorno ou o chargeback; nulo se não houve.", nullable = true)
            Instant refundedAt) {}

    @Schema(name = "PlusCheckoutRequest")
    record CheckoutRequest(
            @Schema(description = "O ciclo da cobrança: MONTHLY ou YEARLY.")
            PlusPlan.Cycle cycle) {}

    @Schema(name = "PlusCheckout")
    record CheckoutResponse(
            @Schema(description = "Página de pagamento do Asaas, só com cartão de crédito.")
            String checkoutUrl,

            @Schema(
                    description = "O ciclo do checkout. Um checkout ainda aberto é reaproveitado com o ciclo dele,"
                            + " mesmo que outro tenha sido pedido.")
            PlusPlan.Cycle cycle,

            @Schema(description = "Valor da cobrança do ciclo.")
            BigDecimal value) {}

    @GetMapping(path = "/clients/me/plus", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "getMyPlus",
            summary = "O Plus pago da conta: até quando, se renova e os preços",
            responses = {
                @ApiResponse(responseCode = "200", description = "O estado do Plus pago."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    PlusResponse get(@AuthenticationPrincipal Jwt jwt) {
        return response(myPlus.of(clientId(jwt)));
    }

    @PostMapping(path = "/clients/me/plus/checkout", produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(
            operationId = "startPlusCheckout",
            summary = "Cria o checkout do Plus, mensal ou anual, no Asaas e devolve o link de pagamento",
            responses = {
                @ApiResponse(responseCode = "201", description = "O checkout, com o link, o ciclo e o valor."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem ciclo, ou ciclo inválido.",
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
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "O Plus pago ainda vale, ou já existe assinatura do Plus no Asaas.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    CheckoutResponse checkout(
            @AuthenticationPrincipal Jwt jwt, @RequestBody(required = false) CheckoutRequest request) {
        if (request == null || request.cycle() == null) {
            throw problem(HttpStatus.BAD_REQUEST, "Ciclo obrigatório", "Escolha o Plus mensal ou o anual.");
        }
        return switch (startCheckout.start(clientId(jwt), request.cycle())) {
            case StartPlusCheckout.Result.Created created ->
                new CheckoutResponse(created.link(), created.cycle(), created.value());
            case StartPlusCheckout.Result.AlreadyPaid ignored ->
                throw conflict(ProblemReason.PLUS_ACTIVE, "Plus ativo", "O Plus pago ainda vale para esta conta.");
            case StartPlusCheckout.Result.AlreadySubscribed ignored ->
                throw conflict(
                        ProblemReason.SUBSCRIPTION_IN_PROGRESS,
                        "Assinatura em andamento",
                        "Já existe uma assinatura do Plus no Asaas para esta conta. O cartão é atualizado pela fatura"
                                + " do Asaas.");
        };
    }

    @DeleteMapping(path = "/clients/me/plus/subscription", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "cancelPlus",
            summary = "Cancela a assinatura do Plus no Asaas; o período pago continua valendo",
            responses = {
                @ApiResponse(responseCode = "200", description = "O estado do Plus depois do cancelamento."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "Não há assinatura do Plus para cancelar.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    PlusResponse cancel(@AuthenticationPrincipal Jwt jwt) {
        UUID clientId = clientId(jwt);
        if (!cancelPlus.cancel(clientId)) {
            throw conflict(
                    ProblemReason.SUBSCRIPTION_NOT_FOUND, "Sem assinatura", "Não há assinatura do Plus para cancelar.");
        }
        return response(myPlus.of(clientId));
    }

    @GetMapping(path = "/clients/me/plus/export", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "exportMyPlus",
            summary =
                    "Exporta tudo o que o FitHub guarda do Plus da conta: o período pago, os checkouts, as assinaturas"
                            + " e as cobranças",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os dados do Plus da conta."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    ExportResponse export(@AuthenticationPrincipal Jwt jwt) {
        PlusRecords.Export data = myPlus.export(clientId(jwt));
        return new ExportResponse(
                data.paidUntil(),
                data.updatedAt(),
                data.checkouts().stream()
                        .map(c -> new ExportCheckout(c.id(), c.cycle(), c.value(), c.createdAt()))
                        .toList(),
                data.subscriptions().stream()
                        .map(s -> new ExportSubscription(s.id(), s.cycle(), s.linkedAt(), s.endedAt()))
                        .toList(),
                data.payments().stream()
                        .map(p -> new ExportPayment(
                                p.id(), p.subscriptionId(), p.value(), p.dueDate(), p.confirmedAt(), p.refundedAt()))
                        .toList());
    }

    private static PlusResponse response(MyPlus.View view) {
        return new PlusResponse(
                view.paidUntil().orElse(null),
                view.active(),
                view.renewingCycle().orElse(null),
                List.of(
                        new PlusPrice(PlusPlan.Cycle.MONTHLY, view.plan().monthly()),
                        new PlusPrice(PlusPlan.Cycle.YEARLY, view.plan().yearly())));
    }

    /** O cliente é a conta: o sub do token do Keycloak, que é um UUID. */
    private static UUID clientId(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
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

package com.fithub.account.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.account.application.ReadAccountBilling;
import com.fithub.account.domain.admin.AdminAccounts;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.subscription.Subscription;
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
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A parte do account-service no detalhe da conta do painel de admin (DEV-0330, FR-75, ADR-021): o cadastro de
 * profissional com a assinatura, o Plus pago e as últimas cobranças. A web junta com a parte do client-service (nome,
 * e-mail, papéis, vínculos e último acesso). Nenhum dado de saúde; cada leitura fica auditada.
 */
@RestController
@RequestMapping("/admin/accounts")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Painel de admin: conferência do registro dos profissionais e números do negócio")
class AdminAccountController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ReadAccountBilling readAccountBilling;

    AdminAccountController(ReadAccountBilling readAccountBilling) {
        this.readAccountBilling = readAccountBilling;
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountBilling", description = "Assinatura, Plus e cobranças de uma conta.")
    record BillingResponse(
            @Schema(description = "O cadastro de profissional e a assinatura; ausente se a conta não é profissional.")
            AdminProfessionalPlan professional,

            @Schema(description = "O Plus pago pelo cliente; ausente se ele nunca pagou nem tem assinatura viva.")
            AdminPlus plus,

            @Schema(description = "As últimas cobranças confirmadas (até 10), da mais nova para a mais antiga.")
            List<AdminPayment> payments) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminProfessionalPlan")
    record AdminProfessionalPlan(
            Professional.Type type,

            @Schema(description = "A situação do registro no conselho.")
            Professional.Situation registration,

            @Schema(description = "Quando o cadastro de profissional foi feito.")
            Instant createdAt,

            @Schema(description = "O plano em vigor agora.") Subscription.Plan plan,

            @Schema(description = "ACTIVE com o período pago valendo; FREE no Início.")
            Subscription.Status status,

            @Schema(description = "Até quando vale o período pago; ausente se nada foi pago.")
            Instant paidUntil,

            @Schema(description = "O plano que a assinatura viva do Asaas cobra; ausente sem assinatura viva.")
            Subscription.Plan billingPlan) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminPlus")
    record AdminPlus(
            @Schema(description = "Se o Plus pago vale agora.")
            boolean active,

            @Schema(description = "Até quando o Plus está pago; ausente se nunca foi pago.")
            Instant paidUntil,

            @Schema(description = "O ciclo da assinatura viva do Asaas; ausente sem assinatura ou depois de cancelar.")
            PlusPlan.Cycle renewingCycle) {}

    @Schema(name = "AdminPayment")
    record AdminPayment(
            AdminAccounts.Product product,

            @Schema(description = "Valor cobrado, em reais.")
            BigDecimal value,

            LocalDate dueDate,
            Instant confirmedAt,

            @Schema(description = "CONFIRMED, ou REFUNDED se houve estorno ou chargeback.")
            PaymentStatus status) {}

    enum PaymentStatus {
        CONFIRMED,
        REFUNDED
    }

    @GetMapping(path = "/{accountId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readAdminAccountBilling",
            summary = "Assinatura, Plus e últimas cobranças de uma conta, com a leitura auditada",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description =
                                "A parte do account-service; vazia se a conta não tem cadastro, Plus nem cobrança."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    BillingResponse read(@PathVariable UUID accountId, @AuthenticationPrincipal Jwt jwt) {
        ReadAccountBilling.View view = readAccountBilling.read(accountId, jwt.getSubject());
        return new BillingResponse(
                view.professional()
                        .map(part -> new AdminProfessionalPlan(
                                part.professional().type(),
                                part.professional().situation(),
                                part.professional().createdAt(),
                                part.plan(),
                                part.status(),
                                part.paidUntil().orElse(null),
                                part.billingPlan().orElse(null)))
                        .orElse(null),
                view.plus()
                        .map(plus -> new AdminPlus(
                                plus.active(),
                                plus.paidUntil().orElse(null),
                                plus.renewingCycle().orElse(null)))
                        .orElse(null),
                view.payments().stream()
                        .map(payment -> new AdminPayment(
                                payment.product(),
                                payment.value(),
                                payment.dueDate(),
                                payment.confirmedAt(),
                                payment.refundedAt() == null ? PaymentStatus.CONFIRMED : PaymentStatus.REFUNDED))
                        .toList());
    }
}

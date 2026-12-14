package com.fithub.account.interfaces.rest;

import com.fithub.account.application.ReadBusinessMetrics;
import com.fithub.account.domain.admin.BusinessMetrics;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Números do negócio do account-service para o painel de admin (DEV-0329, FR-75, ADR-021): profissionais, assinaturas
 * por plano e a evolução mensal de contas, assinaturas, receita, conversões e cancelamentos. Só contagens e somas,
 * nunca uma linha de pessoa; a web junta com os números do client-service.
 */
@RestController
@RequestMapping("/admin/metrics")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Painel de admin: conferência do registro dos profissionais e números do negócio")
class AdminMetricsController {

    private final ReadBusinessMetrics readBusinessMetrics;

    AdminMetricsController(ReadBusinessMetrics readBusinessMetrics) {
        this.readBusinessMetrics = readBusinessMetrics;
    }

    @Schema(name = "AdminMetrics")
    record MetricsResponse(
            @Schema(description = "Profissionais cadastrados.")
            long professionals,

            AdminSubscriptions subscriptions,

            @Schema(description = "Os últimos 12 meses do calendário de São Paulo, do mais antigo ao atual (em curso).")
            List<AdminMonth> months) {}

    @Schema(name = "AdminSubscriptions", description = "Assinaturas pelo plano em vigor agora.")
    record AdminSubscriptions(
            @Schema(description = "Profissionais no Início (grátis): sem período pago valendo.")
            long start,

            @Schema(description = "Profissionais no Profissional com o período pago valendo.")
            long professional,

            @Schema(description = "Profissionais no Ilimitado com o período pago valendo.")
            long unlimited,

            @Schema(description = "Clientes com o Plus pago valendo.")
            long plus) {}

    @Schema(name = "AdminMonth", description = "Os números de um mês do calendário de São Paulo.")
    record AdminMonth(
            @Schema(description = "O mês, no formato AAAA-MM.", example = "2026-11")
            String month,

            @Schema(description = "Profissionais cadastrados no mês.")
            long newProfessionals,

            @Schema(description = "Assinaturas (profissional e Plus) que começaram no mês.")
            long newSubscriptions,

            @Schema(description = "Soma das cobranças confirmadas no mês e não estornadas, em reais.")
            BigDecimal revenue,

            @Schema(description = "Profissionais que pagaram pela primeira vez no mês (do Início para um plano pago).")
            long professionalConversions,

            @Schema(description = "Clientes que pagaram o Plus pela primeira vez no mês.")
            long plusConversions,

            @Schema(description = "Assinaturas (profissional e Plus) que terminaram no mês, por qualquer motivo.")
            long cancellations) {

        static AdminMonth of(BusinessMetrics.Month month) {
            return new AdminMonth(
                    month.month().toString(),
                    month.newProfessionals(),
                    month.newSubscriptions(),
                    month.revenue(),
                    month.professionalConversions(),
                    month.plusConversions(),
                    month.cancellations());
        }
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readAccountAdminMetrics",
            summary = "Números do negócio do account-service, só contagens e somas",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os números de agora e dos últimos 12 meses."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    MetricsResponse read() {
        ReadBusinessMetrics.Result result = readBusinessMetrics.read();
        BusinessMetrics.Snapshot snapshot = result.snapshot();
        return new MetricsResponse(
                snapshot.professionals(),
                new AdminSubscriptions(
                        snapshot.startPlan(),
                        snapshot.professionalPlan(),
                        snapshot.unlimitedPlan(),
                        snapshot.plusClients()),
                result.months().stream().map(AdminMonth::of).toList());
    }
}

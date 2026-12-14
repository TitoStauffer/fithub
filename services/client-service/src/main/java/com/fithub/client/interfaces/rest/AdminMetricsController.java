package com.fithub.client.interfaces.rest;

import com.fithub.client.application.ReadBusinessMetrics;
import com.fithub.client.domain.admin.BusinessMetrics;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Números do negócio do client-service para o painel de admin (DEV-0329, FR-75, ADR-021): clientes com conta, clientes
 * e profissionais ativos, vínculos ativos e clientes novos por mês. Só contagens, nunca uma linha de pessoa nem dado de
 * saúde; a web junta com os números do account-service.
 */
@RestController
@RequestMapping("/admin/metrics")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Números do negócio")
class AdminMetricsController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ReadBusinessMetrics readBusinessMetrics;

    AdminMetricsController(ReadBusinessMetrics readBusinessMetrics) {
        this.readBusinessMetrics = readBusinessMetrics;
    }

    @Schema(name = "AdminMetrics")
    record MetricsResponse(
            @Schema(description = "Clientes com conta (com o perfil de cliente).")
            long clients,

            @Schema(description = "Clientes que acessaram o app ou a web a partir de activeSince.")
            long activeClients,

            @Schema(description = "Profissionais que acessaram a web ou o app a partir de activeSince.")
            long activeProfessionals,

            @Schema(
                    description =
                            "Primeiro dia da janela de 30 dias dos ativos (hoje e os 29 anteriores, em São Paulo).")
            LocalDate activeSince,

            AdminActiveLinks activeLinks,

            @Schema(description = "Os últimos 12 meses do calendário de São Paulo, do mais antigo ao atual (em curso).")
            List<AdminMonth> months) {}

    @Schema(name = "AdminActiveLinks", description = "Vínculos ativos agora, dentro da data do acompanhamento.")
    record AdminActiveLinks(long personalTrainer, long nutritionist) {}

    @Schema(name = "AdminMonth", description = "Clientes novos num mês do calendário de São Paulo.")
    record AdminMonth(
            @Schema(description = "O mês, no formato AAAA-MM.", example = "2026-11")
            String month,

            @Schema(description = "Clientes que criaram o perfil no mês.")
            long newClients) {}

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readClientAdminMetrics",
            summary = "Números do negócio do client-service, só contagens",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os números de agora e dos últimos 12 meses."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    MetricsResponse read() {
        ReadBusinessMetrics.Result result = readBusinessMetrics.read();
        BusinessMetrics.Snapshot snapshot = result.snapshot();
        return new MetricsResponse(
                snapshot.clients(),
                snapshot.activeClients(),
                snapshot.activeProfessionals(),
                result.activeSince(),
                new AdminActiveLinks(snapshot.personalTrainerLinks(), snapshot.nutritionistLinks()),
                result.months().stream()
                        .map(month -> new AdminMonth(month.month().toString(), month.newClients()))
                        .toList());
    }
}

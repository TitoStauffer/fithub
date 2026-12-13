package com.fithub.health.interfaces.rest;

import com.fithub.health.application.ExportHealthData;
import com.fithub.health.domain.access.ProfessionalAccessAudit;
import com.fithub.health.domain.consent.HealthConsents;
import com.fithub.health.domain.day.SummaryPeriod;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Exportação dos dados do cliente no health (DEV-0317, NFR-01, LGPD art. 18, II e V). A conta vem sempre do token. */
@RestController
@Tag(name = "Exportação", description = "Exportação dos dados do cliente autenticado")
class HealthExportController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ExportHealthData exportHealthData;

    HealthExportController(ExportHealthData exportHealthData) {
        this.exportHealthData = exportHealthData;
    }

    @Schema(name = "HealthConsentHistoryEntry", description = "Uma mudança do aceite dos dados de saúde.")
    record HistoryEntry(
            UUID linkId,
            UUID professionalId,
            boolean granted,
            @Schema(nullable = true, example = "v1") String termsVersion,

            @Schema(description = "CLIENT: o cliente mudou; LINK_ENDED: o fim do vínculo desligou.")
            HealthConsents.Origin origin,

            Instant occurredAt) {

        static HistoryEntry of(HealthConsents.Change change) {
            return new HistoryEntry(
                    change.linkId(),
                    change.professionalId(),
                    change.granted(),
                    change.termsVersion(),
                    change.origin(),
                    change.occurredAt());
        }
    }

    @Schema(
            name = "HealthExportAccess",
            description = "Uma leitura dos dados de saúde por um profissional, sem o conteúdo lido.")
    record AccessExport(
            UUID professionalId,
            ProfessionalAccessAudit.Resource resource,

            @Schema(description = "O período lido: WEEK, MONTH ou TWELVE_WEEKS.")
            SummaryPeriod period,

            Instant accessedAt) {

        static AccessExport of(ProfessionalAccessAudit.AccessRecord access) {
            return new AccessExport(access.professionalId(), access.resource(), access.period(), access.accessedAt());
        }
    }

    @Schema(name = "HealthExport", description = "Todos os dados que o health tem do cliente.")
    record ExportResponse(
            Instant exportedAt,

            @Schema(description = "O aceite dos dados de saúde de cada vínculo, ativo ou não.")
            List<HealthConsentController.ConsentResponse> consents,

            @Schema(description = "Cada mudança dos aceites, da mais antiga para a mais nova.")
            List<HistoryEntry> consentHistory,

            @Schema(description = "Os totais diários guardados, do dia mais antigo para o mais novo.")
            List<HealthDayController.DayPayload> days,

            @Schema(
                    description =
                            "As leituras dos dados de saúde pelos profissionais, da mais nova para a mais antiga.")
            List<AccessExport> accessLog) {

        static ExportResponse of(ExportHealthData.Export export) {
            return new ExportResponse(
                    export.exportedAt(),
                    export.consents().stream()
                            .map(HealthConsentController.ConsentResponse::of)
                            .toList(),
                    export.consentHistory().stream().map(HistoryEntry::of).toList(),
                    export.days().stream()
                            .map(HealthDayController.DayPayload::of)
                            .toList(),
                    export.accessLog().stream().map(AccessExport::of).toList());
        }
    }

    @GetMapping(path = "/me/export", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasRole('CLIENT')")
    @Operation(
            operationId = "exportMyHealthData",
            summary = "Exporta todos os dados que o health tem do cliente",
            description =
                    "Os aceites dos dados de saúde de cada vínculo, o histórico das mudanças, os totais diários e as leituras"
                            + " pelos profissionais (accessLog), sem o conteúdo. O app junta com a exportação dos outros"
                            + " serviços.",
            responses = {
                @ApiResponse(responseCode = "200", description = "Os dados do cliente."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    ExportResponse export(@AuthenticationPrincipal Jwt jwt) {
        return ExportResponse.of(exportHealthData.mine(jwt.getSubject()));
    }
}

package com.fithub.health.interfaces.rest;

import com.fithub.commons.web.RuleProblems;
import com.fithub.health.application.ManageHealthConsents;
import com.fithub.health.domain.access.ProfessionalType;
import com.fithub.health.domain.consent.HealthConsents;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Aceite dos dados de saúde por profissional vinculado, do cliente autenticado (DEV-0317, FR-68). A conta vem sempre do
 * {@code sub} do token. O nome do profissional não fica no health: o app o junta pelo {@code linkId} com a lista de
 * vínculos do client-service (ADR-019, item 7).
 */
@RestController
@RequestMapping("/me/health/consents")
@PreAuthorize("hasRole('CLIENT')")
@Tag(name = "Aceite dos dados de saúde", description = "O aceite dos dados de saúde de cada profissional vinculado")
class HealthConsentController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ManageHealthConsents manageHealthConsents;

    HealthConsentController(ManageHealthConsents manageHealthConsents) {
        this.manageHealthConsents = manageHealthConsents;
    }

    @Schema(name = "HealthConsent", description = "O aceite dos dados de saúde de um vínculo.")
    record ConsentResponse(
            @Schema(description = "O id do vínculo, o mesmo da lista de vínculos do client-service.")
            UUID linkId,

            UUID professionalId,
            @Schema(nullable = true) ProfessionalType professionalType,

            @Schema(description = "Se o profissional vê os dados de saúde. Todo vínculo novo começa desligado.")
            boolean granted,

            @Schema(nullable = true, description = "Versão do termo do último aceite ligado.", example = "v1")
            String termsVersion,

            @Schema(nullable = true, description = "Quando o aceite mudou pela última vez.")
            Instant changedAt) {

        static ConsentResponse of(HealthConsents.LinkConsent consent) {
            return new ConsentResponse(
                    consent.linkId(),
                    consent.professionalId(),
                    consent.professionalType(),
                    consent.granted(),
                    consent.termsVersion(),
                    consent.changedAt());
        }
    }

    @Schema(name = "HealthConsents", description = "O termo vigente e o aceite de cada vínculo ativo.")
    record ConsentsResponse(String termsVersion, String termsText, List<ConsentResponse> consents) {}

    @Schema(name = "HealthConsentRequest")
    record ConsentRequest(
            @NotNull(message = "Informe se o aceite fica ligado.")
            Boolean granted,

            @Schema(
                    nullable = true,
                    description = "Versão do termo que a tela mostrou; obrigatória para ligar.",
                    example = "v1")
            String termsVersion) {}

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listMyHealthConsents",
            summary = "O termo vigente e o aceite de cada vínculo ativo do cliente",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "O termo e os vínculos ativos (a lista pode ser vazia)."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não tem o papel de cliente.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    ConsentsResponse mine(@AuthenticationPrincipal Jwt jwt) {
        ManageHealthConsents.Overview overview = manageHealthConsents.mine(jwt.getSubject());
        return new ConsentsResponse(
                overview.termsVersion(),
                overview.termsText(),
                overview.links().stream().map(ConsentResponse::of).toList());
    }

    @PutMapping(path = "/{professionalId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "changeMyHealthConsent",
            summary = "Liga ou desliga o aceite dos dados de saúde de um profissional vinculado",
            description = "Não encerra o vínculo. Ligar exige a versão vigente do termo; desligar, não.",
            responses = {
                @ApiResponse(responseCode = "200", description = "O aceite como ficou."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Corpo inválido.",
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
                        description = "Não há vínculo ativo deste cliente com o profissional.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "O termo dos dados de saúde mudou depois que a tela o mostrou.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    ConsentResponse change(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID professionalId,
            @Valid @RequestBody ConsentRequest request) {
        return ConsentResponse.of(manageHealthConsents.change(
                jwt.getSubject(), professionalId, request.granted(), request.termsVersion()));
    }

    @ExceptionHandler(ManageHealthConsents.LinkNotFoundException.class)
    ProblemDetail linkNotFound(ManageHealthConsents.LinkNotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Vínculo não encontrado");
        return problem;
    }

    @ExceptionHandler(ManageHealthConsents.TermsOutdatedException.class)
    ProblemDetail termsOutdated(ManageHealthConsents.TermsOutdatedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.TERMS_OUTDATED, "Termo desatualizado", exception.getMessage());
    }
}

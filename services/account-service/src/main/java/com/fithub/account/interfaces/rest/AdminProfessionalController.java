package com.fithub.account.interfaces.rest;

import com.fithub.account.application.ReviewRegistration;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.Registration;
import com.fithub.commons.web.RuleProblems;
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
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Conferência do registro dos profissionais pelo admin (DEV-0231, FR-60). Só o papel {@code admin} do realm; a fila
 * mostra o que a consulta pública do conselho pede (nome, conselho, número, categoria e UF), sem e-mail.
 */
@RestController
@RequestMapping("/admin/professionals")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Painel de admin: conferência do registro dos profissionais e números do negócio")
class AdminProfessionalController {

    private final ReviewRegistration reviewRegistration;

    AdminProfessionalController(ReviewRegistration reviewRegistration) {
        this.reviewRegistration = reviewRegistration;
    }

    @Schema(name = "AdminProfessional")
    record AdminProfessionalResponse(
            UUID id,
            String name,
            Professional.Type type,
            ProfessionalController.RegistrationView registration,
            Professional.Situation situation,
            Instant createdAt) {

        static AdminProfessionalResponse of(Professional professional) {
            Registration registration = professional.registration();
            return new AdminProfessionalResponse(
                    professional.id(),
                    professional.name(),
                    professional.type(),
                    new ProfessionalController.RegistrationView(
                            registration.council(),
                            registration.number(),
                            registration.category(),
                            registration.state(),
                            registration.display()),
                    professional.situation(),
                    professional.createdAt());
        }
    }

    @Schema(name = "RegistrationReviewRequest")
    record ReviewRequest(
            @Schema(description = "VERIFIED (confere na consulta pública) ou REJECTED (não confere).")
            @NotNull(message = "Informe o resultado da conferência.")
            Professional.ReviewResult situation) {}

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listProfessionalsBySituation",
            summary = "Profissionais com o registro na situação dada (por padrão, os ainda não conferidos)",
            responses = {
                @ApiResponse(responseCode = "200", description = "Do cadastro mais antigo para o mais novo, até 200."),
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
    List<AdminProfessionalResponse> list(@RequestParam(defaultValue = "DECLARED") Professional.Situation situation) {
        return reviewRegistration.list(situation).stream()
                .map(AdminProfessionalResponse::of)
                .toList();
    }

    @PostMapping(
            path = "/{professionalId}/registration",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "reviewProfessionalRegistration",
            summary = "Marca o resultado da conferência do registro na consulta pública do conselho",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "O profissional como ficou; repetir o mesmo resultado não muda nada."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Resultado ausente ou fora de VERIFIED e REJECTED.",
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
                        description = "A conta não é admin.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description =
                                "A conta não é admin, ou é o próprio profissional (ninguém confere o próprio registro).",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Profissional não encontrado.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    AdminProfessionalResponse review(
            @PathVariable UUID professionalId,
            @Valid @RequestBody ReviewRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        return AdminProfessionalResponse.of(
                reviewRegistration.review(professionalId, request.situation(), jwt.getSubject()));
    }

    @ExceptionHandler(ReviewRegistration.SelfReviewException.class)
    ProblemDetail selfReview(ReviewRegistration.SelfReviewException exception) {
        return RuleProblems.of(
                HttpStatus.FORBIDDEN, ProblemReason.SELF_REVIEW, "Autoconferência", exception.getMessage());
    }

    @ExceptionHandler(ReviewRegistration.NotFoundException.class)
    ProblemDetail notFound(ReviewRegistration.NotFoundException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
        problem.setTitle("Profissional não encontrado");
        return problem;
    }
}

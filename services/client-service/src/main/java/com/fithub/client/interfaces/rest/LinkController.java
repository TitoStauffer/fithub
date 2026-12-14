package com.fithub.client.interfaces.rest;

import com.fithub.client.application.AcceptInvitation;
import com.fithub.client.application.AccountContacts;
import com.fithub.client.application.ManageInvitations;
import com.fithub.client.application.ManageLinks;
import com.fithub.client.domain.invitation.InvalidInvitationException;
import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.LinkRuleException;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.profile.ProfileRequiredException;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Vínculos do cliente autenticado (DEV-0036). O aceite cria o vínculo e grava o consentimento; o token e o código
 * vão no corpo, nunca na URL.
 */
@RestController
@RequestMapping("/links")
@PreAuthorize("hasRole('CLIENT')")
@Tag(name = "Vínculos", description = "Vínculos entre cliente e profissional")
class LinkController {

    private final AcceptInvitation acceptInvitation;
    private final ManageLinks manageLinks;
    private final AccountContacts accountContacts;

    LinkController(AcceptInvitation acceptInvitation, ManageLinks manageLinks, AccountContacts accountContacts) {
        this.acceptInvitation = acceptInvitation;
        this.manageLinks = manageLinks;
        this.accountContacts = accountContacts;
    }

    @Schema(name = "AcceptInvitationRequest", description = "Informe o token do link ou o código.")
    record AcceptRequest(
            @Schema(nullable = true) String token,

            @Schema(nullable = true, description = "Código do convite ou código pessoal do profissional.")
            String code,

            @Schema(description = "Consentimento explícito; precisa ser true.")
            Boolean consent,

            @Schema(description = "Versão do termo que a tela mostrou.", example = ConsentTerms.CURRENT_VERSION)
            String termsVersion,

            @Schema(
                    nullable = true,
                    description = "Confirma a troca (DEV-0227): encerra o vínculo atual com outro profissional do mesmo"
                            + " tipo no mesmo passo. Sem ela, esse caso responde 409 com currentProfessionalName.")
            Boolean replaceCurrent,

            @Schema(
                    nullable = true,
                    description = "Se o personal vê as sessões e os recordes de antes do vínculo (DEV-0228)."
                            + " Obrigatório no convite de personal (400 sem ele); ignorado no de nutricionista.")
            Boolean shareTrainingHistory) {}

    @Schema(name = "Link")
    record LinkResponse(
            UUID id,
            UUID professionalId,
            String professionalName,
            ProfessionalType professionalType,

            @Schema(
                    description = "O registro do profissional no conselho foi conferido pelo FitHub (DEV-0268, FR-60):"
                            + " o app mostra o selo. Sem conferência, ou com o registro recusado, é false.")
            boolean professionalRegistrationVerified,

            Set<SharedData> sharedData,
            Instant startedAt,

            @Schema(description = "Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.")
            LocalDate followUpUntil) {}

    @PostMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Aceita um convite (ou o código pessoal do profissional) com consentimento",
            responses = {
                @ApiResponse(
                        responseCode = "201",
                        description = "Vínculo criado e consentimento registrado.",
                        content = @Content(schema = @Schema(implementation = LinkResponse.class))),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem o consentimento explícito.",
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
                        description = "Convite ou código não encontrado.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description =
                                "Já há vínculo ativo do mesmo tipo (sem replaceCurrent, com currentProfessionalName; com o"
                                        + " mesmo profissional, sempre), vínculo consigo mesmo, termo desatualizado ou perfil"
                                        + " ainda não criado.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = CurrentLinkProblem.class))),
                @ApiResponse(
                        responseCode = "410",
                        description = "Convite vencido, já usado ou cancelado.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    ResponseEntity<LinkResponse> accept(@AuthenticationPrincipal Jwt jwt, @RequestBody AcceptRequest request) {
        var result = acceptInvitation.accept(new AcceptInvitation.Command(
                jwt.getSubject(),
                request.token(),
                request.code(),
                request.consent(),
                request.termsVersion(),
                Boolean.TRUE.equals(request.replaceCurrent()),
                request.shareTrainingHistory()));
        // O e-mail do cliente, atualizado no aceite, para o aviso do fim do acompanhamento (DEV-0244).
        accountContacts.remember(jwt.getSubject(), jwt.getClaimAsString("email"));
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new LinkResponse(
                        result.link().id(),
                        result.professional().id(),
                        result.professional().name(),
                        result.professional().type(),
                        result.professional().registrationVerified(),
                        ConsentTerms.SCOPE,
                        result.link().startedAt(),
                        result.link().followUpUntil()));
    }

    @Schema(name = "ClientLink", description = "Vínculo visto pelo cliente.")
    record ClientLinkResponse(
            UUID id,
            UUID professionalId,
            String professionalName,
            ProfessionalType professionalType,

            @Schema(
                    description = "O registro do profissional no conselho foi conferido pelo FitHub (DEV-0268, FR-60):"
                            + " o app mostra o selo. Sem conferência, ou com o registro recusado, é false.")
            boolean professionalRegistrationVerified,

            Link.Status status,
            Instant startedAt,
            @Schema(nullable = true) Instant endedAt,
            @Schema(nullable = true) Link.Party endedBy,

            @Schema(
                    description = "Versão do último termo de consentimento aceito no vínculo.",
                    example = ConsentTerms.CURRENT_VERSION)
            String consentVersion,

            @Schema(
                    description = "Vínculo ativo com termo aceito numa versão anterior: o cliente precisa aceitar o"
                            + " termo vigente (POST /links/{id}/consent).")
            boolean consentOutdated,

            @Schema(description = "Último dia do acompanhamento (DEV-0224), no calendário de America/Sao_Paulo.")
            LocalDate followUpUntil,

            @Schema(
                    description = "Vínculo ativo com a data do acompanhamento vencida: o profissional está sem acesso"
                            + " até renovar.")
            boolean expired) {

        static ClientLinkResponse of(LinkRepository.WithProfessional view, LocalDate today) {
            Link link = view.link();
            String consentVersion = view.consentVersion();
            return new ClientLinkResponse(
                    link.id(),
                    link.professionalId(),
                    view.professionalName(),
                    link.type(),
                    view.professionalRegistrationVerified(),
                    link.status(),
                    link.startedAt(),
                    link.endedAt(),
                    link.endedBy(),
                    consentVersion,
                    link.status() == Link.Status.ACTIVE && !ConsentTerms.isCurrent(consentVersion),
                    link.followUpUntil(),
                    link.stateOn(today) == Link.State.EXPIRED);
        }
    }

    @Schema(name = "RenewConsentRequest", description = "Novo aceite do termo vigente num vínculo ativo.")
    record RenewConsentRequest(
            @Schema(description = "Consentimento explícito; precisa ser true.")
            Boolean consent,

            @Schema(description = "Versão do termo que a tela mostrou.", example = ConsentTerms.CURRENT_VERSION)
            String termsVersion) {}

    @Schema(name = "LinkConsent", description = "Versão do termo que passou a valer no vínculo.")
    record LinkConsentResponse(UUID id, String consentVersion) {}

    @Schema(name = "LinkStatus", description = "Situação do vínculo depois do encerramento.")
    record EndedResponse(
            UUID id,
            Link.Status status,
            @Schema(nullable = true) Instant endedAt,
            @Schema(nullable = true) Link.Party endedBy) {}

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Vínculos do cliente autenticado, ativos e encerrados",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "Vínculos do cliente, do mais novo para o mais antigo."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    List<ClientLinkResponse> mine(@AuthenticationPrincipal Jwt jwt) {
        LocalDate today = manageLinks.today();
        return manageLinks.listMine(jwt.getSubject()).stream()
                .map(view -> ClientLinkResponse.of(view, today))
                .toList();
    }

    @PostMapping(path = "/{id}/end", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Encerra o vínculo (pelo cliente ou pelo profissional que é parte dele)",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "Vínculo encerrado (ou já estava; vale o primeiro encerramento)."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Vínculo não encontrado, ou a conta não é parte dele.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    EndedResponse end(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        Link link = manageLinks.end(jwt.getSubject(), id);
        return new EndedResponse(link.id(), link.status(), link.endedAt(), link.endedBy());
    }

    @PostMapping(path = "/{id}/consent", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Aceita o termo de consentimento vigente num vínculo ativo (DEV-0160)",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "Termo vigente aceito (ou já estava; aceitar de novo não muda nada)."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Consentimento não confirmado.",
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
                        description = "Vínculo não encontrado, ou a conta não é o cliente dele.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "O termo mudou depois que a tela o mostrou, ou o vínculo foi encerrado.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    LinkConsentResponse renewConsent(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestBody RenewConsentRequest request) {
        String version = manageLinks.renewConsent(jwt.getSubject(), id, request.consent(), request.termsVersion());
        return new LinkConsentResponse(id, version);
    }

    @Schema(name = "FollowUpRequest", description = "Data nova do acompanhamento.")
    record FollowUpRequest(
            @Schema(
                    description = "Último dia do acompanhamento, de hoje até 12 meses à frente (America/Sao_Paulo).",
                    example = "2027-02-28")
            LocalDate followUpUntil) {}

    @Schema(name = "LinkFollowUp", description = "Data do acompanhamento que passou a valer no vínculo.")
    record FollowUpResponse(UUID id, LocalDate followUpUntil) {}

    @PutMapping(path = "/{id}/follow-up", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "O profissional muda a data do acompanhamento, inclusive de um vínculo vencido há até 30 dias",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "Data gravada; o acesso do profissional vale até ela."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Data ausente, no passado ou a mais de 12 meses.",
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
                        description = "Conta sem o papel exigido pela API de vínculos.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "Vínculo não encontrado, ou a conta não é o profissional dele.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "Vínculo encerrado ou vencido há mais de 30 dias: só um convite novo.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    FollowUpResponse renewFollowUp(
            @AuthenticationPrincipal Jwt jwt, @PathVariable UUID id, @RequestBody FollowUpRequest request) {
        Link link = manageLinks.renewFollowUp(jwt.getSubject(), id, request.followUpUntil());
        return new FollowUpResponse(link.id(), link.followUpUntil());
    }

    @ExceptionHandler(Link.RenewalClosedException.class)
    ProblemDetail renewalClosed(Link.RenewalClosedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.LINK_RENEWAL_CLOSED,
                "Vínculo sem renovação",
                exception.getMessage());
    }

    @ExceptionHandler(Link.InvalidFollowUpException.class)
    ProblemDetail invalidFollowUp(Link.InvalidFollowUpException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty("errors", List.of(Map.of("field", "followUpUntil", "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(ManageLinks.EndedLinkException.class)
    ProblemDetail endedLink(ManageLinks.EndedLinkException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.LINK_ENDED, "Vínculo encerrado", exception.getMessage());
    }

    @ExceptionHandler(ManageLinks.NotFoundException.class)
    ProblemDetail linkNotFound(ManageLinks.NotFoundException exception) {
        return InvitationController.problem(HttpStatus.NOT_FOUND, "Vínculo não encontrado", exception.getMessage());
    }

    @ExceptionHandler(InvalidInvitationException.class)
    ProblemDetail invalid(InvalidInvitationException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty("errors", List.of(Map.of("field", exception.field(), "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(ManageInvitations.NotFoundException.class)
    ProblemDetail notFound(ManageInvitations.NotFoundException exception) {
        return InvitationController.problem(HttpStatus.NOT_FOUND, "Convite não encontrado", exception.getMessage());
    }

    @ExceptionHandler(ManageInvitations.GoneException.class)
    ProblemDetail gone(ManageInvitations.GoneException exception) {
        return RuleProblems.of(
                HttpStatus.GONE, ProblemReason.INVITATION_EXPIRED, "Convite sem validade", exception.getMessage());
    }

    @ExceptionHandler(AcceptInvitation.CurrentLinkException.class)
    ProblemDetail currentLink(AcceptInvitation.CurrentLinkException exception) {
        ProblemDetail problem = RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.CURRENT_LINK_EXISTS,
                "Vínculo não permitido",
                exception.getMessage());
        // Só o nome, para a tela oferecer a troca (DEV-0227); nada do vínculo nem do cliente.
        problem.setProperty("currentProfessionalName", exception.currentProfessionalName());
        return problem;
    }

    @ExceptionHandler(LinkRuleException.class)
    ProblemDetail rule(LinkRuleException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.LINK_NOT_ALLOWED, "Vínculo não permitido", exception.getMessage());
    }

    @ExceptionHandler(AcceptInvitation.TermsOutdatedException.class)
    ProblemDetail terms(AcceptInvitation.TermsOutdatedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.TERMS_OUTDATED, "Termo desatualizado", exception.getMessage());
    }

    @ExceptionHandler(ProfileRequiredException.class)
    ProblemDetail profileRequired(ProfileRequiredException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.PROFILE_REQUIRED, "Perfil ainda não criado", exception.getMessage());
    }
}

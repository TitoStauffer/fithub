package com.fithub.client.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.client.application.ManageInvitations;
import com.fithub.client.application.ManagePlusCourtesy;
import com.fithub.client.application.ReadAdminAccounts;
import com.fithub.client.domain.admin.AdminAccounts;
import com.fithub.client.domain.invitation.InvalidInvitationException;
import com.fithub.client.domain.invitation.Invitation;
import com.fithub.client.domain.invitation.InvitationStateException;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PlusCourtesy;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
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
import org.springframework.web.bind.annotation.RestController;

/**
 * Busca de contas, a parte do client-service no detalhe da conta (DEV-0330, FR-75) e a lista filtrável (DEV-0354,
 * FR-76), para o painel de admin (ADR-021): nome, e-mail, papéis, vínculos, o plano e o último acesso. A web junta com a
 * parte do account-service (assinatura, Plus pago e cobranças). Nenhum dado de saúde nem do perfil além do nome; cada
 * conta vista e cada página da lista ficam auditadas. A busca vai no corpo de um POST para o e-mail e o nome não ficarem
 * na URL (logs de acesso e histórico); a lista também, como a busca. Pelo detalhe, o admin concede e encerra o Plus de
 * cortesia do cliente (DEV-0333), com o motivo, sem cobrança, e reenvia o convite pendente do profissional (DEV-0364),
 * também com o motivo.
 */
@RestController
@RequestMapping("/admin/accounts")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Números do negócio")
class AdminAccountController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ReadAdminAccounts readAdminAccounts;
    private final ManagePlusCourtesy managePlusCourtesy;
    private final ManageInvitations manageInvitations;
    private final Clock clock;

    AdminAccountController(
            ReadAdminAccounts readAdminAccounts,
            ManagePlusCourtesy managePlusCourtesy,
            ManageInvitations manageInvitations,
            Clock clock) {
        this.readAdminAccounts = readAdminAccounts;
        this.managePlusCourtesy = managePlusCourtesy;
        this.manageInvitations = manageInvitations;
        this.clock = clock;
    }

    @Schema(name = "AdminAccountSearchRequest")
    record SearchRequest(
            @Schema(
                    description =
                            "O e-mail completo (com @, sem diferenciar maiúsculas) ou pelo menos 2 letras do nome.",
                    maxLength = ReadAdminAccounts.MAX_QUERY_LENGTH)
            String query) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountSummary", description = "Uma conta no resultado da busca.")
    record SummaryResponse(
            UUID id,

            @Schema(description = "O nome do perfil de cliente ou do profissional; ausente se só há o e-mail.")
            String name,

            @Schema(description = "Ausente se o serviço ainda não guardou o e-mail da conta.")
            String email,

            @Schema(description = "Se a conta tem o perfil de cliente.")
            boolean client,

            @Schema(description = "O tipo do profissional; ausente se a conta não é profissional.")
            ProfessionalType professionalType) {

        static SummaryResponse of(AdminAccounts.Summary summary) {
            return new SummaryResponse(
                    summary.id(), summary.name(), summary.email(), summary.client(), summary.professionalType());
        }
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccount", description = "Nome, e-mail, papéis, vínculos e último acesso de uma conta.")
    record AccountResponse(
            UUID id,

            @Schema(description = "O nome do perfil de cliente ou do profissional; ausente se só há o e-mail.")
            String name,

            @Schema(description = "Ausente se o serviço ainda não guardou o e-mail da conta.")
            String email,

            @Schema(description = "O lado cliente da conta; ausente se ela não tem o perfil de cliente.")
            AdminAccountClient client,

            @Schema(description = "O lado profissional da conta; ausente se ela não é profissional.")
            AdminAccountProfessional professional,

            @Schema(description = "Os vínculos, como cliente e como profissional, do mais novo para o mais antigo.")
            List<AdminAccountLink> links) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountClient")
    record AdminAccountClient(
            @Schema(description = "Quando o perfil de cliente foi criado.")
            Instant createdAt,

            @Schema(description = "O dia do último acesso como cliente (São Paulo); ausente se nunca foi registrado.")
            LocalDate lastAccessOn,

            @Schema(description = "O plano do cliente agora.")
            ClientEntitlement.Plan plan,

            @Schema(description = "Por que o cliente tem o Plus; ausente no grátis.")
            ClientEntitlement.Reason plusReason,

            @Schema(description = "A última cortesia do cliente (DEV-0333), valendo ou não; ausente se nunca teve.")
            AdminPlusCourtesy plusCourtesy) {}

    @JsonInclude(JsonInclude.Include.NON_NULL) // cortesia sem encerramento não manda nulos
    @Schema(name = "AdminPlusCourtesy", description = "O Plus de cortesia do cliente, concedido pelo admin (DEV-0333).")
    record AdminPlusCourtesy(
            @Schema(description = "O último dia da cortesia, no calendário de São Paulo.")
            LocalDate until,

            @Schema(description = "O motivo da concessão, escrito pelo admin.")
            String reason,

            @Schema(description = "Quando a cortesia foi concedida.")
            Instant grantedAt,

            @Schema(description = "Quando foi encerrada antes da data; ausente se não foi.")
            Instant endedAt,

            @Schema(description = "O motivo do encerramento; ausente se não foi encerrada.")
            String endReason,

            @Schema(description = "Se a cortesia vale agora.")
            boolean active) {

        static AdminPlusCourtesy of(PlusCourtesy courtesy, Instant now) {
            return new AdminPlusCourtesy(
                    courtesy.untilOn(),
                    courtesy.reason(),
                    courtesy.grantedAt(),
                    courtesy.endedAt(),
                    courtesy.endReason(),
                    courtesy.activeAt(now));
        }
    }

    @Schema(name = "AdminPlusCourtesyRequest")
    record CourtesyRequest(
            @Schema(
                    description = "O último dia da cortesia (São Paulo): de hoje até 12 meses a partir de hoje.",
                    requiredMode = Schema.RequiredMode.REQUIRED)
            LocalDate until,

            @Schema(
                    description = "O motivo, sem dado de saúde; o cliente o vê na exportação dos dados dele.",
                    maxLength = PlusCourtesy.MAX_REASON_LENGTH,
                    requiredMode = Schema.RequiredMode.REQUIRED)
            String reason) {}

    @Schema(name = "AdminPlusCourtesyEndRequest")
    record CourtesyEndRequest(
            @Schema(
                    description = "O motivo do encerramento, sem dado de saúde.",
                    maxLength = PlusCourtesy.MAX_REASON_LENGTH,
                    requiredMode = Schema.RequiredMode.REQUIRED)
            String reason) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountProfessional")
    record AdminAccountProfessional(
            ProfessionalType type,

            @Schema(description = "Quando o cadastro de profissional chegou ao serviço.")
            Instant registeredAt,

            @Schema(description = "O dia do último acesso como profissional; ausente se nunca foi registrado.")
            LocalDate lastAccessOn,

            @Schema(
                    description = "Os convites por e-mail ainda pendentes e dentro da validade (DEV-0364), do mais novo"
                            + " para o mais antigo; o admin pode reenviá-los.")
            List<AdminPendingInvitation> pendingInvitations) {}

    @Schema(name = "AdminPendingInvitation", description = "Um convite por e-mail pendente do profissional (DEV-0364).")
    record AdminPendingInvitation(
            UUID id,

            @Schema(description = "O e-mail do convidado.") String email,

            @Schema(description = "Quando o profissional criou o convite.")
            Instant createdAt,

            @Schema(description = "Até quando o link e o código do convite valem.")
            Instant expiresAt) {

        static AdminPendingInvitation of(Invitation invitation) {
            return new AdminPendingInvitation(
                    invitation.id(), invitation.email(), invitation.createdAt(), invitation.expiresAt());
        }
    }

    @Schema(name = "AdminInvitationResendRequest")
    record ResendRequest(
            @Schema(
                    description = "O motivo do reenvio, sem dado de saúde.",
                    maxLength = ManageInvitations.MAX_RESEND_REASON_LENGTH,
                    requiredMode = Schema.RequiredMode.REQUIRED)
            String reason) {}

    @Schema(
            name = "AdminInvitationResent",
            description = "O convite reenviado, com o link e o código novos (DEV-0364).")
    record ResentResponse(
            @Schema(description = "O mesmo convite, com a validade nova.")
            AdminPendingInvitation invitation,

            @Schema(description = "Se o e-mail saiu; sem ele, o link anterior já não vale e o admin reenvia depois.")
            boolean emailSent) {}

    /** De que lado do vínculo a conta está. */
    enum LinkSide {
        CLIENT,
        PROFESSIONAL
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountLink")
    record AdminAccountLink(
            UUID id,

            @Schema(description = "CLIENT se a conta é o cliente do vínculo; PROFESSIONAL se é o profissional.")
            LinkSide side,

            @Schema(description = "A outra parte do vínculo.")
            UUID otherPartyId,

            @Schema(description = "O nome da outra parte; ausente se o cliente não tem mais o perfil.")
            String otherPartyName,

            ProfessionalType professionalType,
            Instant startedAt,

            @Schema(description = "O último dia do acompanhamento.")
            LocalDate followUpUntil,

            @Schema(description = "ACTIVE, EXPIRED (passou da data do acompanhamento) ou ENDED, no dia da leitura.")
            Link.State state,

            @Schema(description = "Quando foi encerrado; ausente se não foi.")
            Instant endedAt) {

        static AdminAccountLink of(LinkRepository.WithOtherParty entry, UUID accountId, LocalDate today) {
            Link link = entry.link();
            boolean asClient = link.clientId().equals(accountId);
            return new AdminAccountLink(
                    link.id(),
                    asClient ? LinkSide.CLIENT : LinkSide.PROFESSIONAL,
                    asClient ? link.professionalId() : link.clientId(),
                    entry.otherPartyName(),
                    link.type(),
                    link.startedAt(),
                    link.followUpUntil(),
                    link.stateOn(today),
                    link.endedAt());
        }
    }

    @Schema(name = "AdminAccountListRequest", description = "Os filtros da lista; o filtro ausente é \"qualquer\".")
    record ListRequest(
            @Schema(description = "CLIENT (tem o perfil de cliente) ou PROFESSIONAL (tem o cadastro de profissional).")
            AdminAccounts.AccountType type,

            @Schema(
                    description = "FREE, PLUS (o Plus do cliente) ou PAID (o plano pago do profissional). Com o tipo,"
                            + " o plano daquele lado; sem o tipo, FREE é a conta sem o Plus e sem o plano pago.")
            AdminAccounts.PlanFilter plan,

            @Schema(
                    description =
                            "Se acessou hoje ou nos 29 dias anteriores (São Paulo), como cliente ou profissional.")
            Boolean active,

            @Schema(
                    description = "CREATED_AT (padrão; da mais nova), LAST_ACCESS (do acesso mais recente) ou"
                            + " PAID_UNTIL (do fim do período pago mais próximo; quem nunca pagou no fim).")
            AdminAccounts.Sort sort,

            @Schema(description = "A página, a partir de 0 (padrão).", minimum = "0")
            Integer page) {}

    @Schema(name = "AdminAccountList", description = "Uma página da lista de contas, com até 50.")
    record ListResponse(
            List<AdminListedAccount> accounts,
            int page,
            @Schema(description = "O tamanho da página.") int pageSize,

            @Schema(description = "Se há outra página depois desta.")
            boolean hasNext) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminListedAccount", description = "Uma conta da lista.")
    record AdminListedAccount(
            UUID id,

            @Schema(description = "O nome do perfil de cliente ou do profissional.")
            String name,

            @Schema(description = "Ausente se o serviço ainda não guardou o e-mail da conta.")
            String email,

            @Schema(description = "A criação mais antiga entre o perfil de cliente e o cadastro de profissional.")
            Instant createdAt,

            @Schema(description = "O dia do acesso mais recente, como cliente ou profissional; ausente se nunca houve.")
            LocalDate lastAccessOn,

            @Schema(description = "O lado cliente; ausente se a conta não tem o perfil de cliente.")
            AdminListedClient client,

            @Schema(description = "O lado profissional; ausente se a conta não é profissional.")
            AdminListedProfessional professional) {

        static AdminListedAccount of(AdminAccounts.Listed listed) {
            return new AdminListedAccount(
                    listed.id(),
                    listed.name(),
                    listed.email(),
                    listed.createdAt(),
                    listed.lastAccessOn(),
                    listed.clientPlan() == null ? null : new AdminListedClient(listed.clientPlan()),
                    listed.professionalType() == null
                            ? null
                            : new AdminListedProfessional(listed.professionalType(), listed.professionalPaid()));
        }
    }

    @Schema(name = "AdminListedClient")
    record AdminListedClient(
            @Schema(description = "O plano do cliente agora: o Plus pelo vínculo, nos 30 dias depois dele ou pago.")
            ClientEntitlement.Plan plan) {}

    @Schema(name = "AdminListedProfessional")
    record AdminListedProfessional(
            ProfessionalType type,

            @Schema(description = "Se o período pago vale agora; o plano exato vem do account-service.")
            boolean paid) {}

    @PostMapping(
            path = "/list",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "listAdminAccounts",
            summary = "Lista as contas com filtros de tipo, plano e ativo, 50 por página, com a página auditada",
            responses = {
                @ApiResponse(responseCode = "200", description = "Uma página da lista, com até 50 contas."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Filtro fora dos valores aceitos ou página negativa.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    ListResponse list(@RequestBody ListRequest request, @AuthenticationPrincipal Jwt jwt) {
        AdminAccounts.ListFilter filter = new AdminAccounts.ListFilter(
                request.type(),
                request.plan(),
                request.active(),
                request.sort() == null ? AdminAccounts.Sort.CREATED_AT : request.sort());
        ReadAdminAccounts.Page page =
                readAdminAccounts.list(jwt.getSubject(), filter, request.page() == null ? 0 : request.page());
        return new ListResponse(
                page.accounts().stream().map(AdminListedAccount::of).toList(),
                page.page(),
                ReadAdminAccounts.PAGE_SIZE,
                page.hasNext());
    }

    @PostMapping(
            path = "/search",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "searchAdminAccounts",
            summary = "Busca contas por e-mail exato ou trecho do nome (até 20), com cada conta achada auditada",
            responses = {
                @ApiResponse(responseCode = "200", description = "As contas achadas, em ordem de nome; até 20."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Termo vazio, com menos de 2 letras de nome ou com mais de 320 caracteres.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    List<SummaryResponse> search(@RequestBody SearchRequest request, @AuthenticationPrincipal Jwt jwt) {
        return readAdminAccounts.search(jwt.getSubject(), request.query()).stream()
                .map(SummaryResponse::of)
                .toList();
    }

    @GetMapping(path = "/{accountId}", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readAdminAccount",
            summary = "Nome, e-mail, papéis, vínculos e último acesso de uma conta, com a leitura auditada",
            responses = {
                @ApiResponse(responseCode = "200", description = "A parte do client-service no detalhe da conta."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "O serviço não conhece a conta: sem perfil, sem cadastro de profissional e sem"
                                + " e-mail.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    AccountResponse read(@PathVariable UUID accountId, @AuthenticationPrincipal Jwt jwt) {
        ReadAdminAccounts.Detail detail = readAdminAccounts.read(jwt.getSubject(), accountId);
        AdminAccounts.Account account = detail.account();
        AdminAccountClient client = detail.plan()
                .map(plan -> new AdminAccountClient(
                        account.clientSince(),
                        account.clientLastAccess(),
                        plan.plan(),
                        plan.reason().orElse(null),
                        detail.courtesy()
                                .map(courtesy -> AdminPlusCourtesy.of(courtesy, clock.instant()))
                                .orElse(null)))
                .orElse(null);
        AdminAccountProfessional professional = account.professionalType() == null
                ? null
                : new AdminAccountProfessional(
                        account.professionalType(),
                        account.professionalSince(),
                        account.professionalLastAccess(),
                        detail.pendingInvitations().stream()
                                .map(AdminPendingInvitation::of)
                                .toList());
        return new AccountResponse(
                account.id(),
                account.name(),
                account.email(),
                client,
                professional,
                detail.links().stream()
                        .map(entry -> AdminAccountLink.of(entry, accountId, detail.today()))
                        .toList());
    }

    @PostMapping(
            path = "/{accountId}/plus-courtesy",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "grantAdminPlusCourtesy",
            summary =
                    "Concede ao cliente o Plus de cortesia até uma data, com o motivo, sem cobrança; troca a anterior",
            responses = {
                @ApiResponse(responseCode = "200", description = "A cortesia concedida."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem data, data passada ou além de 12 meses, ou motivo vazio ou com mais de 200"
                                + " caracteres.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "A conta não tem o perfil de cliente (PROFILE_REQUIRED): só profissional,"
                                + " excluída ou desconhecida.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    AdminPlusCourtesy grantCourtesy(
            @PathVariable UUID accountId, @RequestBody CourtesyRequest request, @AuthenticationPrincipal Jwt jwt) {
        PlusCourtesy courtesy =
                managePlusCourtesy.grant(jwt.getSubject(), accountId, request.until(), request.reason());
        return AdminPlusCourtesy.of(courtesy, clock.instant());
    }

    @PostMapping(
            path = "/{accountId}/plus-courtesy/end",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "endAdminPlusCourtesy",
            summary = "Encerra agora o Plus de cortesia do cliente, com o motivo; o Plus pago, se ainda vale, continua",
            responses = {
                @ApiResponse(responseCode = "200", description = "A cortesia encerrada."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Motivo vazio ou com mais de 200 caracteres.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "A conta não tem cortesia valendo (PLUS_COURTESY_NOT_ACTIVE).",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    AdminPlusCourtesy endCourtesy(
            @PathVariable UUID accountId, @RequestBody CourtesyEndRequest request, @AuthenticationPrincipal Jwt jwt) {
        PlusCourtesy courtesy = managePlusCourtesy.end(jwt.getSubject(), accountId, request.reason());
        return AdminPlusCourtesy.of(courtesy, clock.instant());
    }

    @PostMapping(
            path = "/{accountId}/invitations/{invitationId}/resend",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "resendAdminInvitation",
            summary =
                    "Reenvia por e-mail o convite pendente do profissional, com o motivo: o mesmo convite ganha link e"
                            + " código novos e mais 7 dias, e o link anterior deixa de valer",
            responses = {
                @ApiResponse(responseCode = "200", description = "O convite reenviado."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Motivo vazio ou com mais de 200 caracteres.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "404",
                        description = "O convite não existe, é de outro profissional ou não tem e-mail.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "O convite foi aceito, venceu ou foi cancelado (INVITATION_NOT_PENDING).",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    ResentResponse resendInvitation(
            @PathVariable UUID accountId,
            @PathVariable UUID invitationId,
            @RequestBody ResendRequest request,
            @AuthenticationPrincipal Jwt jwt) {
        ManageInvitations.Resent resent =
                manageInvitations.resendByAdmin(jwt.getSubject(), accountId, invitationId, request.reason());
        return new ResentResponse(AdminPendingInvitation.of(resent.invitation()), resent.emailSent());
    }

    @ExceptionHandler(InvalidInvitationException.class)
    ProblemDetail invalidResend(InvalidInvitationException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty("errors", List.of(Map.of("field", exception.field(), "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(InvitationStateException.class)
    ProblemDetail invitationNotPending(InvitationStateException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.INVITATION_NOT_PENDING,
                "Convite não pendente",
                exception.getMessage());
    }

    @ExceptionHandler(ManageInvitations.NotFoundException.class)
    ProblemDetail invitationNotFound(ManageInvitations.NotFoundException exception) {
        return InvitationController.problem(HttpStatus.NOT_FOUND, "Convite não encontrado", exception.getMessage());
    }

    @ExceptionHandler(PlusCourtesy.InvalidCourtesyException.class)
    ProblemDetail invalidCourtesy(PlusCourtesy.InvalidCourtesyException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty(
                "errors",
                exception.errors().stream()
                        .map(error -> Map.of("field", error.field(), "message", error.message()))
                        .toList());
        return problem;
    }

    @ExceptionHandler(ManagePlusCourtesy.NotAClientException.class)
    ProblemDetail notAClient(ManagePlusCourtesy.NotAClientException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.PROFILE_REQUIRED,
                "Conta sem perfil de cliente",
                exception.getMessage());
    }

    @ExceptionHandler(ManagePlusCourtesy.NotActiveException.class)
    ProblemDetail notActive(ManagePlusCourtesy.NotActiveException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.PLUS_COURTESY_NOT_ACTIVE,
                "Sem cortesia valendo",
                exception.getMessage());
    }

    @ExceptionHandler(ReadAdminAccounts.InvalidSearchException.class)
    ProblemDetail invalidSearch(ReadAdminAccounts.InvalidSearchException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty("errors", List.of(Map.of("field", "query", "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(ReadAdminAccounts.InvalidPageException.class)
    ProblemDetail invalidPage(ReadAdminAccounts.InvalidPageException exception) {
        ProblemDetail problem = InvitationController.problem(
                HttpStatus.BAD_REQUEST, "Dados inválidos", "Um ou mais campos são inválidos.");
        problem.setProperty("errors", List.of(Map.of("field", "page", "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(ReadAdminAccounts.NotFoundException.class)
    ProblemDetail notFound(ReadAdminAccounts.NotFoundException exception) {
        return InvitationController.problem(HttpStatus.NOT_FOUND, "Conta não encontrada", exception.getMessage());
    }
}

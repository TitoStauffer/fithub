package com.fithub.account.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.account.application.ManageAccountBlock;
import com.fithub.account.domain.admin.AccountBlocks.AccountBlock;
import com.fithub.account.domain.login.LoginAccess;
import com.fithub.commons.web.RuleProblems;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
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
 * Bloqueio e desbloqueio da conta pelo admin (DEV-0334, FR-77, ADR-021, item 13): bloquear desativa o login no Keycloak
 * e encerra as sessões abertas, sem apagar dado nenhum; desbloquear reativa o login. Motivo obrigatório nas duas ações,
 * que ficam na auditoria do admin. A leitura do estado não é auditada: ela só mostra o que o admin escreveu.
 */
@RestController
@RequestMapping("/admin/accounts/{accountId}")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Painel de admin: conferência do registro dos profissionais e números do negócio")
class AdminAccountBlockController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final ManageAccountBlock manageAccountBlock;

    AdminAccountBlockController(ManageAccountBlock manageAccountBlock) {
        this.manageAccountBlock = manageAccountBlock;
    }

    @Schema(name = "AdminAccountBlockRequest")
    record BlockRequest(
            @Schema(description = "O motivo, de 1 a 200 caracteres, sem dado de saúde. Fica na auditoria do admin.")
            String reason) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    @Schema(name = "AdminAccountBlock", description = "O bloqueio da conta pelo admin.")
    record BlockResponse(
            @Schema(description = "Se a conta está bloqueada: o login fica desativado no Keycloak.")
            boolean blocked,

            @Schema(description = "O motivo do bloqueio em vigor; ausente com a conta desbloqueada.")
            String reason,

            @Schema(description = "Quando a conta foi bloqueada ou desbloqueada; ausente se nunca foi bloqueada.")
            Instant changedAt,

            @Schema(
                    description = "O estado ainda não chegou ao Keycloak: o desbloqueio está gravado e o login volta"
                            + " assim que o Keycloak responder, com novas tentativas automáticas.")
            boolean pending) {

        static BlockResponse of(AccountBlock block) {
            return new BlockResponse(block.blocked(), block.reason(), block.changedAt(), !block.applied());
        }
    }

    @GetMapping(path = "/block", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readAdminAccountBlock",
            summary = "Se a conta está bloqueada, com o motivo",
            responses = {
                @ApiResponse(responseCode = "200", description = "O estado; a conta nunca bloqueada vem desbloqueada."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    BlockResponse read(@PathVariable UUID accountId) {
        return BlockResponse.of(manageAccountBlock.read(accountId));
    }

    @PostMapping(
            path = "/block",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "blockAdminAccount",
            summary = "Bloqueia a conta: desativa o login no Keycloak e encerra as sessões, com o motivo auditado",
            responses = {
                @ApiResponse(responseCode = "200", description = "A conta bloqueada."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem motivo ou com mais de 200 caracteres.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin, ou é a própria conta do admin (SELF_BLOCK).",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "409",
                        description = "A conta já está bloqueada (ACCOUNT_ALREADY_BLOCKED) ou o Keycloak a recusa:"
                                + " conta administrativa ou sem login (ACCOUNT_NOT_BLOCKABLE). Nada é gravado.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "503",
                        description = "O Keycloak não respondeu; nada é gravado e o admin tenta de novo.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    BlockResponse block(
            @PathVariable UUID accountId, @RequestBody BlockRequest request, @AuthenticationPrincipal Jwt jwt) {
        return BlockResponse.of(manageAccountBlock.block(accountId, request.reason(), jwt.getSubject()));
    }

    @PostMapping(
            path = "/unblock",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "unblockAdminAccount",
            summary = "Desbloqueia a conta: reativa o login no Keycloak, com o motivo auditado",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "A conta desbloqueada; com pending, o login volta quando o Keycloak responder."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Sem motivo ou com mais de 200 caracteres.",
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
                        description = "A conta não está bloqueada (ACCOUNT_NOT_BLOCKED).",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    BlockResponse unblock(
            @PathVariable UUID accountId, @RequestBody BlockRequest request, @AuthenticationPrincipal Jwt jwt) {
        return BlockResponse.of(manageAccountBlock.unblock(accountId, request.reason(), jwt.getSubject()));
    }

    @ExceptionHandler(ManageAccountBlock.InvalidReasonException.class)
    ProblemDetail invalidReason(ManageAccountBlock.InvalidReasonException exception) {
        ProblemDetail problem =
                ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Um ou mais campos são inválidos.");
        problem.setTitle("Dados inválidos");
        problem.setProperty("errors", List.of(Map.of("field", "reason", "message", exception.getMessage())));
        return problem;
    }

    @ExceptionHandler(ManageAccountBlock.SelfBlockException.class)
    ProblemDetail selfBlock(ManageAccountBlock.SelfBlockException exception) {
        return RuleProblems.of(HttpStatus.FORBIDDEN, ProblemReason.SELF_BLOCK, "Autobloqueio", exception.getMessage());
    }

    @ExceptionHandler(ManageAccountBlock.AlreadyBlockedException.class)
    ProblemDetail alreadyBlocked(ManageAccountBlock.AlreadyBlockedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.ACCOUNT_ALREADY_BLOCKED,
                "Conta já bloqueada",
                exception.getMessage());
    }

    @ExceptionHandler(ManageAccountBlock.NotBlockedException.class)
    ProblemDetail notBlocked(ManageAccountBlock.NotBlockedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT, ProblemReason.ACCOUNT_NOT_BLOCKED, "Conta não bloqueada", exception.getMessage());
    }

    @ExceptionHandler(LoginAccess.RefusedException.class)
    ProblemDetail refused(LoginAccess.RefusedException exception) {
        return RuleProblems.of(
                HttpStatus.CONFLICT,
                ProblemReason.ACCOUNT_NOT_BLOCKABLE,
                "Conta fora do bloqueio pelo painel",
                exception.getMessage());
    }

    @ExceptionHandler(LoginAccess.UnavailableException.class)
    ProblemDetail unavailable(LoginAccess.UnavailableException exception) {
        ProblemDetail problem =
                ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, exception.getMessage());
        problem.setTitle("Login indisponível");
        return problem;
    }
}

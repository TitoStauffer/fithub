package com.fithub.account.interfaces.rest;

import com.fithub.account.application.EditPlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.OptionalInt;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Os números dos planos do profissional no painel de admin (DEV-0331, FR-77): o catálogo em vigor, o histórico das
 * trocas e a troca, que vale sem reiniciar. Só números e o {@code sub} de quem trocou, nenhum dado de pessoa.
 */
@RestController
@RequestMapping("/admin/plan-catalog")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin", description = "Painel de admin: conferência do registro dos profissionais e números do negócio")
class AdminPlanCatalogController {

    private static final String PROBLEM = MediaType.APPLICATION_PROBLEM_JSON_VALUE;

    private final EditPlanCatalog editPlanCatalog;

    AdminPlanCatalogController(EditPlanCatalog editPlanCatalog) {
        this.editPlanCatalog = editPlanCatalog;
    }

    @Schema(name = "AdminPlanTerms", description = "Os números de um plano.")
    record AdminPlanTerms(
            @Schema(
                    description =
                            "Preço mensal, em reais, com até duas casas: zero no Início, maior que zero nos pagos.")
            @NotNull(message = "Informe o preço.")
            @Digits(integer = 8, fraction = 2, message = "Informe o preço em reais, com até duas casas decimais.")
            BigDecimal price,

            @Schema(
                    nullable = true,
                    description = "Quantos clientes ativos o plano permite; nulo é sem limite, e zero é aceito.")
            Integer maxActiveClients) {

        static AdminPlanTerms of(PlanCatalog.Terms terms) {
            OptionalInt max = terms.maxActiveClients();
            return new AdminPlanTerms(terms.price(), max.isPresent() ? max.getAsInt() : null);
        }
    }

    @Schema(name = "AdminPlanCatalogTerms", description = "Os números dos três planos do profissional.")
    record AdminPlanCatalogTerms(
            @Schema(description = "Início, grátis.") @Valid @NotNull(message = "Informe os números do Início.")
            AdminPlanTerms start,

            @Schema(description = "Profissional.") @Valid @NotNull(message = "Informe os números do Profissional.")
            AdminPlanTerms professional,

            @Schema(description = "Ilimitado.") @Valid @NotNull(message = "Informe os números do Ilimitado.")
            AdminPlanTerms unlimited) {

        static AdminPlanCatalogTerms of(Map<Subscription.Plan, PlanCatalog.Terms> terms) {
            return new AdminPlanCatalogTerms(
                    AdminPlanTerms.of(terms.get(Subscription.Plan.START)),
                    AdminPlanTerms.of(terms.get(Subscription.Plan.PROFESSIONAL)),
                    AdminPlanTerms.of(terms.get(Subscription.Plan.UNLIMITED)));
        }

        Map<Subscription.Plan, EditPlanCatalog.Proposal> proposals() {
            Map<Subscription.Plan, EditPlanCatalog.Proposal> proposals = new EnumMap<>(Subscription.Plan.class);
            proposals.put(Subscription.Plan.START, proposal(start));
            proposals.put(Subscription.Plan.PROFESSIONAL, proposal(professional));
            proposals.put(Subscription.Plan.UNLIMITED, proposal(unlimited));
            return proposals;
        }

        private static EditPlanCatalog.Proposal proposal(AdminPlanTerms terms) {
            return new EditPlanCatalog.Proposal(terms.price(), terms.maxActiveClients());
        }
    }

    @Schema(name = "AdminPlanCatalogChange", description = "Uma troca do catálogo, da auditoria do admin.")
    record AdminPlanCatalogChange(
            @Schema(description = "O sub do token do admin que trocou.")
            String adminId,

            Instant changedAt,

            @Schema(description = "Os números de antes da troca.")
            AdminPlanCatalogTerms previous,

            @Schema(description = "Os números que a troca gravou.")
            AdminPlanCatalogTerms current) {

        static AdminPlanCatalogChange of(PlanCatalogRepository.Change change) {
            return new AdminPlanCatalogChange(
                    change.adminId(),
                    change.changedAt(),
                    AdminPlanCatalogTerms.of(change.previous()),
                    AdminPlanCatalogTerms.of(change.current()));
        }
    }

    @Schema(name = "AdminPlanCatalog")
    record AdminPlanCatalogResponse(
            @Schema(description = "Os números em vigor.") AdminPlanCatalogTerms plans,

            @Schema(
                    description =
                            "A partir de quando o preço novo vale. NEXT_CHARGE: nos checkouts e nas trocas de plano"
                                    + " feitos depois da troca e, na assinatura já viva no Asaas, na próxima cobrança:"
                                    + " quando ela confirma, a assinatura passa ao preço novo, e a cobrança seguinte vem"
                                    + " nele (DEV-0361).")
            EditPlanCatalog.PriceChange priceChange,

            @Schema(description = "As últimas 20 trocas, da mais nova para a mais antiga.")
            List<AdminPlanCatalogChange> changes) {

        static AdminPlanCatalogResponse of(EditPlanCatalog.View view) {
            return new AdminPlanCatalogResponse(
                    AdminPlanCatalogTerms.of(view.catalog().terms()),
                    view.priceChange(),
                    view.changes().stream().map(AdminPlanCatalogChange::of).toList());
        }
    }

    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "readAdminPlanCatalog",
            summary = "O catálogo dos planos em vigor e as últimas trocas",
            responses = {
                @ApiResponse(responseCode = "200", description = "O catálogo e o histórico."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class))),
                @ApiResponse(
                        responseCode = "403",
                        description = "A conta não é admin.",
                        content = @Content(mediaType = PROBLEM, schema = @Schema(implementation = ApiProblem.class)))
            })
    AdminPlanCatalogResponse read() {
        return AdminPlanCatalogResponse.of(editPlanCatalog.read());
    }

    @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "changeAdminPlanCatalog",
            summary = "Troca os números dos planos, sem reiniciar; a troca fica auditada",
            responses = {
                @ApiResponse(
                        responseCode = "200",
                        description = "O catálogo em vigor depois da troca e o histórico. Repetir o catálogo em vigor"
                                + " não muda nada."),
                @ApiResponse(
                        responseCode = "400",
                        description = "Número fora da regra do catálogo (preço negativo, Início pago, plano pago sem"
                                + " preço, plano maior com menos clientes que o anterior) ou campo inválido; cada"
                                + " erro vem em errors[], com o campo (por exemplo, professional.maxActiveClients).",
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
    AdminPlanCatalogResponse change(
            @Valid @RequestBody AdminPlanCatalogTerms request, @AuthenticationPrincipal Jwt jwt) {
        return AdminPlanCatalogResponse.of(editPlanCatalog.change(request.proposals(), jwt.getSubject()));
    }

    /** A regra do catálogo recusou um número: 400 com o campo e a mensagem do {@link PlanCatalog}. */
    @ExceptionHandler(PlanCatalog.InvalidCatalogException.class)
    ProblemDetail invalidCatalog(PlanCatalog.InvalidCatalogException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
        problem.setTitle("Dados inválidos");
        problem.setProperty("errors", List.of(Map.of("field", field(exception), "message", exception.getMessage())));
        return problem;
    }

    private static String field(PlanCatalog.InvalidCatalogException exception) {
        String term = switch (exception.term()) {
            case PRICE -> "price";
            case MAX_ACTIVE_CLIENTS -> "maxActiveClients";
        };
        return exception
                .plan()
                .map(plan -> plan.name().toLowerCase(Locale.ROOT) + "." + term)
                .orElse(term);
    }
}

package com.fithub.nutrition.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.commons.web.RuleProblems;
import com.fithub.nutrition.application.DietProgress;
import com.fithub.nutrition.domain.access.FreePlanLimitException;
import com.fithub.nutrition.domain.progress.DailyNutrition;
import com.fithub.nutrition.domain.progress.DietAdherence;
import com.fithub.nutrition.domain.progress.InvalidProgressException;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;

/** As respostas da evolução da dieta (DEV-0092), iguais nas rotas da nutricionista e do paciente. */
final class DietProgressResponses {

    private DietProgressResponses() {}

    @Schema(name = "DietAdherenceDay", description = "Um dia do período: o feito e as refeições prescritas.")
    record DayResponse(
            LocalDate day,

            @Schema(
                    description =
                            "Feita vale 1; parcial vale a proporção comida (DEV-0255) ou 0,5 quando não tem proporção.")
            BigDecimal done,

            int prescribed,

            @Schema(
                    description = "Refeições registradas no dia, de qualquer estado (até as prescritas). Com done 0,"
                            + " logged maior que 0 é \"não cumpriu\" e logged 0 é \"sem registro\" (DEV-0276).")
            int logged) {}

    @Schema(name = "DietAdherence", description = "Refeições feitas contra prescritas no período.")
    record AdherenceResponse(
            BigDecimal done,
            int prescribed,

            @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "Ausente sem refeição prescrita.")
            BigDecimal percent,

            List<DayResponse> days) {}

    @Schema(name = "AlternativeUse", description = "Uma alternativa escolhida no período e quantas vezes.")
    record AlternativeResponse(UUID foodId, String foodName, long times) {}

    @Schema(
            name = "DietDeviation",
            description = "Um registro do período com desvio, foto do prato ou a foto apagada por inatividade.")
    record DeviationResponse(
            UUID logId,
            LocalDate day,
            int mealPosition,
            String mealName,

            @JsonInclude(JsonInclude.Include.NON_NULL) String deviation,

            @JsonInclude(JsonInclude.Include.NON_NULL)
            @Schema(description = "URL temporária (5 minutos) para ver a foto do prato.")
            URI photoUrl,

            @JsonInclude(JsonInclude.Include.NON_NULL) Instant photoUrlExpiresAt,

            @JsonInclude(JsonInclude.Include.NON_NULL)
            @Schema(
                    description = "Quando a foto do prato saiu depois de 6 meses sem entrar no plano grátis (DEV-0311);"
                            + " a tela mostra um aviso no lugar dela.")
            Instant photoErasedForInactivityAt) {}

    @Schema(name = "DietProgress", description = "A evolução da dieta no período (FR-57, FR-58).")
    record ProgressResponse(
            LocalDate from,
            LocalDate to,
            AdherenceResponse adherence,

            @Schema(description = "As 10 alternativas mais escolhidas.")
            List<AlternativeResponse> alternatives,

            @Schema(description = "Do mais novo para o mais antigo.")
            List<DeviationResponse> deviations) {

        static ProgressResponse of(DietProgress.View view) {
            DietAdherence.Result adherence = view.adherence();
            return new ProgressResponse(
                    view.period().from(),
                    view.period().to(),
                    new AdherenceResponse(
                            adherence.done(),
                            adherence.prescribed(),
                            adherence.percent(),
                            adherence.days().stream()
                                    .map(day -> new DayResponse(day.day(), day.done(), day.prescribed(), day.logged()))
                                    .toList()),
                    view.alternatives().stream()
                            .map(use -> new AlternativeResponse(use.foodId(), use.foodName(), use.times()))
                            .toList(),
                    view.deviations().stream()
                            .map(each -> new DeviationResponse(
                                    each.deviation().logId(),
                                    each.deviation().day(),
                                    each.deviation().mealPosition(),
                                    each.deviation().mealName(),
                                    each.deviation().deviation(),
                                    each.photoUrl(),
                                    each.photoUrlExpiresAt(),
                                    each.deviation().photoErasedForInactivityAt()))
                            .toList());
        }
    }

    @Schema(
            name = "DailyNutritionEntry",
            description = "Um dia do período (week e month) ou um bloco de 7 dias (12w), com a proteína estimada e a"
                    + " adesão à dieta.")
    record DailyEntryResponse(
            @Schema(description = "O primeiro dia do item.") LocalDate from,

            @Schema(description = "O último dia do item; igual ao from em week e month.")
            LocalDate to,

            @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "Proteína estimada em gramas (uma casa).")
            BigDecimal proteinG,

            @JsonInclude(JsonInclude.Include.NON_NULL) @Schema(description = "Adesão em %, ausente sem plano no dia.")
            BigDecimal adherence) {

        static DailyEntryResponse of(DailyNutrition.Entry entry) {
            return new DailyEntryResponse(entry.from(), entry.to(), entry.proteinG(), entry.adherence());
        }
    }

    @Schema(
            name = "DailyNutrition",
            description = "A proteína estimada e a adesão à dieta por dia do período (DEV-0325, FR-69, FR-70), para o"
                    + " painel de saúde.")
    record DailyResponse(
            @Schema(allowableValues = {"week", "month", "12w"})
            String period,

            @Schema(
                    description = "DAY em week e month; WEEK (blocos de 7 dias) em 12w.",
                    allowableValues = {"DAY", "WEEK"})
            String grouping,

            @Schema(description = "O primeiro dia da janela.")
            LocalDate from,

            @Schema(description = "O último dia da janela: hoje, em São Paulo.")
            LocalDate to,

            @Schema(
                    description =
                            "Um item por dia ou por bloco, do mais antigo para o mais novo, inclusive os sem dado."
                                    + " A proteína é uma estimativa pelas refeições marcadas e pelos valores do plano: a"
                                    + " parcial conta meia porção (ou a quantidade informada) e a alternativa vale a proteína"
                                    + " dela; sem refeição marcada, ausente. A adesão é a mesma da evolução da dieta (feitas"
                                    + " sobre prescritas, a parcial pela proporção comida ou meia); sem plano em vigor, ausente."
                                    + " Em 12w, a proteína é a média dos dias com refeição marcada e a adesão soma o bloco.")
            List<DailyEntryResponse> days) {

        static DailyResponse of(DailyNutrition.Result result) {
            return new DailyResponse(
                    result.period().contractValue(),
                    result.period().bucketDays() == 1 ? "DAY" : "WEEK",
                    result.from(),
                    result.to(),
                    result.entries().stream().map(DailyEntryResponse::of).toList());
        }
    }

    /** O bloqueio do grátis no padrão do E17 (DEV-0292): 403, com o motivo no detail. */
    static ProblemDetail freePlanLimit(FreePlanLimitException exception) {
        return RuleProblems.of(
                HttpStatus.FORBIDDEN, ProblemReason.FREE_PLAN_LIMIT, "Limite do plano grátis", exception.getMessage());
    }

    static ProblemDetail invalid(InvalidProgressException exception) {
        ProblemDetail problem =
                ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Um ou mais campos são inválidos.");
        problem.setTitle("Dados inválidos");
        problem.setProperty("errors", List.of(Map.of("field", exception.field(), "message", exception.getMessage())));
        return problem;
    }
}

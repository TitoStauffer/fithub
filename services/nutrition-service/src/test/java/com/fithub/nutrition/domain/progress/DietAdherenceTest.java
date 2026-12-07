package com.fithub.nutrition.domain.progress;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** O período das consultas e o cálculo da aderência à dieta (DEV-0092). */
class DietAdherenceTest {

    private static final LocalDate D0 = LocalDate.of(2026, 11, 2);
    private static final UUID PLAN = UUID.randomUUID();

    private static DietAdherence.PlanWindow plan(LocalDate to, DietAdherence.Version... versions) {
        return new DietAdherence.PlanWindow(PLAN, to, List.of(versions));
    }

    private static DietAdherence.Version version(LocalDate publishedOn, int meals) {
        return new DietAdherence.Version(publishedOn, meals);
    }

    private static DietAdherence.Log log(LocalDate day, String status) {
        return new DietAdherence.Log(day, PLAN, status, null);
    }

    private static void assertField(Runnable action, String field) {
        assertThatThrownBy(action::run)
                .isInstanceOf(InvalidProgressException.class)
                .extracting(error -> ((InvalidProgressException) error).field())
                .isEqualTo(field);
    }

    @Test
    void theDefaultPeriodIsTheLast4WeeksAndGoesUpTo26() {
        LocalDate today = LocalDate.of(2026, 11, 25);
        ProgressPeriod standard = ProgressPeriod.of(null, null, today);
        assertThat(standard.from()).isEqualTo(today.minusDays(27));
        assertThat(standard.to()).isEqualTo(today);
        assertThat(ProgressPeriod.of(today.minusDays(181), today, today).from()).isEqualTo(today.minusDays(181));
        assertField(() -> ProgressPeriod.of(today.minusDays(182), today, today), "from");
        assertField(() -> ProgressPeriod.of(today.plusDays(1), today, today), "from");
    }

    @Test
    void doneCountsOnePartialHalfAndNotDoneZero() {
        // 4 refeições por dia, em 2 dias com 1 feita e 1 parcial por dia: 3 de 8 (37,5%).
        DietAdherence.Result result = DietAdherence.of(
                new ProgressPeriod(D0, D0.plusDays(1)),
                List.of(plan(null, version(D0.minusDays(10), 4))),
                List.of(
                        log(D0, "DONE"),
                        log(D0, "PARTIAL"),
                        log(D0, "SKIPPED"),
                        log(D0.plusDays(1), "DONE"),
                        log(D0.plusDays(1), "PARTIAL")));
        assertThat(result.done()).isEqualByComparingTo("3.0");
        assertThat(result.prescribed()).isEqualTo(8);
        assertThat(result.percent()).isEqualByComparingTo("37.5");
        assertThat(result.days()).hasSize(2);
        assertThat(result.days().get(0).day()).isEqualTo(D0);
        assertThat(result.days().get(0).done()).isEqualByComparingTo("1.5");
        assertThat(result.days().get(0).prescribed()).isEqualTo(4);
        assertThat(DietAdherence.valueOf("SKIPPED", null)).isEqualByComparingTo("0");
    }

    @Test
    void partialWithPortionsCountsTheEatenFractionAndOldPartialsCountHalf() {
        // DEV-0255: a parcial com porções vale a proporção comida; a de antes (sem proporção), metade.
        DietAdherence.Result result = DietAdherence.of(
                new ProgressPeriod(D0, D0),
                List.of(plan(null, version(D0.minusDays(10), 4))),
                List.of(
                        new DietAdherence.Log(D0, PLAN, "PARTIAL", new BigDecimal("0.750")),
                        new DietAdherence.Log(D0, PLAN, "PARTIAL", null),
                        new DietAdherence.Log(D0, PLAN, "PARTIAL", BigDecimal.ZERO.setScale(3))));
        // 0,75 + 0,5 + 0 = 1,25 de 4 (31,3%).
        assertThat(result.done()).isEqualByComparingTo("1.3");
        assertThat(result.percent()).isEqualByComparingTo("31.3");
        assertThat(DietAdherence.valueOf("PARTIAL", new BigDecimal("0.250"))).isEqualByComparingTo("0.25");
        assertThat(DietAdherence.valueOf("PARTIAL", null)).isEqualByComparingTo("0.5");
        // A proporção só vale na parcial.
        assertThat(DietAdherence.valueOf("DONE", new BigDecimal("0.250"))).isEqualByComparingTo("1");
    }

    @Test
    void prescribedAreThoseOfTheVersionInForceWhileThePlanWasValid() {
        ProgressPeriod threeDays = new ProgressPeriod(D0, D0.plusDays(2));
        // A versão 2, com 2 refeições, vale do terceiro dia em diante.
        DietAdherence.Result edited = DietAdherence.of(
                threeDays, List.of(plan(null, version(D0.minusDays(5), 4), version(D0.plusDays(2), 2))), List.of());
        assertThat(edited.days()).extracting(DietAdherence.Day::prescribed).containsExactly(4, 4, 2);

        // Substituído no segundo dia: no terceiro não prescreve, e o registro dele não conta.
        DietAdherence.Result replaced = DietAdherence.of(
                threeDays,
                List.of(plan(D0.plusDays(1), version(D0.minusDays(5), 4))),
                List.of(log(D0.plusDays(2), "DONE")));
        assertThat(replaced.days()).extracting(DietAdherence.Day::prescribed).containsExactly(4, 4, 0);
        assertThat(replaced.done()).isEqualByComparingTo("0.0");

        // Publicado no terceiro dia: antes dele, nada prescrito nem contado.
        DietAdherence.Result late = DietAdherence.of(
                threeDays,
                List.of(plan(null, version(D0.plusDays(2), 3))),
                List.of(log(D0, "DONE"), log(D0.plusDays(2), "DONE")));
        assertThat(late.prescribed()).isEqualTo(3);
        assertThat(late.done()).isEqualByComparingTo("1.0");
    }

    @Test
    void onTheSwitchDayOnlyTheNewPlanPrescribesAndLogsOfBothCountUpToThePrescribed() {
        UUID replaced = UUID.randomUUID();
        UUID current = UUID.randomUUID();
        ProgressPeriod twoDays = new ProgressPeriod(D0, D0.plusDays(1));
        List<DietAdherence.PlanWindow> plans = List.of(
                new DietAdherence.PlanWindow(replaced, D0, List.of(version(D0.minusDays(10), 4))),
                new DietAdherence.PlanWindow(current, null, List.of(version(D0, 3))));
        // No dia da troca, 1 refeição feita no plano antigo e 1 no novo: 2 das 3 do novo.
        DietAdherence.Result result = DietAdherence.of(
                twoDays,
                plans,
                List.of(
                        new DietAdherence.Log(D0, replaced, "DONE", null),
                        new DietAdherence.Log(D0, current, "DONE", null),
                        new DietAdherence.Log(D0.plusDays(1), current, "DONE", null)));
        assertThat(result.days()).extracting(DietAdherence.Day::prescribed).containsExactly(3, 3);
        assertThat(result.days().get(0).done()).isEqualByComparingTo("2.0");
        assertThat(result.prescribed()).isEqualTo(6);
        assertThat(result.done()).isEqualByComparingTo("3.0");
        assertThat(result.percent()).isEqualByComparingTo("50.0");

        // Antes da troca, o plano que ainda não foi publicado não tira o lugar do ativo.
        DietAdherence.Result before = DietAdherence.of(
                new ProgressPeriod(D0.minusDays(1), D0),
                plans,
                List.of(new DietAdherence.Log(D0.minusDays(1), replaced, "DONE", null)));
        assertThat(before.days()).extracting(DietAdherence.Day::prescribed).containsExactly(4, 3);
        assertThat(before.days().get(0).done()).isEqualByComparingTo("1.0");

        // A ordem da lista não muda quem prescreve.
        DietAdherence.Result reversed = DietAdherence.of(twoDays, List.of(plans.get(1), plans.get(0)), List.of());
        assertThat(reversed.days()).extracting(DietAdherence.Day::prescribed).containsExactly(3, 3);

        // Registrar nos dois mais do que o novo prescreve não passa de 100% no dia.
        DietAdherence.Result capped = DietAdherence.of(
                new ProgressPeriod(D0, D0),
                plans,
                List.of(
                        new DietAdherence.Log(D0, replaced, "DONE", null),
                        new DietAdherence.Log(D0, replaced, "DONE", null),
                        new DietAdherence.Log(D0, current, "DONE", null),
                        new DietAdherence.Log(D0, current, "DONE", null)));
        assertThat(capped.done()).isEqualByComparingTo("3.0");
        assertThat(capped.percent()).isEqualByComparingTo("100.0");
    }

    @Test
    void withoutPlanThereIsNoPercentageAndALogOfAnotherPlanDoesNotCount() {
        DietAdherence.Result empty = DietAdherence.of(new ProgressPeriod(D0, D0), List.of(), List.of(log(D0, "DONE")));
        assertThat(empty.prescribed()).isZero();
        assertThat(empty.percent()).isNull();
        DietAdherence.Result other = DietAdherence.of(
                new ProgressPeriod(D0, D0),
                List.of(plan(null, version(D0, 2))),
                List.of(new DietAdherence.Log(D0, UUID.randomUUID(), "DONE", null)));
        assertThat(other.done()).isEqualByComparingTo("0.0");
        assertThat(other.percent()).isEqualByComparingTo("0.0");
    }

    // DEV-0276: o dia registrado sem nada feito ("não cumpriu") fica diferente do dia sem registro.
    @Test
    void loggedCountsEveryRecordOfTheDayUpToThePrescribedMeals() {
        DietAdherence.Result result = DietAdherence.of(
                new ProgressPeriod(D0, D0.plusDays(2)),
                List.of(plan(null, version(D0.minusDays(10), 2))),
                List.of(
                        log(D0, "SKIPPED"),
                        log(D0, "SKIPPED"),
                        log(D0.plusDays(1), "DONE"),
                        log(D0.plusDays(1), "PARTIAL"),
                        log(D0.plusDays(1), "SKIPPED")));
        assertThat(result.days()).extracting(DietAdherence.Day::logged).containsExactly(2, 2, 0);
        assertThat(result.days().getFirst().done()).isEqualByComparingTo("0.0");
        assertThat(result.days().getLast().done()).isEqualByComparingTo("0.0");
    }

    @Test
    void loggedIgnoresRecordsOfPlansThatDoNotPrescribeOnTheDay() {
        DietAdherence.Result result = DietAdherence.of(
                new ProgressPeriod(D0, D0),
                List.of(plan(null, version(D0, 2))),
                List.of(new DietAdherence.Log(D0, UUID.randomUUID(), "DONE", null)));
        assertThat(result.days().getFirst().logged()).isZero();
    }
}

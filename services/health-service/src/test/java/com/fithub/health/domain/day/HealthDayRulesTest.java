package com.fithub.health.domain.day;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.health.domain.day.HealthDay.Activity;
import com.fithub.health.domain.day.HealthDay.HeartRate;
import com.fithub.health.domain.day.HealthDay.Sleep;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

/**
 * Faixas e limites do lote de dias de saúde (DEV-0318, ADR-019, itens 3, 4 e 9), sem banco: cada guarda recusa o valor
 * logo depois do limite com o campo certo e aceita o próprio limite, e nenhuma mensagem leva o valor enviado.
 */
class HealthDayRulesTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-09");

    private static HealthDay day(LocalDate date) {
        return new HealthDay(date, null, null, null, null, null, null);
    }

    private static HealthDay steps(int steps) {
        return new HealthDay(TODAY, steps, null, null, null, null, null);
    }

    private static HealthDay distance(int meters) {
        return new HealthDay(TODAY, null, meters, null, null, null, null);
    }

    private static HealthDay calories(int kcal) {
        return new HealthDay(TODAY, null, null, kcal, null, null, null);
    }

    private static HealthDay sleep(Sleep sleep) {
        return new HealthDay(TODAY, null, null, null, sleep, null, null);
    }

    private static HealthDay heart(HeartRate heartRate) {
        return new HealthDay(TODAY, null, null, null, null, heartRate, null);
    }

    private static HealthDay activities(Activity... activities) {
        return new HealthDay(TODAY, null, null, null, null, null, Arrays.asList(activities));
    }

    private static void accepted(HealthDay... days) {
        assertThatCode(() -> HealthDayRules.validate(List.of(days), TODAY)).doesNotThrowAnyException();
    }

    private static void refused(String field, HealthDay... days) {
        refused(Arrays.asList(days), field);
    }

    private static void refused(List<HealthDay> days, String field) {
        assertThatThrownBy(() -> HealthDayRules.validate(days, TODAY))
                .as(field)
                .isInstanceOfSatisfying(
                        HealthDayRules.InvalidHealthDayException.class,
                        invalid -> assertThat(invalid.field()).isEqualTo(field));
    }

    private static List<HealthDay> consecutive(int count) {
        return IntStream.range(0, count)
                .mapToObj(back -> day(TODAY.minusDays(back)))
                .toList();
    }

    @Test
    void theBatchHasFromOneTo31Days() {
        refused(null, "days");
        refused(List.of(), "days");
        refused(consecutive(32), "days");
        assertThatCode(() -> HealthDayRules.validate(consecutive(31), TODAY)).doesNotThrowAnyException();
        refused("days[0]", (HealthDay) null);
    }

    @Test
    void eachDayHasADateNotRepeatedNotInTheFutureAndInsideThe13Months() {
        refused("days[0].date", day(null));
        refused("days[1].date", day(TODAY), day(TODAY));
        // Nos fusos a leste de São Paulo, o dia do aparelho já pode ser amanhã.
        accepted(day(TODAY.plusDays(1)));
        refused("days[0].date", day(TODAY.plusDays(2)));
        accepted(day(LocalDate.parse("2025-11-09")));
        refused("days[0].date", day(LocalDate.parse("2025-11-08")));
        assertThat(HealthDayRules.retentionCutoff(TODAY)).isEqualTo(LocalDate.parse("2025-11-09"));
    }

    // Dia sem nenhuma métrica é aceito e não grava nada: o aparelho pode não ter dado daquele dia.
    @Test
    void aDayWithoutMetricsIsAccepted() {
        accepted(day(TODAY));
    }

    @Test
    void stepsGoFromZeroTo200Thousand() {
        accepted(steps(0));
        accepted(steps(200_000));
        refused("days[0].steps", steps(-1));
        refused("days[0].steps", steps(200_001));
    }

    @Test
    void distanceAndCaloriesAreNotNegative() {
        accepted(distance(0));
        accepted(calories(0));
        refused("days[0].distanceMeters", distance(-1));
        refused("days[0].activeCalories", calories(-1));
    }

    @Test
    void sleepHasTheTotalAndEveryDurationGoesFromZeroTo24Hours() {
        accepted(sleep(new Sleep(1440, 0, 1440, 0, 1440)));
        accepted(sleep(new Sleep(0, null, null, null, null)));
        refused("days[0].sleep.totalMinutes", sleep(new Sleep(null, 60, null, null, null)));
        refused("days[0].sleep.totalMinutes", sleep(new Sleep(-1, null, null, null, null)));
        refused("days[0].sleep.totalMinutes", sleep(new Sleep(1441, null, null, null, null)));
        refused("days[0].sleep.lightMinutes", sleep(new Sleep(60, 1441, null, null, null)));
        refused("days[0].sleep.deepMinutes", sleep(new Sleep(60, null, -1, null, null)));
        refused("days[0].sleep.remMinutes", sleep(new Sleep(60, null, null, 1441, null)));
        refused("days[0].sleep.awakeMinutes", sleep(new Sleep(60, null, null, null, -1)));
    }

    @Test
    void heartRateGoesFrom20To250WithAtLeastOneValue() {
        accepted(heart(new HeartRate(20, 20, 250, 250)));
        // Um valor só, qualquer um, basta.
        accepted(heart(new HeartRate(70, null, null, null)));
        accepted(heart(new HeartRate(null, 60, null, null)));
        accepted(heart(new HeartRate(null, null, 120, null)));
        accepted(heart(new HeartRate(null, null, null, 60)));
        refused("days[0].heartRate", heart(new HeartRate(null, null, null, null)));
        refused("days[0].heartRate.average", heart(new HeartRate(19, null, null, null)));
        refused("days[0].heartRate.average", heart(new HeartRate(251, null, null, null)));
        refused("days[0].heartRate.minimum", heart(new HeartRate(null, 19, null, null)));
        refused("days[0].heartRate.maximum", heart(new HeartRate(null, null, 251, null)));
        refused("days[0].heartRate.resting", heart(new HeartRate(null, null, null, 19)));
        refused("days[0].heartRate.resting", heart(new HeartRate(null, null, null, 251)));
    }

    // Média, mínima e máxima saem das mesmas medidas; cada par só é conferido quando os dois vêm.
    @Test
    void heartRateMinimumAverageAndMaximumAreInOrder() {
        accepted(heart(new HeartRate(80, 80, 80, null)));
        accepted(heart(new HeartRate(null, 90, null, 50)));
        refused("days[0].heartRate.minimum", heart(new HeartRate(null, 101, 100, null)));
        refused("days[0].heartRate.average", heart(new HeartRate(79, 80, null, null)));
        refused("days[0].heartRate.maximum", heart(new HeartRate(121, null, 120, null)));
        // Sem um dos lados, o par não é conferido.
        accepted(heart(new HeartRate(50, null, null, null)));
        accepted(heart(new HeartRate(null, null, 120, 60)));
    }

    @Test
    void eachActivityHasAValidTypeOnceADayDurationAndSessions() {
        accepted(activities(new Activity("running", 0, 1), new Activity("strength_training_2", 1440, 3)));
        accepted(activities());
        refused("days[0].activities[0]", activities((Activity) null));
        refused("days[0].activities[0].type", activities(new Activity(null, 30, 1)));
        refused("days[0].activities[0].type", activities(new Activity("Running", 30, 1)));
        refused("days[0].activities[0].type", activities(new Activity("a".repeat(65), 30, 1)));
        accepted(activities(new Activity("a".repeat(64), 30, 1)));
        refused(
                "days[0].activities[1].type",
                activities(new Activity("running", 30, 1), new Activity("running", 5, 1)));
        refused("days[0].activities[0].minutes", activities(new Activity("running", null, 1)));
        refused("days[0].activities[0].minutes", activities(new Activity("running", -1, 1)));
        refused("days[0].activities[0].minutes", activities(new Activity("running", 1441, 1)));
        refused("days[0].activities[0].sessions", activities(new Activity("running", 30, null)));
        refused("days[0].activities[0].sessions", activities(new Activity("running", 30, 0)));
    }

    @Test
    void theErrorMessageNeverCarriesTheValue() {
        List<HealthDay> days = new ArrayList<>(List.of(steps(987_654)));
        assertThatThrownBy(() -> HealthDayRules.validate(days, TODAY)).hasMessageNotContaining("987");
    }
}

package com.fithub.health.domain.day;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * As regras de agregação do resumo de saúde (DEV-0319, ADR-019, itens 6 e 8), sem banco: as janelas de cada período, a
 * soma por bloco, as médias só dos dias com dado, a frequência cardíaca, o sono por estágio, as atividades por tipo, o
 * dia fora da janela e o corte da nutricionista.
 */
class HealthSummaryTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-13");
    private static final Instant SYNCED = Instant.parse("2026-12-13T10:00:00Z");

    private static HealthDay steps(LocalDate date, int steps) {
        return new HealthDay(date, steps, null, null, null, null, null);
    }

    private static HealthDay full(LocalDate date, int steps, int distance, int calories) {
        return new HealthDay(
                date,
                steps,
                distance,
                calories,
                new HealthDay.Sleep(420, 200, 90, 100, 30),
                new HealthDay.HeartRate(70, 50, 150, 55),
                List.of(new HealthDay.Activity("running", 30, 1)));
    }

    @Test
    void theWeekHasOneTotalPerDayFromSixDaysAgoToToday() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK, TODAY, List.of(steps(TODAY, 5000), steps(TODAY.minusDays(6), 3000)), SYNCED);

        assertThat(summary.from()).isEqualTo(TODAY.minusDays(6));
        assertThat(summary.to()).isEqualTo(TODAY);
        assertThat(summary.lastSyncedAt()).isEqualTo(SYNCED);
        assertThat(summary.totals()).hasSize(7);
        assertThat(summary.totals())
                .allSatisfy(total -> assertThat(total.from()).isEqualTo(total.to()));
        assertThat(summary.totals().getFirst().from()).isEqualTo(TODAY.minusDays(6));
        assertThat(summary.totals().getFirst().steps()).isEqualTo(3000);
        assertThat(summary.totals().getLast().from()).isEqualTo(TODAY);
        assertThat(summary.totals().getLast().steps()).isEqualTo(5000);
        // O dia sem dado fica nulo, não zero.
        assertThat(summary.totals().get(1).steps()).isNull();
    }

    @Test
    void theMonthHasThirtyDailyTotalsEndingToday() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.MONTH, TODAY, List.of(steps(TODAY.minusDays(29), 1000), steps(TODAY, 2000)), SYNCED);

        assertThat(summary.from()).isEqualTo(TODAY.minusDays(29));
        assertThat(summary.totals()).hasSize(30);
        assertThat(summary.totals().getFirst().from()).isEqualTo(TODAY.minusDays(29));
        assertThat(summary.totals().getFirst().steps()).isEqualTo(1000);
        assertThat(summary.totals().getLast().to()).isEqualTo(TODAY);
        assertThat(summary.totals().getLast().steps()).isEqualTo(2000);
    }

    @Test
    void twelveWeeksSumBlocksOfSevenDaysEndingToday() {
        List<HealthDay> days = new ArrayList<>();
        // O primeiro dia da janela (hoje menos 83) e o último dia do primeiro bloco (hoje menos 77).
        days.add(full(TODAY.minusDays(83), 1000, 800, 100));
        days.add(new HealthDay(
                TODAY.minusDays(77),
                2000,
                1200,
                300,
                new HealthDay.Sleep(480, null, 60, null, 20),
                new HealthDay.HeartRate(80, 45, 170, 61),
                List.of(new HealthDay.Activity("running", 40, 2), new HealthDay.Activity("cycling", 60, 1))));
        days.add(steps(TODAY, 4000));

        HealthSummary summary = HealthSummary.of(SummaryPeriod.TWELVE_WEEKS, TODAY, days, SYNCED);

        assertThat(summary.from()).isEqualTo(TODAY.minusDays(83));
        assertThat(summary.totals()).hasSize(12);
        HealthSummary.Totals first = summary.totals().getFirst();
        assertThat(first.from()).isEqualTo(TODAY.minusDays(83));
        assertThat(first.to()).isEqualTo(TODAY.minusDays(77));
        assertThat(first.steps()).isEqualTo(3000);
        assertThat(first.distanceMeters()).isEqualTo(2000);
        assertThat(first.activeCalories()).isEqualTo(400);
        // Sono: média por dia com sono; o estágio só dos dias em que veio.
        assertThat(first.sleep()).isEqualTo(new HealthDay.Sleep(450, 200, 75, 100, 25));
        // FC: média das médias e das de repouso, a menor mínima e a maior máxima.
        assertThat(first.heartRate()).isEqualTo(new HealthDay.HeartRate(75, 45, 170, 58));
        assertThat(first.activities())
                .containsExactly(new HealthDay.Activity("running", 70, 3), new HealthDay.Activity("cycling", 60, 1));
        HealthSummary.Totals last = summary.totals().getLast();
        assertThat(last.from()).isEqualTo(TODAY.minusDays(6));
        assertThat(last.to()).isEqualTo(TODAY);
        assertThat(last.steps()).isEqualTo(4000);
        assertThat(summary.totals().get(1).from()).isEqualTo(TODAY.minusDays(76));
        assertThat(summary.totals().get(1).steps()).isNull();
    }

    @Test
    void theAveragesCountOnlyTheDaysWithTheMetric() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK,
                TODAY,
                List.of(
                        new HealthDay(TODAY.minusDays(2), 1000, 500, null, null, null, null),
                        new HealthDay(TODAY, 1001, null, 300, null, null, null)),
                SYNCED);

        HealthSummary.Averages averages = summary.averages();
        // (1000 + 1001) / 2 = 1000,5, arredondado para cima; os cinco dias sem dado não entram.
        assertThat(averages.steps()).isEqualTo(1001);
        assertThat(averages.distanceMeters()).isEqualTo(500);
        assertThat(averages.activeCalories()).isEqualTo(300);
        assertThat(averages.sleep()).isNull();
        assertThat(averages.heartRate()).isNull();
        assertThat(averages.activities()).isNull();
    }

    @Test
    void theHeartRateAverageKeepsTheLowestMinimumAndTheHighestMaximumOfThePeriod() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK,
                TODAY,
                List.of(
                        new HealthDay(
                                TODAY.minusDays(1),
                                null,
                                null,
                                null,
                                null,
                                new HealthDay.HeartRate(60, 48, 140, null),
                                null),
                        new HealthDay(TODAY, null, null, null, null, new HealthDay.HeartRate(70, 52, 180, 57), null)),
                SYNCED);

        assertThat(summary.averages().heartRate()).isEqualTo(new HealthDay.HeartRate(65, 48, 180, 57));
    }

    @Test
    void theSleepAverageCountsEachStageOnlyOnTheDaysItCame() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK,
                TODAY,
                List.of(
                        new HealthDay(
                                TODAY.minusDays(3),
                                null,
                                null,
                                null,
                                new HealthDay.Sleep(400, 200, null, 80, null),
                                null,
                                null),
                        new HealthDay(
                                TODAY, null, null, null, new HealthDay.Sleep(500, null, 100, 120, 10), null, null)),
                SYNCED);

        assertThat(summary.averages().sleep()).isEqualTo(new HealthDay.Sleep(450, 200, 100, 100, 10));
    }

    @Test
    void theActivityAverageDividesByTheDaysWithActivitiesSynced() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK,
                TODAY,
                List.of(
                        new HealthDay(
                                TODAY.minusDays(2),
                                null,
                                null,
                                null,
                                null,
                                null,
                                List.of(new HealthDay.Activity("running", 30, 1))),
                        // Dia com a lista vazia: sincronizou sem atividade, então conta como zero.
                        new HealthDay(TODAY.minusDays(1), null, null, null, null, null, List.of()),
                        new HealthDay(
                                TODAY,
                                null,
                                null,
                                null,
                                null,
                                null,
                                List.of(
                                        new HealthDay.Activity("running", 31, 1),
                                        new HealthDay.Activity("yoga", 60, 1)))),
                SYNCED);

        assertThat(summary.averages().activities())
                .containsExactly(
                        new HealthSummary.ActivityAverage("running", 20),
                        new HealthSummary.ActivityAverage("yoga", 20));
        assertThat(summary.totals().get(5).activities()).isEmpty();
        assertThat(summary.totals().get(3).activities()).isNull();
    }

    @Test
    void aDayOutsideTheWindowIsIgnored() {
        HealthSummary summary = HealthSummary.of(
                SummaryPeriod.WEEK,
                TODAY,
                List.of(steps(TODAY.minusDays(7), 9000), steps(TODAY.plusDays(1), 9000), steps(TODAY, 1000)),
                SYNCED);

        assertThat(summary.averages().steps()).isEqualTo(1000);
        assertThat(summary.totals()).extracting(HealthSummary.Totals::steps).containsOnly(null, 1000);
    }

    @Test
    void theNutritionistSeesOnlyStepsActiveCaloriesAndSleep() {
        HealthSummary summary = HealthSummary.of(SummaryPeriod.WEEK, TODAY, List.of(full(TODAY, 8000, 6000, 350)), null)
                .forNutritionist();

        HealthSummary.Totals today = summary.totals().getLast();
        assertThat(today.steps()).isEqualTo(8000);
        assertThat(today.activeCalories()).isEqualTo(350);
        assertThat(today.sleep()).isNotNull();
        assertThat(today.distanceMeters()).isNull();
        assertThat(today.heartRate()).isNull();
        assertThat(today.activities()).isNull();
        HealthSummary.Averages averages = summary.averages();
        assertThat(averages.steps()).isEqualTo(8000);
        assertThat(averages.activeCalories()).isEqualTo(350);
        assertThat(averages.sleep()).isNotNull();
        assertThat(averages.distanceMeters()).isNull();
        assertThat(averages.heartRate()).isNull();
        assertThat(averages.activities()).isNull();
        assertThat(summary.totals()).hasSize(7);
        assertThat(summary.from()).isEqualTo(TODAY.minusDays(6));
    }

    @Test
    void theNutritionistLosesOnlyTheHeartRateAlertAndKeepsTheOthersWithTheirValues() {
        HealthAlert sleep = new HealthAlert(HealthAlert.Type.SLEEP_BELOW_NORMAL, 300, 400);
        HealthAlert activity = new HealthAlert(HealthAlert.Type.ACTIVITY_BELOW_NORMAL, 5000, 10000);
        HealthAlert heart = new HealthAlert(HealthAlert.Type.RESTING_HEART_RATE_HIGH, 70, 60);
        HealthAlert stale = new HealthAlert(HealthAlert.Type.DATA_STALE, null, null);
        HealthSummary summary = HealthSummary.of(SummaryPeriod.WEEK, TODAY, List.of(), SYNCED)
                .withAlerts(List.of(sleep, activity, heart, stale));

        assertThat(summary.alerts()).containsExactly(sleep, activity, heart, stale);
        assertThat(summary.forNutritionist().alerts()).containsExactly(sleep, activity, stale);
    }

    @Test
    void onlyTheWeekIsFreeAndThePeriodComesFromTheContractValue() {
        assertThat(SummaryPeriod.WEEK.freePlan()).isTrue();
        assertThat(SummaryPeriod.MONTH.freePlan()).isFalse();
        assertThat(SummaryPeriod.TWELVE_WEEKS.freePlan()).isFalse();
        assertThat(SummaryPeriod.fromContract("week")).contains(SummaryPeriod.WEEK);
        assertThat(SummaryPeriod.fromContract("month")).contains(SummaryPeriod.MONTH);
        assertThat(SummaryPeriod.fromContract("12w")).contains(SummaryPeriod.TWELVE_WEEKS);
        assertThat(SummaryPeriod.fromContract("WEEK")).isEmpty();
        assertThat(SummaryPeriod.fromContract(null)).isEmpty();
    }
}

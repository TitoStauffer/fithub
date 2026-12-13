package com.fithub.nutrition.domain.progress;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Proteína estimada e adesão por dia (DEV-0325): a conta de cada refeição, os dias sem dado e as janelas. */
class DailyNutritionTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 13);

    /** Um alimento principal de 100 g com 20 g de proteína por 100 g. */
    private static DailyNutrition.LoggedItem item(LocalDate day, String status) {
        return new DailyNutrition.LoggedItem(day, status, null, bd("100"), bd("20"), null, null, null);
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }

    /** Os dias da janela, todos com 4 refeições prescritas e nenhuma registrada. */
    private static List<DietAdherence.Day> days(DailyPeriod period) {
        List<DietAdherence.Day> days = new ArrayList<>();
        for (LocalDate day = period.firstDay(TODAY); !day.isAfter(TODAY); day = day.plusDays(1)) {
            days.add(new DietAdherence.Day(day, BigDecimal.ZERO, 4, 0));
        }
        return days;
    }

    /** A semana com o dia de hoje trocado por {@code today}. */
    private static List<DietAdherence.Day> weekWithToday(DietAdherence.Day today) {
        List<DietAdherence.Day> days = new ArrayList<>(days(DailyPeriod.WEEK));
        days.set(days.size() - 1, today);
        return days;
    }

    private static DailyNutrition.Entry today(List<DietAdherence.Day> days, DailyNutrition.LoggedItem... items) {
        return DailyNutrition.of(DailyPeriod.WEEK, TODAY, days, List.of(items))
                .entries()
                .getLast();
    }

    private static final DietAdherence.Day LOGGED_TODAY = new DietAdherence.Day(TODAY, bd("1.0"), 4, 1);

    @Test
    void aDoneMealCountsThePrescribedProtein() {
        DailyNutrition.Entry entry = today(weekWithToday(LOGGED_TODAY), item(TODAY, "DONE"));

        assertThat(entry.proteinG()).isEqualByComparingTo("20.0");
    }

    @Test
    void aPartialMealWithoutPortionsCountsHalfOfEachFood() {
        DailyNutrition.Entry entry = today(weekWithToday(LOGGED_TODAY), item(TODAY, "PARTIAL"));

        assertThat(entry.proteinG()).isEqualByComparingTo("10.0");
    }

    @Test
    void aPartialMealWithPortionsCountsTheEatenAmountAndTheRestAsPrescribed() {
        DailyNutrition.LoggedItem eaten =
                new DailyNutrition.LoggedItem(TODAY, "PARTIAL", bd("0.65"), bd("100"), bd("20"), null, null, bd("30"));
        DailyNutrition.LoggedItem asPrescribed =
                new DailyNutrition.LoggedItem(TODAY, "PARTIAL", bd("0.65"), bd("50"), bd("10"), null, null, null);

        DailyNutrition.Entry entry = today(weekWithToday(LOGGED_TODAY), eaten, asPrescribed);

        // 30 g × 20% + 50 g × 10%
        assertThat(entry.proteinG()).isEqualByComparingTo("11.0");
    }

    @Test
    void theChosenAlternativeCountsItsOwnAmountAndProtein() {
        DailyNutrition.LoggedItem done =
                new DailyNutrition.LoggedItem(TODAY, "DONE", null, bd("100"), bd("20"), bd("80"), bd("10"), null);

        assertThat(today(weekWithToday(LOGGED_TODAY), done).proteinG()).isEqualByComparingTo("8.0");
    }

    @Test
    void theHalfPortionAppliesToTheChosenAlternative() {
        DailyNutrition.LoggedItem partial =
                new DailyNutrition.LoggedItem(TODAY, "PARTIAL", null, bd("100"), bd("20"), bd("80"), bd("10"), null);

        assertThat(today(weekWithToday(LOGGED_TODAY), partial).proteinG()).isEqualByComparingTo("4.0");
    }

    @Test
    void aSkippedMealCountsZeroButTheDayHasTheNumber() {
        DietAdherence.Day skipped = new DietAdherence.Day(TODAY, bd("0.0"), 4, 1);

        DailyNutrition.Entry entry = today(weekWithToday(skipped), item(TODAY, "SKIPPED"));

        assertThat(entry.proteinG()).isEqualByComparingTo("0.0");
        assertThat(entry.adherence()).isEqualByComparingTo("0.0");
    }

    @Test
    void aDayWithoutAnyMarkedMealHasNoProtein() {
        DailyNutrition.Entry entry = today(days(DailyPeriod.WEEK));

        assertThat(entry.proteinG()).isNull();
        assertThat(entry.adherence()).isEqualByComparingTo("0.0");
    }

    @Test
    void theMealsOfTheDayAddUpAndTheAdherenceIsDoneOverPrescribed() {
        DietAdherence.Day day = new DietAdherence.Day(TODAY, bd("2.5"), 4, 3);

        DailyNutrition.Entry entry = today(
                weekWithToday(day),
                item(TODAY, "DONE"),
                item(TODAY, "PARTIAL"),
                item(TODAY, "DONE"),
                item(TODAY, "SKIPPED"));

        assertThat(entry.proteinG()).isEqualByComparingTo("50.0");
        assertThat(entry.adherence()).isEqualByComparingTo("62.5");
    }

    @Test
    void aDayWithoutAPlanHasNoAdherenceNorProtein() {
        DietAdherence.Day noPlan = new DietAdherence.Day(TODAY, BigDecimal.ZERO, 0, 0);

        DailyNutrition.Entry entry = today(weekWithToday(noPlan));

        assertThat(entry.adherence()).isNull();
        assertThat(entry.proteinG()).isNull();
    }

    @Test
    void itemsOfAnotherDayDoNotCountToday() {
        DailyNutrition.Entry entry = today(weekWithToday(LOGGED_TODAY), item(TODAY.minusDays(1), "DONE"));

        assertThat(entry.proteinG()).isEqualByComparingTo("0.0");
    }

    @Test
    void theWeekHasSevenDaysEndingToday() {
        DailyNutrition.Result result = DailyNutrition.of(DailyPeriod.WEEK, TODAY, days(DailyPeriod.WEEK), List.of());

        assertThat(result.from()).isEqualTo(TODAY.minusDays(6));
        assertThat(result.to()).isEqualTo(TODAY);
        assertThat(result.entries()).hasSize(7);
        assertThat(result.entries().getFirst().from()).isEqualTo(TODAY.minusDays(6));
        assertThat(result.entries().getLast().from()).isEqualTo(TODAY);
        assertThat(result.entries().getLast().to()).isEqualTo(TODAY);
    }

    @Test
    void theMonthHasThirtyDaysEndingToday() {
        DailyNutrition.Result result = DailyNutrition.of(DailyPeriod.MONTH, TODAY, days(DailyPeriod.MONTH), List.of());

        assertThat(result.from()).isEqualTo(TODAY.minusDays(29));
        assertThat(result.entries()).hasSize(30);
        assertThat(result.entries().getLast().to()).isEqualTo(TODAY);
    }

    @Test
    void twelveWeeksAreTwelveBlocksOfSevenDaysTheLastEndingToday() {
        DailyNutrition.Result result =
                DailyNutrition.of(DailyPeriod.TWELVE_WEEKS, TODAY, days(DailyPeriod.TWELVE_WEEKS), List.of());

        assertThat(result.from()).isEqualTo(TODAY.minusDays(83));
        assertThat(result.entries()).hasSize(12);
        assertThat(result.entries().getFirst().from()).isEqualTo(TODAY.minusDays(83));
        assertThat(result.entries().getFirst().to()).isEqualTo(TODAY.minusDays(77));
        assertThat(result.entries().getLast().from()).isEqualTo(TODAY.minusDays(6));
        assertThat(result.entries().getLast().to()).isEqualTo(TODAY);
    }

    @Test
    void aBlockAveragesTheProteinOfTheDaysWithMealsAndAddsUpTheAdherence() {
        List<DietAdherence.Day> days = new ArrayList<>(days(DailyPeriod.TWELVE_WEEKS));
        days.set(days.size() - 1, new DietAdherence.Day(TODAY, bd("4.0"), 4, 4));
        days.set(days.size() - 2, new DietAdherence.Day(TODAY.minusDays(1), bd("1.0"), 4, 1));

        DailyNutrition.Entry block = DailyNutrition.of(
                        DailyPeriod.TWELVE_WEEKS,
                        TODAY,
                        days,
                        List.of(item(TODAY, "DONE"), item(TODAY, "DONE"), item(TODAY.minusDays(1), "PARTIAL")))
                .entries()
                .getLast();

        // (40 + 10) / 2 dias com refeição; adesão 5 de 28 refeições.
        assertThat(block.proteinG()).isEqualByComparingTo("25.0");
        assertThat(block.adherence()).isEqualByComparingTo("17.9");
    }

    @Test
    void thePeriodComesOnlyFromTheContractValues() {
        assertThat(DailyPeriod.fromContract("week")).contains(DailyPeriod.WEEK);
        assertThat(DailyPeriod.fromContract("month")).contains(DailyPeriod.MONTH);
        assertThat(DailyPeriod.fromContract("12w")).contains(DailyPeriod.TWELVE_WEEKS);
        assertThat(DailyPeriod.fromContract("WEEK")).isEmpty();
        assertThat(DailyPeriod.fromContract(null)).isEmpty();
    }

    @Test
    void onlyTheWeekIsFree() {
        assertThat(DailyPeriod.WEEK.freePlan()).isTrue();
        assertThat(DailyPeriod.MONTH.freePlan()).isFalse();
        assertThat(DailyPeriod.TWELVE_WEEKS.freePlan()).isFalse();
    }
}

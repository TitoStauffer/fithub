package com.fithub.nutrition.domain.plan;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** As metas do dia no plano alimentar (DEV-0277). */
class NutritionTargetsTest {

    private static final Instant NOW = Instant.parse("2026-12-02T12:00:00Z");

    private static void assertField(Runnable action, String field) {
        assertThatThrownBy(action::run)
                .isInstanceOf(InvalidMealPlanException.class)
                .extracting(error -> ((InvalidMealPlanException) error).field())
                .isEqualTo(field);
    }

    private static BigDecimal grams(String value) {
        return new BigDecimal(value);
    }

    @Test
    void withoutAnyTargetThereAreNoTargets() {
        assertThat(NutritionTargets.of(null, null, null, null)).isNull();
        assertThat(NutritionTargets.of(2000, null, null, null).kcal()).isEqualTo(2000);
    }

    @Test
    void caloriesGoFromOneToTenThousand() {
        assertThat(NutritionTargets.of(1, null, null, null).kcal()).isEqualTo(1);
        assertThat(NutritionTargets.of(10_000, null, null, null).kcal()).isEqualTo(10_000);
        assertField(() -> NutritionTargets.of(0, null, null, null), "targets.kcal");
        assertField(() -> NutritionTargets.of(10_001, null, null, null), "targets.kcal");
    }

    @Test
    void gramsArePositiveUpToOneThousandWithOneDecimal() {
        NutritionTargets targets = NutritionTargets.of(null, grams("120.25"), grams("1000"), grams("0.05"));
        assertThat(targets.proteinG()).isEqualByComparingTo("120.3");
        assertThat(targets.carbsG()).isEqualByComparingTo("1000.0");
        assertThat(targets.fatG()).isEqualByComparingTo("0.1");
        assertField(() -> NutritionTargets.of(null, grams("0.04"), null, null), "targets.proteinG");
        assertField(() -> NutritionTargets.of(null, null, grams("1000.1"), null), "targets.carbsG");
        assertField(() -> NutritionTargets.of(null, null, null, grams("-1")), "targets.fatG");
    }

    @Test
    void publishingAndEditingWithoutNewTargetsKeepTheCurrentOnes() {
        NutritionTargets targets = NutritionTargets.of(1800, null, null, grams("60"));
        List<Meal.Draft> meals = List.of(new Meal.Draft(
                "Almoço", null, null, List.of(new MealItem(UUID.randomUUID(), grams("100"), null, null))));
        MealPlan draft = MealPlan.newDraft(
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                "Plano",
                LocalDate.of(2026, 12, 1),
                null,
                meals,
                targets,
                NOW);

        MealPlan renamed = draft.editDraft("Outro nome", LocalDate.of(2026, 12, 1), null, meals, NOW);
        assertThat(renamed.current().targets()).isEqualTo(targets);
        MealPlan published = renamed.publish(NOW);
        assertThat(published.current().targets()).isEqualTo(targets);
        MealPlan revised =
                published.edit(1, UUID.randomUUID(), "Revisado", LocalDate.of(2026, 12, 1), null, meals, NOW);
        assertThat(revised.current().number()).isEqualTo(2);
        assertThat(revised.current().targets()).isEqualTo(targets);
    }
}

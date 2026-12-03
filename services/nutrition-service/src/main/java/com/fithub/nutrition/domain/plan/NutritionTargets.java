package com.fithub.nutrition.domain.plan;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Metas opcionais do dia no plano alimentar (DEV-0277): calorias e gramas de proteína, carboidrato e gordura. Servem
 * para a nutricionista ver o quanto falta enquanto monta o plano; o paciente não as vê. Cada meta é opcional; plano sem
 * nenhuma meta fica sem metas.
 *
 * @param kcal de 1 a {@value #MAX_KCAL}
 * @param proteinG maior que zero e até {@value #MAX_GRAMS_VALUE} g, com uma casa
 */
public record NutritionTargets(Integer kcal, BigDecimal proteinG, BigDecimal carbsG, BigDecimal fatG) {

    public static final int MAX_KCAL = 10_000;
    static final int MAX_GRAMS_VALUE = 1_000;
    private static final BigDecimal MAX_GRAMS = BigDecimal.valueOf(MAX_GRAMS_VALUE);

    public NutritionTargets {
        if (kcal != null && (kcal < 1 || kcal > MAX_KCAL)) {
            throw new InvalidMealPlanException("targets.kcal", "A meta de calorias vai de 1 a 10000 kcal.");
        }
        proteinG = grams(proteinG, "targets.proteinG", "proteína");
        carbsG = grams(carbsG, "targets.carbsG", "carboidrato");
        fatG = grams(fatG, "targets.fatG", "gordura");
    }

    /** As metas informadas; sem nenhuma, vazio. */
    public static NutritionTargets of(Integer kcal, BigDecimal proteinG, BigDecimal carbsG, BigDecimal fatG) {
        if (kcal == null && proteinG == null && carbsG == null && fatG == null) {
            return null;
        }
        return new NutritionTargets(kcal, proteinG, carbsG, fatG);
    }

    private static BigDecimal grams(BigDecimal value, String field, String nutrient) {
        if (value == null) {
            return null;
        }
        // Arredonda antes de conferir: 0,04 g vira 0,0 e não passa.
        BigDecimal rounded = value.setScale(1, RoundingMode.HALF_UP);
        if (rounded.signum() <= 0 || rounded.compareTo(MAX_GRAMS) > 0) {
            throw new InvalidMealPlanException(
                    field, "A meta de " + nutrient + " precisa ser maior que zero e ir até 1000 g.");
        }
        return rounded;
    }
}

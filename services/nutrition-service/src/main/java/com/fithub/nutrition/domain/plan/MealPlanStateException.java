package com.fithub.nutrition.domain.plan;

/**
 * A operação não vale no estado atual do plano (ex.: publicar de novo) ou outra edição chegou antes. As duas respondem
 * 409; o {@code reason} da API as separa (DEV-0341).
 */
public final class MealPlanStateException extends RuntimeException {

    private final boolean editConflict;

    public MealPlanStateException(String message) {
        this(message, false);
    }

    private MealPlanStateException(String message, boolean editConflict) {
        super(message);
        this.editConflict = editConflict;
    }

    /** Outra edição ou publicação chegou antes desta (versão base desatualizada ou corrida no banco). */
    public static MealPlanStateException editConflict(String message) {
        return new MealPlanStateException(message, true);
    }

    public boolean editConflict() {
        return editConflict;
    }
}

package com.fithub.training.domain.session;

import com.fithub.training.domain.plan.InvalidPlanException;

/**
 * Filtros opcionais do histórico de treinos (DEV-0282): a letra da divisão e um trecho do nome de um exercício
 * registrado no treino. Vazio não filtra.
 *
 * @param division uma letra de A a Z, em maiúscula
 * @param exercise o trecho, sem diferenciar maiúsculas nem acentos, até {@value #MAX_EXERCISE_LENGTH} caracteres
 */
public record HistoryFilter(String division, String exercise) {

    public static final int MAX_EXERCISE_LENGTH = 120;

    public HistoryFilter {
        division =
                division == null || division.isBlank() ? null : division.strip().toUpperCase(java.util.Locale.ROOT);
        if (division != null && !division.matches("[A-Z]")) {
            throw new InvalidPlanException("division", "A divisão é uma letra de A a Z.");
        }
        exercise = exercise == null || exercise.isBlank() ? null : exercise.strip();
        if (exercise != null && exercise.length() > MAX_EXERCISE_LENGTH) {
            throw new InvalidPlanException("exercise", "O nome buscado pode ter até 120 caracteres.");
        }
    }
}

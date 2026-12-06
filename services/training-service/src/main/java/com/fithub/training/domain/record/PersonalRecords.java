package com.fithub.training.domain.record;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Recordes pessoais por exercício (DEV-0068, FR-53, FR-54): a maior carga e o maior 1RM estimado, calculados das séries
 * registradas e dos lançamentos manuais.
 *
 * <p>Decisões do Agent na ausência do Tito, para revisão: maior carga é a maior carga com ao menos 1 repetição; o 1RM
 * estimado usa a fórmula de Epley ({@code carga × (1 + reps/30)}), só de 1 a 12 repetições (com 1, vale a própria
 * carga). No empate, vale a marca mais antiga.
 */
public final class PersonalRecords {

    public static final int MAX_REPS_FOR_ESTIMATE = 12;

    private PersonalRecords() {}

    /** De onde veio a marca: uma série registrada ou um lançamento manual. */
    public enum Source {
        SET,
        MANUAL
    }

    /**
     * Uma marca feita: carga e repetições numa data.
     *
     * @param sourceId o id da série ou do lançamento manual
     */
    public record Performance(
            UUID exerciseId, BigDecimal loadKg, int reps, LocalDate date, Source source, UUID sourceId) {}

    /**
     * O recorde de um tipo: o valor e a marca que o deu.
     *
     * @param valueKg a carga (maior carga) ou o 1RM estimado
     */
    public record Mark(BigDecimal valueKg, Performance performance) {}

    /** Quantas marcas anteriores de maior carga o recorde traz (DEV-0282). */
    public static final int MAX_PREVIOUS = 5;

    /**
     * Os recordes de um exercício; o 1RM estimado falta quando nenhuma marca tem de 1 a 12 repetições.
     *
     * @param previousMaxLoads as maiores cargas anteriores (DEV-0282): cada dia em que a maior carga subiu antes da
     *     atual, da mais nova para a mais antiga, até {@value #MAX_PREVIOUS}
     */
    public record ExerciseRecords(
            UUID exerciseId, Mark maxLoad, Optional<Mark> estimatedOneRepMax, List<Mark> previousMaxLoads) {

        public ExerciseRecords {
            previousMaxLoads = List.copyOf(previousMaxLoads);
        }
    }

    /** 1RM estimado por Epley, com duas casas; vazio fora de 1 a 12 repetições. */
    public static Optional<BigDecimal> estimatedOneRepMax(BigDecimal loadKg, int reps) {
        if (reps < 1 || reps > MAX_REPS_FOR_ESTIMATE) {
            return Optional.empty();
        }
        if (reps == 1) {
            return Optional.of(loadKg.setScale(2, RoundingMode.HALF_UP));
        }
        BigDecimal factor =
                BigDecimal.ONE.add(BigDecimal.valueOf(reps).divide(BigDecimal.valueOf(30), 10, RoundingMode.HALF_UP));
        return Optional.of(loadKg.multiply(factor).setScale(2, RoundingMode.HALF_UP));
    }

    /** Os recordes de cada exercício, na ordem em que o exercício aparece nas marcas. */
    public static List<ExerciseRecords> of(List<Performance> performances) {
        Map<UUID, List<Performance>> byExercise = new LinkedHashMap<>();
        for (Performance performance : performances) {
            if (performance.reps() >= 1) {
                byExercise
                        .computeIfAbsent(performance.exerciseId(), id -> new ArrayList<>())
                        .add(performance);
            }
        }
        // No empate, a marca mais antiga: quem chegou primeiro ao valor.
        Comparator<Mark> best = Comparator.comparing(Mark::valueKg)
                .thenComparing(mark -> mark.performance().date(), Comparator.reverseOrder());
        return byExercise.entrySet().stream()
                .map(entry -> new ExerciseRecords(
                        entry.getKey(),
                        entry.getValue().stream()
                                .map(performance -> new Mark(performance.loadKg(), performance))
                                .max(best)
                                .orElseThrow(),
                        entry.getValue().stream()
                                .flatMap(performance -> estimatedOneRepMax(performance.loadKg(), performance.reps())
                                        .map(value -> new Mark(value, performance))
                                        .stream())
                                .max(best),
                        previousMaxLoads(entry.getValue())))
                .toList();
    }

    /**
     * As vezes em que a maior carga subiu, por dia: a maior do dia entra se passar a de todos os dias antes. A última é
     * a atual e fica de fora; as outras saem da mais nova para a mais antiga.
     */
    private static List<Mark> previousMaxLoads(List<Performance> performances) {
        Map<LocalDate, Performance> bestOfDay = new TreeMap<>();
        for (Performance performance : performances) {
            bestOfDay.merge(
                    performance.date(),
                    performance,
                    (kept, other) -> other.loadKg().compareTo(kept.loadKg()) > 0 ? other : kept);
        }
        List<Mark> rises = new ArrayList<>();
        BigDecimal top = null;
        for (Performance performance : bestOfDay.values()) {
            if (top == null || performance.loadKg().compareTo(top) > 0) {
                top = performance.loadKg();
                rises.add(new Mark(performance.loadKg(), performance));
            }
        }
        List<Mark> previous = new ArrayList<>(rises.subList(0, rises.size() - 1));
        Collections.reverse(previous);
        return previous.subList(0, Math.min(previous.size(), MAX_PREVIOUS));
    }
}

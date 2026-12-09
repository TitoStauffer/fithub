package com.fithub.training.infrastructure.catalog;

import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Tradução dos valores do exercises-dataset para os grupos musculares e equipamentos do FitHub (DEV-0207), versionada
 * no código. Os valores são os do {@code data/exercises.json} no commit citado no {@code NOTICE} da tradução: 28
 * equipamentos e 19 músculos alvo.
 *
 * <p>Decisões do Agent na ausência do Tito, para revisão:
 *
 * <ul>
 *   <li>o grupo vem só do músculo alvo ({@code target}); os secundários deixariam a busca por grupo cheia de
 *       exercícios que mal trabalham o músculo;
 *   <li>o FitHub não tem um grupo "outro": um alvo fora da tabela deixa o item sem grupo, e a importação o pula e
 *       conta (hoje os 19 alvos do conjunto estão na tabela);
 *   <li>equipamento fora da tabela, ou acessório sem equivalente (bolas, rolo, corda, colete), vira {@code OTHER};
 *       "assisted" é, no conjunto, ajuda de um parceiro, e não máquina, por isso também vira {@code OTHER}.
 * </ul>
 */
final class ExerciseDatasetMapping {

    private ExerciseDatasetMapping() {}

    static final Map<String, MuscleGroup> TARGETS = Map.ofEntries(
            Map.entry("abs", MuscleGroup.ABS),
            Map.entry("abductors", MuscleGroup.GLUTES), // glúteo médio
            Map.entry("adductors", MuscleGroup.ADDUCTORS),
            Map.entry("biceps", MuscleGroup.BICEPS),
            Map.entry("calves", MuscleGroup.CALVES),
            Map.entry("cardiovascular system", MuscleGroup.FULL_BODY),
            Map.entry("delts", MuscleGroup.SHOULDERS),
            Map.entry("forearms", MuscleGroup.FOREARMS),
            Map.entry("glutes", MuscleGroup.GLUTES),
            Map.entry("hamstrings", MuscleGroup.HAMSTRINGS),
            Map.entry("lats", MuscleGroup.BACK),
            Map.entry("levator scapulae", MuscleGroup.NECK),
            Map.entry("pectorals", MuscleGroup.CHEST),
            Map.entry("quads", MuscleGroup.QUADRICEPS),
            Map.entry("serratus anterior", MuscleGroup.CHEST), // como no wger
            Map.entry("spine", MuscleGroup.LOWER_BACK), // eretores da espinha
            Map.entry("traps", MuscleGroup.BACK), // como no wger
            Map.entry("triceps", MuscleGroup.TRICEPS),
            Map.entry("upper back", MuscleGroup.BACK));

    static final Map<String, Equipment> EQUIPMENT = Map.ofEntries(
            Map.entry("assisted", Equipment.OTHER),
            Map.entry("band", Equipment.BAND),
            Map.entry("barbell", Equipment.BARBELL),
            Map.entry("body weight", Equipment.BODYWEIGHT),
            Map.entry("bosu ball", Equipment.OTHER),
            Map.entry("cable", Equipment.CABLE),
            Map.entry("dumbbell", Equipment.DUMBBELL),
            Map.entry("elliptical machine", Equipment.MACHINE),
            Map.entry("ez barbell", Equipment.BARBELL),
            Map.entry("hammer", Equipment.OTHER),
            Map.entry("kettlebell", Equipment.KETTLEBELL),
            Map.entry("leverage machine", Equipment.MACHINE),
            Map.entry("medicine ball", Equipment.OTHER),
            Map.entry("olympic barbell", Equipment.BARBELL),
            Map.entry("resistance band", Equipment.BAND),
            Map.entry("roller", Equipment.OTHER),
            Map.entry("rope", Equipment.OTHER),
            Map.entry("skierg machine", Equipment.MACHINE),
            Map.entry("sled machine", Equipment.MACHINE),
            Map.entry("smith machine", Equipment.MACHINE),
            Map.entry("stability ball", Equipment.OTHER),
            Map.entry("stationary bike", Equipment.MACHINE),
            Map.entry("stepmill machine", Equipment.MACHINE),
            Map.entry("tire", Equipment.OTHER),
            Map.entry("trap bar", Equipment.BARBELL),
            Map.entry("upper body ergometer", Equipment.MACHINE),
            Map.entry("weighted", Equipment.OTHER),
            Map.entry("wheel roller", Equipment.OTHER));

    /** O grupo do músculo alvo; vazio quando o alvo não está na tabela. */
    static Set<MuscleGroup> muscleGroups(String target) {
        MuscleGroup group = target == null ? null : TARGETS.get(key(target));
        return group == null ? Set.of() : Set.of(group);
    }

    /** O equipamento da tabela; {@code OTHER} quando ele não está nela. */
    static Equipment equipment(String equipment) {
        return equipment == null ? Equipment.OTHER : EQUIPMENT.getOrDefault(key(equipment), Equipment.OTHER);
    }

    /** Os passos numerados, um por linha ({@code 1. ...\n2. ...}), ou {@code null} sem passos. */
    static String instructions(List<String> steps) {
        List<String> texts = steps == null
                ? List.of()
                : steps.stream()
                        .filter(step -> step != null && !step.isBlank())
                        .map(String::strip)
                        .toList();
        if (texts.isEmpty()) {
            return null;
        }
        return IntStream.range(0, texts.size())
                .mapToObj(i -> (i + 1) + ". " + texts.get(i))
                .collect(Collectors.joining("\n"));
    }

    private static String key(String value) {
        return value.strip().toLowerCase(Locale.ROOT);
    }
}

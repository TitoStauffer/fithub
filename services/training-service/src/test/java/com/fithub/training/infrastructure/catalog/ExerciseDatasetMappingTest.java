package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Tabela de tradução do exercises-dataset para os grupos e equipamentos do FitHub (DEV-0207): os 28 equipamentos e os
 * 19 músculos alvo do conjunto, um por um, e o que fica de fora.
 */
class ExerciseDatasetMappingTest {

    @ParameterizedTest
    @CsvSource({
        "assisted, OTHER",
        "band, BAND",
        "barbell, BARBELL",
        "body weight, BODYWEIGHT",
        "bosu ball, OTHER",
        "cable, CABLE",
        "dumbbell, DUMBBELL",
        "elliptical machine, MACHINE",
        "ez barbell, BARBELL",
        "hammer, OTHER",
        "kettlebell, KETTLEBELL",
        "leverage machine, MACHINE",
        "medicine ball, OTHER",
        "olympic barbell, BARBELL",
        "resistance band, BAND",
        "roller, OTHER",
        "rope, OTHER",
        "skierg machine, MACHINE",
        "sled machine, MACHINE",
        "smith machine, MACHINE",
        "stability ball, OTHER",
        "stationary bike, MACHINE",
        "stepmill machine, MACHINE",
        "tire, OTHER",
        "trap bar, BARBELL",
        "upper body ergometer, MACHINE",
        "weighted, OTHER",
        "wheel roller, OTHER"
    })
    void eachEquipmentOfTheDatasetHasItsPlace(String equipment, Equipment expected) {
        assertThat(ExerciseDatasetMapping.EQUIPMENT).containsKey(equipment);
        assertThat(ExerciseDatasetMapping.equipment(equipment)).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({
        "abs, ABS",
        "abductors, GLUTES",
        "adductors, ADDUCTORS",
        "biceps, BICEPS",
        "calves, CALVES",
        "cardiovascular system, FULL_BODY",
        "delts, SHOULDERS",
        "forearms, FOREARMS",
        "glutes, GLUTES",
        "hamstrings, HAMSTRINGS",
        "lats, BACK",
        "levator scapulae, NECK",
        "pectorals, CHEST",
        "quads, QUADRICEPS",
        "serratus anterior, CHEST",
        "spine, LOWER_BACK",
        "traps, BACK",
        "triceps, TRICEPS",
        "upper back, BACK"
    })
    void eachTargetMuscleOfTheDatasetBecomesOneGroup(String target, MuscleGroup expected) {
        assertThat(ExerciseDatasetMapping.muscleGroups(target)).containsExactly(expected);
    }

    @Test
    void theTablesHaveExactlyTheValuesOfTheDataset() {
        assertThat(ExerciseDatasetMapping.EQUIPMENT).hasSize(28);
        assertThat(ExerciseDatasetMapping.TARGETS).hasSize(19);
    }

    @Test
    void whatIsOutsideTheTableBecomesOtherOrNoGroup() {
        assertThat(ExerciseDatasetMapping.equipment("trampoline")).isEqualTo(Equipment.OTHER);
        assertThat(ExerciseDatasetMapping.equipment(null)).isEqualTo(Equipment.OTHER);
        // Maiúsculas e espaços nas pontas não tiram o valor da tabela.
        assertThat(ExerciseDatasetMapping.equipment(" Smith Machine ")).isEqualTo(Equipment.MACHINE);
        assertThat(ExerciseDatasetMapping.muscleGroups(" Pectorals")).containsExactly(MuscleGroup.CHEST);
        // O FitHub não tem um grupo "outro": sem grupo, a importação pula o item.
        assertThat(ExerciseDatasetMapping.muscleGroups("hip flexors")).isEmpty();
        assertThat(ExerciseDatasetMapping.muscleGroups(null)).isEmpty();
    }

    @Test
    void theInstructionsAreTheNumberedStepsOnePerLine() {
        assertThat(ExerciseDatasetMapping.instructions(List.of(" Deite no banco. ", "Desça a barra.", "Suba.")))
                .isEqualTo("1. Deite no banco.\n2. Desça a barra.\n3. Suba.");
        assertThat(ExerciseDatasetMapping.instructions(List.of())).isNull();
        assertThat(ExerciseDatasetMapping.instructions(null)).isNull();
        // Passo vazio não vira número sem texto.
        assertThat(ExerciseDatasetMapping.instructions(Arrays.asList("Um.", null, " ", "Dois.")))
                .isEqualTo("1. Um.\n2. Dois.");
        assertThat(ExerciseDatasetMapping.instructions(Arrays.asList(" ", null)))
                .isNull();
    }
}

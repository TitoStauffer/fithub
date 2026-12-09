package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.training.application.ExerciseDatasetSource;
import com.fithub.training.application.ExerciseSourceUnavailableException;
import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Leitura do clone do exercises-dataset e da tradução (DEV-0207), sem Spring nem contêiner, com uma amostra fictícia:
 * o formato, o GIF só dentro do clone e as falhas que param antes de entregar qualquer item.
 */
class ExerciseDatasetFilesTest {

    /** Um GIF de 1 pixel, fictício. */
    static final byte[] GIF = {
        'G', 'I', 'F', '8', '9', 'a', 1, 0, 1, 0, 0, 0, 0, ',', 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 0, ';'
    };

    @TempDir
    Path work;

    private Path clone;
    private Path translations;

    @BeforeEach
    void createClone() throws IOException {
        clone = Files.createDirectories(work.resolve("clone"));
        Files.createDirectories(clone.resolve("data"));
        Files.createDirectories(clone.resolve("videos"));
        translations = Files.createDirectories(work.resolve("traducao"));
    }

    private void dataset(String json) throws IOException {
        Files.writeString(clone.resolve("data/exercises.json"), json, StandardCharsets.UTF_8);
    }

    private void translation(String part, String json) throws IOException {
        Files.writeString(translations.resolve("pt-BR." + part + ".json"), json, StandardCharsets.UTF_8);
    }

    private void gifAt(String relative) throws IOException {
        Path file = work.resolve(relative);
        Files.createDirectories(file.getParent());
        Files.write(file, GIF);
    }

    private ExerciseDatasetFiles source(String directory) {
        return new ExerciseDatasetFiles(
                new ExerciseDatasetSettings(true, directory, true, translations.toUri() + "pt-BR.*.json"));
    }

    private List<ExerciseDatasetSource.Entry> read() {
        List<ExerciseDatasetSource.Entry> entries = new ArrayList<>();
        source(clone.toString()).forEach(entries::add);
        return entries;
    }

    private static String item(String id, String equipment, String target, String gifUrl) {
        return """
                {"id": "%s", "name": "fictional move %s", "category": "chest", "body_part": "chest",
                 "equipment": "%s", "target": "%s", "secondary_muscles": ["triceps"], "gif_url": "%s",
                 "instruction_steps": {"en": ["Do it."]}, "attribution": "fictional"}
                """.formatted(id, id, equipment, target, gifUrl);
    }

    @Test
    void readsEachItemWithThePortugueseOfTheVersionedPartsAndTheGifInsideTheClone() throws IOException {
        dataset("[" + item("9001", "barbell", "pectorals", "videos/9001-abc.gif") + ","
                + item("9002", "stability ball", "abs", "videos/9002-def.gif") + "]");
        // Duas partes, como as versionadas; campos a mais são ignorados.
        translation("1", """
                [{"id": "9001", "nameEn": "fictional move 9001", "name": "Movimento fictício",
                  "steps": ["Deite no banco.", "Empurre a barra."]}]
                """);
        translation("2", """
                [{"id": "9002", "nameEn": "fictional move 9002", "name": "Outro movimento", "steps": ["Contraia."]}]
                """);
        gifAt("clone/videos/9001-abc.gif");

        List<ExerciseDatasetSource.Entry> entries = read();

        assertThat(entries).hasSize(2);
        ExerciseDatasetSource.Entry first = entries.get(0);
        assertThat(first.externalId()).isEqualTo("9001");
        assertThat(first.name()).isEqualTo("Movimento fictício");
        assertThat(first.instructions()).isEqualTo("1. Deite no banco.\n2. Empurre a barra.");
        assertThat(first.muscleGroups()).containsExactly(MuscleGroup.CHEST);
        assertThat(first.equipment()).isEqualTo(Equipment.BARBELL);
        assertThat(first.license()).isEqualTo("MIT");
        assertThat(first.author()).isEqualTo("Hasan Emir Yıldırım");
        assertThat(first.gif()).isEqualTo(clone.resolve("videos/9001-abc.gif").toRealPath());
        assertThat(first.mediaLicense()).isEqualTo("Gym visual");
        assertThat(first.mediaAuthor()).isEqualTo("© Gym visual — https://gymvisual.com/");
        ExerciseDatasetSource.Entry second = entries.get(1);
        assertThat(second.name()).isEqualTo("Outro movimento");
        assertThat(second.equipment()).isEqualTo(Equipment.OTHER);
        // O GIF falta no clone: o item vem sem ele.
        assertThat(second.gif()).isNull();
    }

    @Test
    void anItemWithoutTranslationComesWithoutNameForTheImportToSkip() throws IOException {
        dataset("[" + item("9001", "barbell", "pectorals", "") + "," + item("9003", "cable", "lats", "") + "]");
        translation("1", "[{\"id\": \"9001\", \"name\": \"Movimento fictício\", \"steps\": [\"Um.\"]}]");

        List<ExerciseDatasetSource.Entry> entries = read();

        assertThat(entries).extracting(ExerciseDatasetSource.Entry::name).containsExactly("Movimento fictício", null);
        assertThat(entries.get(1).instructions()).isNull();
    }

    @Test
    void onlyARegularGifInsideTheCloneIsSent() throws IOException {
        gifAt("clone/videos/ok.gif");
        gifAt("fora.gif");
        gifAt("clone/videos/pasta.gif/dentro.gif");
        Files.write(clone.resolve("videos/texto.txt"), GIF);
        Path root = clone.toAbsolutePath().normalize();

        assertThat(ExerciseDatasetFiles.gif(root, "videos/ok.gif")).isNotNull();
        // Fora do clone, por .. ou por caminho absoluto.
        assertThat(ExerciseDatasetFiles.gif(root, "../fora.gif")).isNull();
        assertThat(ExerciseDatasetFiles.gif(root, "videos/../../fora.gif")).isNull();
        assertThat(ExerciseDatasetFiles.gif(root, work.resolve("fora.gif").toString()))
                .isNull();
        // Não é .gif, é uma pasta, falta ou não há caminho.
        assertThat(ExerciseDatasetFiles.gif(root, "videos/texto.txt")).isNull();
        assertThat(ExerciseDatasetFiles.gif(root, "videos/pasta.gif")).isNull();
        assertThat(ExerciseDatasetFiles.gif(root, "videos/falta.gif")).isNull();
        assertThat(ExerciseDatasetFiles.gif(root, null)).isNull();
    }

    @Test
    void aMissingOrBrokenCloneOrTranslationStopsBeforeTheFirstItem() throws IOException {
        translation("1", "[{\"id\": \"9001\", \"name\": \"Movimento fictício\", \"steps\": [\"Um.\"]}]");
        List<ExerciseDatasetSource.Entry> delivered = new ArrayList<>();

        // Sem pasta, pasta que não existe e clone sem o arquivo.
        assertThatThrownBy(() -> source(" ").forEach(delivered::add))
                .isInstanceOf(ExerciseSourceUnavailableException.class);
        assertThatThrownBy(() -> source(null).forEach(delivered::add))
                .isInstanceOf(ExerciseSourceUnavailableException.class);
        assertThatThrownBy(() -> source(work.resolve("nada").toString()).forEach(delivered::add))
                .isInstanceOf(ExerciseSourceUnavailableException.class);
        assertThatThrownBy(() -> source(clone.toString()).forEach(delivered::add))
                .isInstanceOf(ExerciseSourceUnavailableException.class);

        // Fora do formato e vazio: um conjunto vazio aposentaria o wger e deixaria o catálogo sem nada.
        for (String broken : new String[] {"{\"id\": \"9001\"}", "[{\"id\": ", "[]", "[null]", "null"}) {
            dataset(broken);
            assertThatThrownBy(() -> source(clone.toString()).forEach(delivered::add))
                    .as(broken)
                    .isInstanceOf(ExerciseSourceUnavailableException.class);
        }

        // Sem nenhuma parte da tradução, ou com uma fora do formato.
        dataset("[" + item("9001", "barbell", "pectorals", "") + "]");
        Files.delete(translations.resolve("pt-BR.1.json"));
        assertThatThrownBy(() -> source(clone.toString()).forEach(delivered::add))
                .isInstanceOf(ExerciseSourceUnavailableException.class);
        for (String broken : new String[] {"[]", "[null]", "null", "{\"id\": \"9001\""}) {
            translation("1", broken);
            assertThatThrownBy(() -> source(clone.toString()).forEach(delivered::add))
                    .as(broken)
                    .isInstanceOf(ExerciseSourceUnavailableException.class);
        }

        assertThat(delivered).isEmpty();
    }

    /** O padrão do application.yml acha as partes versionadas: um id do conjunto vem com o nome em português. */
    @Test
    void theDefaultPatternFindsTheVersionedPartsOnTheClasspath() throws IOException {
        dataset("[" + item("0001", "body weight", "abs", "") + "]");
        List<ExerciseDatasetSource.Entry> entries = new ArrayList<>();

        new ExerciseDatasetFiles(new ExerciseDatasetSettings(
                        true, clone.toString(), false, "classpath*:catalog/exercises-dataset.pt-BR.*.json"))
                .forEach(entries::add);

        assertThat(entries).singleElement().satisfies(entry -> {
            assertThat(entry.name()).isNotBlank().isNotEqualTo("fictional move 0001");
            assertThat(entry.instructions()).startsWith("1. ");
        });
    }
}

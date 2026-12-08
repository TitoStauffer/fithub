package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Formato do arquivo versionado da tradução do exercises-dataset (DEV-0313), que a importação (DEV-0207) lê: ids
 * únicos, campos obrigatórios, nomes únicos e tamanhos dentro da tabela {@code exercise} (nome até 120, instruções até
 * 4000). O arquivo leva só texto: nenhum campo de mídia (ADR-018).
 */
class ExerciseDatasetTranslationTest {

    private static final String FILE = "/catalog/exercises-dataset.pt-BR.json";
    private static final Set<String> FIELDS = Set.of("id", "nameEn", "name", "steps");
    private static final int DATASET_SIZE = 1324;

    @Test
    void theTranslationCoversTheWholeDatasetWithUniqueIdsAndNames() throws IOException {
        List<JsonNode> items = read();

        assertThat(items).hasSize(DATASET_SIZE);
        Set<String> ids = new HashSet<>();
        Set<String> names = new HashSet<>();
        for (JsonNode item : items) {
            assertThat(ids.add(item.get("id").asString()))
                    .as("id repetido: %s", item.get("id"))
                    .isTrue();
            assertThat(names.add(item.get("name").asString().toLowerCase(Locale.ROOT)))
                    .as("nome repetido: %s", item.get("name"))
                    .isTrue();
        }
    }

    @Test
    void everyItemHasOnlyTextFieldsWithinTheExerciseTableLimits() throws IOException {
        for (JsonNode item : read()) {
            String id = item.path("id").asString("");
            assertThat(fieldsOf(item)).as("campos de %s", id).isEqualTo(FIELDS);
            assertThat(id).matches("[0-9a-zA-Z-]{1,200}");
            assertThat(item.get("nameEn").asString()).as("nameEn de %s", id).isNotBlank();
            String name = item.get("name").asString();
            assertThat(name).as("nome de %s", id).isNotBlank().hasSizeLessThanOrEqualTo(120);
            JsonNode steps = item.get("steps");
            assertThat(steps.isArray() && !steps.isEmpty())
                    .as("passos de %s", id)
                    .isTrue();
            List<String> texts = IntStream.range(0, steps.size())
                    .mapToObj(i -> steps.get(i).asString())
                    .toList();
            assertThat(texts)
                    .as("passos de %s", id)
                    .allSatisfy(s -> assertThat(s)
                            .isNotBlank()
                            .doesNotContainIgnoringCase(".gif")
                            .doesNotContain("http"));
            // As instruções do catálogo são os passos numerados, um por linha.
            String instructions = String.join(
                    "\n",
                    IntStream.range(0, texts.size())
                            .mapToObj(i -> (i + 1) + ". " + texts.get(i))
                            .toList());
            assertThat(instructions).as("instruções de %s", id).hasSizeLessThanOrEqualTo(4000);
        }
    }

    private static Set<String> fieldsOf(JsonNode item) {
        return new HashSet<>(item.propertyNames());
    }

    private static List<JsonNode> read() throws IOException {
        try (InputStream in = ExerciseDatasetTranslationTest.class.getResourceAsStream(FILE)) {
            assertThat(in).as(FILE).isNotNull();
            JsonNode root = JsonMapper.builder().build().readTree(in);
            assertThat(root.isArray()).isTrue();
            return IntStream.range(0, root.size()).mapToObj(root::get).toList();
        }
    }
}

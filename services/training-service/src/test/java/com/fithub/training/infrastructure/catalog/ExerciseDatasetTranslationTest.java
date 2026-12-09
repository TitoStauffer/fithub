package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Formato das partes versionadas da tradução do exercises-dataset (DEV-0313), que a importação (DEV-0207) lê: ids e
 * nomes únicos entre as partes, campos obrigatórios e tamanhos dentro da tabela {@code exercise} (nome até 120,
 * instruções até 4000). As partes levam só texto: nenhum campo de mídia (ADR-018). Juntas, as três partes têm os 1.324
 * exercícios do conjunto (DEV-0336).
 */
class ExerciseDatasetTranslationTest {

    private static final List<String> PARTS = List.of(
            "/catalog/exercises-dataset.pt-BR.1.json",
            "/catalog/exercises-dataset.pt-BR.2.json",
            "/catalog/exercises-dataset.pt-BR.3.json");
    private static final int DATASET_SIZE = 1324;
    private static final Set<String> FIELDS = Set.of("id", "nameEn", "name", "steps");

    @Test
    void thePartsCoverTheWholeDatasetWithUniqueIdsAndNames() throws IOException {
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
        List<JsonNode> items = new ArrayList<>();
        for (String part : PARTS) {
            try (InputStream in = ExerciseDatasetTranslationTest.class.getResourceAsStream(part)) {
                assertThat(in).as(part).isNotNull();
                JsonNode root = JsonMapper.builder().build().readTree(in);
                assertThat(root.isArray()).as(part).isTrue();
                IntStream.range(0, root.size()).mapToObj(root::get).forEach(items::add);
            }
        }
        return items;
    }
}

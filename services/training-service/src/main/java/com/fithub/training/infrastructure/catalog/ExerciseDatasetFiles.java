package com.fithub.training.infrastructure.catalog;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fithub.training.application.ExerciseDatasetSource;
import com.fithub.training.application.ExerciseSourceUnavailableException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Consumer;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Lê o exercises-dataset de um clone local ({@code data/exercises.json} e os GIFs) e o português das partes
 * versionadas da tradução (DEV-0207, ADR-018). Lê tudo antes de entregar o primeiro item: um arquivo fora do formato
 * não deixa a importação pela metade.
 *
 * <p>O caminho do GIF vem do arquivo do conjunto: só um {@code .gif} comum dentro do clone vale, para nada de fora
 * dele subir para o bucket público.
 */
@Component
class ExerciseDatasetFiles implements ExerciseDatasetSource {

    static final String SOURCE = "exercises-dataset";

    /** Licença e autor do texto (o aviso MIT do conjunto, no {@code NOTICE} ao lado da tradução). */
    static final String TEXT_LICENSE = "MIT";

    static final String TEXT_AUTHOR = "Hasan Emir Yıldırım";

    /** Crédito da mídia que o conjunto pede junto de cada GIF (ADR-018). */
    static final String MEDIA_LICENSE = "Gym visual";

    static final String MEDIA_AUTHOR = "© Gym visual — https://gymvisual.com/";

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ExerciseDatasetSettings settings;
    private final ResourcePatternResolver resources = new PathMatchingResourcePatternResolver();

    ExerciseDatasetFiles(ExerciseDatasetSettings settings) {
        this.settings = settings;
    }

    @Override
    public String name() {
        return SOURCE;
    }

    @Override
    public void forEach(Consumer<Entry> consumer) {
        Path root = root();
        List<Item> items = items(root.resolve("data").resolve("exercises.json"));
        Map<String, Translation> portuguese = translations();
        for (Item item : items) {
            consumer.accept(toEntry(root, item, portuguese.get(item.id())));
        }
    }

    private Path root() {
        String directory = settings.directory();
        if (directory == null || directory.isBlank()) {
            throw new ExerciseSourceUnavailableException("Informe a pasta do clone do exercises-dataset.");
        }
        // Uma pasta que não existe para na leitura do data/exercises.json.
        return Path.of(directory).toAbsolutePath().normalize();
    }

    private static List<Item> items(Path file) {
        Item[] items;
        try (InputStream input = Files.newInputStream(file)) {
            items = JSON.readValue(input, Item[].class);
        } catch (IOException | JacksonException failure) {
            // Só o tipo do erro: a mensagem do Jackson pode trazer trechos do arquivo.
            throw new ExerciseSourceUnavailableException(
                    "O data/exercises.json do clone falta ou está fora do formato: "
                            + failure.getClass().getSimpleName(),
                    failure);
        }
        List<Item> valid = items == null
                ? List.of()
                : Arrays.stream(items).filter(Objects::nonNull).toList();
        // Um conjunto vazio aposentaria o wger e deixaria o catálogo sem nada.
        if (valid.isEmpty()) {
            throw new ExerciseSourceUnavailableException("O data/exercises.json do clone está vazio.");
        }
        return valid;
    }

    /** O português por id do conjunto, de todas as partes; o teste do formato garante ids únicos entre elas. */
    private Map<String, Translation> translations() {
        Resource[] parts;
        try {
            parts = resources.getResources(settings.translations());
        } catch (IOException failure) {
            throw new ExerciseSourceUnavailableException(
                    "A tradução do exercises-dataset não foi encontrada.", failure);
        }
        Map<String, Translation> byId = new HashMap<>();
        for (Resource part : parts) {
            try (InputStream input = part.getInputStream()) {
                Translation[] translations = JSON.readValue(input, Translation[].class);
                if (translations != null) {
                    Arrays.stream(translations)
                            .filter(Objects::nonNull)
                            .forEach(translation -> byId.putIfAbsent(translation.id(), translation));
                }
            } catch (IOException | JacksonException failure) {
                throw new ExerciseSourceUnavailableException(
                        "Uma parte da tradução está fora do formato: "
                                + failure.getClass().getSimpleName(),
                        failure);
            }
        }
        // Sem a tradução, todo item seria pulado e o wger aposentado deixaria o catálogo vazio.
        if (byId.isEmpty()) {
            throw new ExerciseSourceUnavailableException("A tradução do exercises-dataset não foi encontrada.");
        }
        return byId;
    }

    static Entry toEntry(Path root, Item item, Translation translation) {
        return new Entry(
                item.id(),
                translation == null ? null : translation.name(),
                ExerciseDatasetMapping.muscleGroups(item.target()),
                ExerciseDatasetMapping.equipment(item.equipment()),
                translation == null ? null : ExerciseDatasetMapping.instructions(translation.steps()),
                TEXT_LICENSE,
                TEXT_AUTHOR,
                gif(root, item.gifUrl()),
                MEDIA_LICENSE,
                MEDIA_AUTHOR);
    }

    /**
     * O GIF dentro do clone, ou {@code null} quando ele falta, não é um arquivo {@code .gif} ou fica fora do clone
     * (por {@code ..}, caminho absoluto ou link simbólico).
     */
    static Path gif(Path root, String relative) {
        if (relative == null || !relative.endsWith(".gif")) {
            return null;
        }
        try {
            Path file = root.resolve(relative).toRealPath();
            if (!file.startsWith(root.toRealPath()) || !Files.isRegularFile(file)) {
                return null;
            }
            return file;
        } catch (IOException | InvalidPathException missing) {
            return null;
        }
    }

    // Formato do data/exercises.json do conjunto e das partes da tradução; campos desconhecidos são ignorados.

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Item(
            String id,
            String equipment,
            String target,
            @JsonProperty("gif_url") String gifUrl) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Translation(String id, String name, List<String> steps) {}
}

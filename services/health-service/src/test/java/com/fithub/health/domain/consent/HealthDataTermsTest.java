package com.fithub.health.domain.consent;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * O texto do termo dos dados de saúde que o app mostra é o mesmo do documento legal (DEV-0317): mudar um sem o outro
 * derruba este teste.
 */
class HealthDataTermsTest {

    private static final String DOCUMENT = "docs/00-oficial/legal/termo-dados-de-saude.md";

    private static Path repositoryFile() {
        Path directory = Path.of("").toAbsolutePath();
        while (directory != null && !Files.exists(directory.resolve(DOCUMENT))) {
            directory = directory.getParent();
        }
        assertThat(directory).as("raiz do repositório com " + DOCUMENT).isNotNull();
        return directory.resolve(DOCUMENT);
    }

    @Test
    void theTextIsTheSameAsTheLegalDocument() throws IOException {
        String quoted = Files.readAllLines(repositoryFile(), StandardCharsets.UTF_8).stream()
                .filter(line -> line.startsWith("> "))
                .map(line -> line.substring(2).strip())
                .collect(Collectors.joining(" "));

        assertThat(quoted).isEqualTo(HealthDataTerms.CURRENT_TEXT);
    }

    @Test
    void onlyTheCurrentVersionIsCurrent() {
        assertThat(HealthDataTerms.isCurrent(HealthDataTerms.CURRENT_VERSION)).isTrue();
        assertThat(HealthDataTerms.isCurrent("v0")).isFalse();
        assertThat(HealthDataTerms.isCurrent("v1")).isFalse();
        assertThat(HealthDataTerms.isCurrent(null)).isFalse();
    }
}

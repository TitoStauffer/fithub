package com.fithub.nutrition;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.testing.wording.ClientWording;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Nenhuma mensagem do nutrition-service diz "cliente" (DEV-0365, PRD "Termo por profissão"): o serviço só atende o
 * nutricionista, que lê "paciente", e a própria pessoa lê "você".
 */
class DisplayedWordingTest {

    /** O que diz "cliente" de propósito. */
    private static final Set<String> ALLOWED = Set.of(
            // A descrição da métrica é para quem opera o serviço, não para a pessoa.
            "com/fithub/nutrition/infrastructure/metrics/NutritionMetrics.java");

    @Test
    void noShownMessageUsesTheInternalWord() {
        assertThat(ClientWording.findIn(Path.of("src/main/java"), ALLOWED)).isEmpty();
    }
}

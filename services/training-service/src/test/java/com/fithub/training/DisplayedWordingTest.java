package com.fithub.training;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.testing.wording.ClientWording;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Nenhuma mensagem do training-service diz "cliente" (DEV-0365, PRD "Termo por profissão"): o serviço só atende o
 * personal, que lê "aluno", e a própria pessoa lê "você".
 */
class DisplayedWordingTest {

    /** O que diz "cliente" de propósito. */
    private static final Set<String> ALLOWED = Set.of(
            // A descrição da métrica é para quem opera o serviço, não para a pessoa.
            "com/fithub/training/infrastructure/metrics/TrainingMetrics.java");

    @Test
    void noShownMessageUsesTheInternalWord() {
        assertThat(ClientWording.findIn(Path.of("src/main/java"), ALLOWED)).isEmpty();
    }
}

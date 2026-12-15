package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.testing.wording.ClientWording;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Nenhuma mensagem do client-service diz "cliente" (DEV-0360, PRD "Termo por profissão"): o profissional lê "aluno",
 * "paciente" ou "aluno ou paciente", e a própria pessoa lê "você".
 */
class DisplayedWordingTest {

    /** O que diz "cliente" de propósito. */
    private static final Set<String> ALLOWED = Set.of(
            // A área do admin: lá "cliente" é o papel da conta na plataforma (identidade-visual.md).
            "com/fithub/client/application/ManagePlusCourtesy.java",
            "com/fithub/client/interfaces/rest/AdminAccountController.java",
            // A descrição da métrica é para quem opera o serviço, não para a pessoa.
            "com/fithub/client/infrastructure/metrics/LinkMetrics.java");

    @Test
    void noShownMessageUsesTheInternalWord() {
        assertThat(ClientWording.findIn(Path.of("src/main/java"), ALLOWED)).isEmpty();
    }
}

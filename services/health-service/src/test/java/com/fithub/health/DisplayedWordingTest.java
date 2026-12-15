package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.testing.wording.ClientWording;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Nenhuma mensagem do health-service diz "cliente" (DEV-0360, PRD "Termo por profissão"): o profissional lê o termo
 * do tipo do vínculo ("aluno" ou "paciente"), ou "aluno ou paciente" sem vínculo, e a própria pessoa lê "você".
 */
class DisplayedWordingTest {

    @Test
    void noShownMessageUsesTheInternalWord() {
        assertThat(ClientWording.findIn(Path.of("src/main/java"), Set.of())).isEmpty();
    }
}

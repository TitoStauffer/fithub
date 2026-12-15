package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.testing.wording.ClientWording;
import java.nio.file.Path;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Nenhuma mensagem do account-service diz "cliente" (DEV-0360, PRD "Termo por profissão"). Os planos dizem "alunos
 * ou pacientes ativos"; "cliente" fica no código, na documentação do OpenAPI e nos logs.
 */
class DisplayedWordingTest {

    @Test
    void noShownMessageUsesTheInternalWord() {
        assertThat(ClientWording.findIn(Path.of("src/main/java"), Set.of())).isEmpty();
    }
}

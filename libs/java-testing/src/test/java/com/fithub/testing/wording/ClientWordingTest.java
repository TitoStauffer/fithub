package com.fithub.testing.wording;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ClientWordingTest {

    @TempDir
    Path dir;

    @Test
    void aMessageOrTextBlockWithTheInternalWordIsFound() {
        String source = """
                class A {
                    void a() {
                        throw new IllegalStateException("Cliente não encontrado.");
                    }
                    String b = \"""
                            Os dados dos clientes.
                            \""";
                    @NotBlank(message = "Informe o cliente.")
                    String c;
                }
                """;

        List<String> found = ClientWording.findInSource(source);

        assertThat(found).hasSize(3);
        assertThat(found.get(0)).isEqualTo("3: \"Cliente não encontrado.\"");
        assertThat(found.get(1)).startsWith("5: \"\"\"").contains("Os dados dos clientes.");
        assertThat(found.get(2)).isEqualTo("8: \"Informe o cliente.\"");
    }

    @Test
    void commentsOpenApiLogsAndDeadLettersAreNotShownToThePerson() {
        String source = """
                /** O "cliente". */
                @Tag(name = "Clientes", description = "Do cliente (e do profissional)")
                class A {
                    // o "cliente"
                    @Operation(summary = "Lê o cliente", responses = {
                        @ApiResponse(responseCode = "404", description = "Sem o cliente :) (ou ele não existe).")
                    })
                    void a() {
                        log.warn("Falha do cliente ({})", id);
                        LOG.info("cliente");
                        throw new AmqpRejectAndDontRequeueException("Evento do cliente fora do contrato.");
                    }
                    @io.swagger.v3.oas.annotations.media.Schema(description = "O cliente.")
                    String b = "ClienteAtualizado";
                    String c = "clientId";
                }
                """;

        assertThat(ClientWording.findInSource(source)).isEmpty();
    }

    @Test
    void aQuoteInsideACharacterOrEscapedLiteralDoesNotOpenAnotherString() {
        String source = """
                class A {
                    char q = '"';
                    String e = "aspas \\" e (parêntese";
                    String f = "O cliente.";
                }
                """;

        assertThat(ClientWording.findInSource(source)).containsExactly("4: \"O cliente.\"");
    }

    @Test
    void theFolderIsWalkedAndSkippedFilesStayOut() throws IOException {
        Files.createDirectories(dir.resolve("com/x/admin"));
        Files.writeString(dir.resolve("com/x/Shown.java"), "class Shown { String a = \"Um cliente.\"; }\n");
        Files.writeString(dir.resolve("com/x/admin/Admin.java"), "class Admin { String a = \"O cliente.\"; }\n");
        Files.writeString(dir.resolve("com/x/notes.txt"), "\"O cliente.\"\n");

        assertThat(ClientWording.findIn(dir, Set.of("com/x/admin/Admin.java")))
                .containsExactly("com/x/Shown.java:1: \"Um cliente.\"");
    }
}

package com.fithub.testing.wording;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Varredura do texto que um serviço exibe (DEV-0360): nenhum literal de {@code src/main/java} diz "cliente". O termo é
 * o da profissão ("aluno", "paciente") ou "você" (PRD, "Termo por profissão"); "cliente" é só o nome interno.
 *
 * <p>Ficam de fora o que não chega à pessoa: comentários, a documentação do OpenAPI (as anotações do springdoc), as
 * chamadas de log e a mensagem da {@code AmqpRejectAndDontRequeueException}, que vai para a fila de mensagens mortas.
 * Arquivo que diz "cliente" de propósito (a área do admin, onde é o papel da conta, e a descrição das métricas) entra
 * na lista de exceções do teste do serviço, com o motivo.
 */
public final class ClientWording {

    /** As anotações do springdoc: o texto delas é documentação da API, não mensagem para a pessoa. */
    private static final Pattern IGNORED_CALL = Pattern.compile("@(?:[\\w.]+\\.)?(?:Operation|Schema|ArraySchema"
            + "|ApiResponses?|Tag|Parameters?|ExampleObject|Content|RequestBody|Header)\\s*\\("
            + "|\\b(?:log|LOG|logger|LOGGER)\\s*\\.\\s*\\w+\\s*\\("
            + "|\\bAmqpRejectAndDontRequeueException\\s*\\(");

    /** "cliente" ou "clientes" como palavra: "ClienteAtualizado" (nome de evento) e "clientId" não contam. */
    private static final Pattern CLIENT = Pattern.compile("(?iu)(?<![\\p{L}\\p{N}_])clientes?(?![\\p{L}\\p{N}_])");

    private ClientWording() {}

    /**
     * Os literais de {@code sources} que dizem "cliente", como {@code caminho:linha: texto}, fora dos arquivos de
     * {@code skipped} (caminhos relativos a {@code sources}, com {@code /}).
     */
    public static List<String> findIn(Path sources, Set<String> skipped) {
        List<String> found = new ArrayList<>();
        try (Stream<Path> files = Files.walk(sources)) {
            for (Path file : files.filter(path -> path.toString().endsWith(".java"))
                    .sorted()
                    .toList()) {
                String name = sources.relativize(file).toString().replace('\\', '/');
                if (!skipped.contains(name)) {
                    for (String literal : findInSource(Files.readString(file))) {
                        found.add(name + ":" + literal);
                    }
                }
            }
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
        return found;
    }

    /** Os literais de um arquivo que dizem "cliente", como {@code linha: texto}. */
    public static List<String> findInSource(String source) {
        List<int[]> literals = new ArrayList<>();
        String code = mask(source, literals);
        List<int[]> ignored = new ArrayList<>();
        Matcher call = IGNORED_CALL.matcher(code);
        while (call.find()) {
            ignored.add(new int[] {call.start(), closingParenthesis(code, call.end() - 1)});
        }
        List<String> found = new ArrayList<>();
        for (int[] literal : literals) {
            String text = source.substring(literal[0], literal[1]);
            if (CLIENT.matcher(text).find() && ignored.stream().noneMatch(range -> inside(literal, range))) {
                found.add(line(source, literal[0]) + ": " + text);
            }
        }
        return found;
    }

    /**
     * O código com comentários e o conteúdo dos literais trocados por espaço (as quebras de linha ficam), para achar os
     * parênteses sem tropeçar nos que estão dentro de texto. Guarda em {@code literals} o início e o fim de cada
     * literal de texto, aspas incluídas.
     */
    private static String mask(String source, List<int[]> literals) {
        StringBuilder code = new StringBuilder(source);
        int i = 0;
        while (i < source.length()) {
            int end = endOfCommentOrLiteral(source, i, literals);
            if (end < 0) {
                i++;
                continue;
            }
            for (int j = i; j < end; j++) {
                if (code.charAt(j) != '\n') {
                    code.setCharAt(j, ' ');
                }
            }
            i = end;
        }
        return code.toString();
    }

    /** O fim do comentário ou do literal que começa em {@code i} (o de texto vai para {@code literals}); -1 se nenhum. */
    private static int endOfCommentOrLiteral(String source, int i, List<int[]> literals) {
        if (source.startsWith("//", i)) {
            return after(source, "\n", i, 0);
        }
        if (source.startsWith("/*", i)) {
            return after(source, "*/", i + 2, 2);
        }
        int end;
        if (source.startsWith("\"\"\"", i)) {
            end = after(source, "\"\"\"", i + 3, 3);
        } else if (source.charAt(i) == '"') {
            end = endOfQuoted(source, i);
        } else if (source.charAt(i) == '\'') {
            return endOfQuoted(source, i);
        } else {
            return -1;
        }
        literals.add(new int[] {i, end});
        return end;
    }

    /** Logo depois de {@code token} (mais {@code extra}) a partir de {@code from}; o fim do texto se ele não aparece. */
    private static int after(String source, String token, int from, int extra) {
        int found = source.indexOf(token, from);
        return found < 0 ? source.length() : found + extra;
    }

    /** O fim de um literal de uma linha (texto ou caractere) que começa em {@code start}, com as barras de escape. */
    private static int endOfQuoted(String source, int start) {
        char quote = source.charAt(start);
        int i = start + 1;
        while (i < source.length() && source.charAt(i) != quote && source.charAt(i) != '\n') {
            i += source.charAt(i) == '\\' ? 2 : 1;
        }
        return Math.min(i + 1, source.length());
    }

    /** O parêntese que fecha o de {@code open}, no código já sem literais nem comentários. */
    private static int closingParenthesis(String code, int open) {
        int depth = 0;
        for (int i = open; i < code.length(); i++) {
            if (code.charAt(i) == '(') {
                depth++;
            } else if (code.charAt(i) == ')' && --depth == 0) {
                return i;
            }
        }
        return code.length();
    }

    private static boolean inside(int[] literal, int[] range) {
        return literal[0] > range[0] && literal[1] <= range[1];
    }

    private static int line(String source, int index) {
        return (int) source.substring(0, index).chars().filter(c -> c == '\n').count() + 1;
    }
}

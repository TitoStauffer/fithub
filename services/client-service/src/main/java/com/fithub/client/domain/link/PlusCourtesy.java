package com.fithub.client.domain.link;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * O Plus de cortesia que o admin concede ao cliente (DEV-0333, ADR-021, item 12): vale como o Plus até o fim do dia
 * {@code untilOn} em São Paulo, ou até o encerramento antecipado, o que vier antes. Não gera cobrança. O motivo é
 * obrigatório na concessão e no encerramento, com até {@link #MAX_REASON_LENGTH} caracteres.
 *
 * @param untilOn o último dia da cortesia, no calendário de São Paulo
 * @param reason o motivo da concessão, escrito pelo admin
 * @param endedAt o encerramento antes da data; nulo se não houve
 * @param endReason o motivo do encerramento; nulo se não houve
 */
public record PlusCourtesy(
        UUID clientId, LocalDate untilOn, String reason, Instant grantedAt, Instant endedAt, String endReason) {

    /** O maior motivo aceito. */
    public static final int MAX_REASON_LENGTH = 200;

    /** Quantos meses, a partir de hoje, a cortesia pode durar. */
    public static final int MAX_MONTHS = 12;

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    public PlusCourtesy {
        Objects.requireNonNull(clientId, "clientId");
        Objects.requireNonNull(untilOn, "untilOn");
    }

    /** O fim da cortesia, exclusive: a meia-noite seguinte ao último dia ou o encerramento, o que vier antes. */
    public Instant endsAt() {
        Instant lastDayEnd = untilOn.plusDays(1).atStartOfDay(ZONE).toInstant();
        return endedAt != null && endedAt.isBefore(lastDayEnd) ? endedAt : lastDayEnd;
    }

    /** Se a cortesia vale no instante {@code now}. */
    public boolean activeAt(Instant now) {
        return now.isBefore(endsAt());
    }

    /** Um campo recusado, com a mensagem para o admin. */
    public record FieldError(String field, String message) {}

    /** A concessão ou o encerramento com campos recusados. */
    public static final class InvalidCourtesyException extends RuntimeException {

        private final transient List<FieldError> errors;

        public InvalidCourtesyException(List<FieldError> errors) {
            super("Um ou mais campos são inválidos.");
            this.errors = List.copyOf(errors);
        }

        public List<FieldError> errors() {
            return errors;
        }
    }

    /**
     * Confere a concessão: a data de hoje até {@link #MAX_MONTHS} meses depois, em São Paulo, e o motivo. Devolve o
     * motivo sem os espaços das pontas.
     */
    public static String validateGrant(LocalDate untilOn, String reason, LocalDate today) {
        List<FieldError> errors = new ArrayList<>();
        if (untilOn == null) {
            errors.add(new FieldError("until", "Escolha até quando vale a cortesia."));
        } else if (untilOn.isBefore(today)) {
            errors.add(new FieldError("until", "A data não pode ser passada."));
        } else if (untilOn.isAfter(today.plusMonths(MAX_MONTHS))) {
            errors.add(new FieldError("until", "A cortesia vale no máximo 12 meses a partir de hoje."));
        }
        String stripped = reasonError(reason, errors);
        if (!errors.isEmpty()) {
            throw new InvalidCourtesyException(errors);
        }
        return stripped;
    }

    /** Confere o motivo do encerramento; devolve o motivo sem os espaços das pontas. */
    public static String validateEnd(String reason) {
        List<FieldError> errors = new ArrayList<>();
        String stripped = reasonError(reason, errors);
        if (!errors.isEmpty()) {
            throw new InvalidCourtesyException(errors);
        }
        return stripped;
    }

    private static String reasonError(String reason, List<FieldError> errors) {
        String stripped = reason == null ? "" : reason.strip();
        if (stripped.isEmpty()) {
            errors.add(new FieldError("reason", "Escreva o motivo."));
        } else if (stripped.length() > MAX_REASON_LENGTH) {
            errors.add(new FieldError("reason", "O motivo tem no máximo 200 caracteres."));
        }
        return stripped;
    }
}

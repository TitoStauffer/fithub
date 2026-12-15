package com.fithub.client.domain.invitation;

import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * Convite do profissional ao cliente (DEV-0035, FR-10). Vale 7 dias e é de uso único; o profissional pode
 * cancelar. Token e código só existem em claro na criação: aqui ficam os hashes.
 *
 * <p>Decisão do Agent na ausência do Tito, para revisão: validade de 7 dias, código de 8 caracteres.
 *
 * @param email para onde o convite foi enviado, ou {@code null} quando o profissional compartilha o link
 * @param followUpMonths por quantos meses o acompanhamento dura a partir do aceite (DEV-0224, FR-63)
 */
public record Invitation(
        UUID id,
        UUID professionalId,
        String email,
        String tokenHash,
        String codeHash,
        Status status,
        Instant expiresAt,
        Instant createdAt,
        Instant cancelledAt,
        int followUpMonths) {

    public static final Duration VALIDITY = Duration.ofDays(7);
    public static final int MAX_EMAIL = 254;

    /** Duração do acompanhamento que o convite leva (DEV-0224, decisão do Tito em 30/11/2026): de 1 a 12 meses. */
    public static final int MIN_FOLLOW_UP_MONTHS = 1;

    public static final int MAX_FOLLOW_UP_MONTHS = 12;
    public static final int DEFAULT_FOLLOW_UP_MONTHS = 3;

    /** A duração pedida: sem valor, o padrão; fora de 1 a 12 meses, recusada. */
    public static int followUpMonthsOrDefault(Integer months) {
        if (months == null) {
            return DEFAULT_FOLLOW_UP_MONTHS;
        }
        if (months < MIN_FOLLOW_UP_MONTHS || months > MAX_FOLLOW_UP_MONTHS) {
            throw new InvalidInvitationException(
                    "followUpMonths", "Informe a duração do acompanhamento, de 1 a 12 meses.");
        }
        return months;
    }

    /** O que está gravado. Vencido não é gravado: é calculado pela data ({@link #stateAt}). */
    public enum Status {
        PENDING,
        ACCEPTED,
        CANCELLED
    }

    /** Como o convite está agora, para quem o vê. */
    public enum State {
        PENDING,
        EXPIRED,
        ACCEPTED,
        CANCELLED
    }

    public Invitation {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(professionalId, "professionalId");
        Objects.requireNonNull(tokenHash, "tokenHash");
        Objects.requireNonNull(codeHash, "codeHash");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(expiresAt, "expiresAt");
        Objects.requireNonNull(createdAt, "createdAt");
        followUpMonthsOrDefault(followUpMonths);
        if (email != null && (email.isBlank() || email.length() > MAX_EMAIL || !email.contains("@"))) {
            throw new InvalidInvitationException("email", "Informe um e-mail válido.");
        }
    }

    /** Convite novo, pendente, vencendo em {@link #VALIDITY}. O e-mail chega sem espaços nas pontas. */
    public static Invitation create(
            UUID id,
            UUID professionalId,
            String email,
            String tokenHash,
            String codeHash,
            Instant now,
            Integer followUpMonths) {
        String trimmed = email == null || email.isBlank() ? null : email.strip();
        return new Invitation(
                id,
                professionalId,
                trimmed,
                tokenHash,
                codeHash,
                Status.PENDING,
                now.plus(VALIDITY),
                now,
                null,
                followUpMonthsOrDefault(followUpMonths));
    }

    public State stateAt(Instant now) {
        return switch (status) {
            case ACCEPTED -> State.ACCEPTED;
            case CANCELLED -> State.CANCELLED;
            case PENDING -> now.isBefore(expiresAt) ? State.PENDING : State.EXPIRED;
        };
    }

    /** Se ainda pode ser aceito: pendente e dentro da validade. */
    public boolean usableAt(Instant now) {
        return stateAt(now) == State.PENDING;
    }

    /**
     * O reenvio pelo admin (DEV-0364): o mesmo convite (id, profissional, e-mail e duração do acompanhamento), com token
     * e código novos e a validade contada de novo a partir de {@code now}. O link anterior deixa de valer. Só o convite
     * pendente e dentro da validade se reenvia.
     */
    public Invitation renew(String newTokenHash, String newCodeHash, Instant now) {
        if (!usableAt(now)) {
            throw new InvitationStateException(
                    "Este convite não está mais pendente: foi aceito, venceu ou foi cancelado.");
        }
        return new Invitation(
                id,
                professionalId,
                email,
                newTokenHash,
                newCodeHash,
                status,
                now.plus(VALIDITY),
                createdAt,
                cancelledAt,
                followUpMonths);
    }

    /** Cancelamento pelo profissional. Cancelar de novo não muda nada; convite aceito não se cancela. */
    public Invitation cancel(Instant now) {
        if (status == Status.CANCELLED) {
            return this;
        }
        if (status == Status.ACCEPTED) {
            throw new InvitationStateException("Este convite já foi aceito; encerre o vínculo em vez de cancelar.");
        }
        return new Invitation(
                id,
                professionalId,
                email,
                tokenHash,
                codeHash,
                Status.CANCELLED,
                expiresAt,
                createdAt,
                now,
                followUpMonths);
    }
}

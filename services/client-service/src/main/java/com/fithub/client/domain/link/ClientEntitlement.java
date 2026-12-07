package com.fithub.client.domain.link;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * O direito do cliente (DEV-0233, FR-61, PRD 9.2): com vínculo ativo dentro do acompanhamento, ele tem tudo do Plus,
 * pago pelo profissional; quando o acompanhamento vence ou o vínculo é encerrado, ganha 30 dias de Plus (DEV-0236);
 * fora disso, fica no grátis. O Plus assinado chega na DEV-0302.
 *
 * @param linked se há vínculo ativo, de qualquer tipo, dentro do acompanhamento, no dia em que o direito foi lido
 * @param linkedUntil o último dia de acompanhamento entre os vínculos ativos; vazio sem vínculo ativo
 * @param plusUntil até quando vale o Plus fora do vínculo: 30 dias depois do fim da cobertura mais tardia entre os
 *     vínculos do cliente (vencimento do acompanhamento ou encerramento, o que vier antes); vazio sem nenhum vínculo
 */
public record ClientEntitlement(UUID clientId, boolean linked, LocalDate linkedUntil, Instant plusUntil) {

    /** Quanto dura o Plus depois do fim do vínculo (PRD 9.2, "Fim do vínculo"). */
    public static final Duration PLUS_AFTER_LINK = Duration.ofDays(30);

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    /** O plano do cliente num instante. */
    public enum Plan {
        FREE,
        PLUS
    }

    /** Por que o cliente tem o Plus. O Plus assinado chega na DEV-0302. */
    public enum Reason {
        /** Vínculo ativo dentro do acompanhamento, pago pelo profissional. */
        LINKED,
        /** Os 30 dias depois do fim do vínculo (DEV-0236). */
        AFTER_LINK
    }

    public ClientEntitlement {
        Objects.requireNonNull(clientId, "clientId");
        if (linked && linkedUntil == null) {
            throw new IllegalArgumentException("Vínculo ativo sem o último dia de acompanhamento.");
        }
    }

    /** Sem o Plus fora do vínculo. */
    public ClientEntitlement(UUID clientId, boolean linked, LocalDate linkedUntil) {
        this(clientId, linked, linkedUntil, null);
    }

    /**
     * Fim da cobertura de um vínculo: o fim do último dia de acompanhamento (meia-noite seguinte em São Paulo) ou o
     * encerramento, o que vier antes. O vínculo ativo ainda não encerrou ({@code endedAt} nulo).
     */
    public static Instant coverageEnd(LocalDate followUpUntil, Instant endedAt) {
        Instant followUpEnd = followUpUntil.plusDays(1).atStartOfDay(ZONE).toInstant();
        return endedAt != null && endedAt.isBefore(followUpEnd) ? endedAt : followUpEnd;
    }

    /** O Plus depois do fim do vínculo: {@link #PLUS_AFTER_LINK} a partir do fim da cobertura. */
    public static Instant plusAfter(Instant coverageEnd) {
        return coverageEnd.plus(PLUS_AFTER_LINK);
    }

    /** Se o cliente está acompanhado no dia {@code today} (America/Sao_Paulo), até o último dia, inclusive. */
    public boolean linkedOn(LocalDate today) {
        return linkedUntil != null && !today.isAfter(linkedUntil);
    }

    /** Por que o cliente tem o Plus no instante {@code now}; vazio no grátis. O vínculo vem antes da cortesia. */
    public Optional<Reason> plusReasonAt(Instant now) {
        if (linkedOn(LocalDate.ofInstant(now, ZONE))) {
            return Optional.of(Reason.LINKED);
        }
        if (plusUntil != null && now.isBefore(plusUntil)) {
            return Optional.of(Reason.AFTER_LINK);
        }
        return Optional.empty();
    }

    public Plan planAt(Instant now) {
        return plusReasonAt(now).isPresent() ? Plan.PLUS : Plan.FREE;
    }
}

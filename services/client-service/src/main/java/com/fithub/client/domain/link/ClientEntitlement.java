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
 * o Plus assinado pelo próprio cliente (DEV-0302, aplicado aqui na DEV-0305) e o Plus de cortesia do admin (DEV-0333)
 * também valem; fora disso, fica no grátis.
 *
 * @param linked se há vínculo ativo, de qualquer tipo, dentro do acompanhamento, no dia em que o direito foi lido
 * @param linkedUntil o último dia de acompanhamento entre os vínculos ativos; vazio sem vínculo ativo
 * @param afterLinkUntil até quando valem os 30 dias de Plus depois do vínculo: 30 dias depois do fim da cobertura mais
 *     tardia entre os vínculos do cliente (vencimento do acompanhamento ou encerramento, o que vier antes); vazio sem
 *     nenhum vínculo
 * @param paidUntil até quando vale o Plus pago (exclusive), do PlusDoClienteAlterado; vazio sem assinatura
 * @param courtesyUntil até quando vale o Plus de cortesia (exclusive, {@link PlusCourtesy#endsAt}); vazio sem cortesia
 */
public record ClientEntitlement(
        UUID clientId,
        boolean linked,
        LocalDate linkedUntil,
        Instant afterLinkUntil,
        Instant paidUntil,
        Instant courtesyUntil) {

    /** Quanto dura o Plus depois do fim do vínculo (PRD 9.2, "Fim do vínculo"). */
    public static final Duration PLUS_AFTER_LINK = Duration.ofDays(30);

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    /** O plano do cliente num instante. */
    public enum Plan {
        FREE,
        PLUS
    }

    /** Por que o cliente tem o Plus. */
    public enum Reason {
        /** Vínculo ativo dentro do acompanhamento, pago pelo profissional. */
        LINKED,
        /** Os 30 dias depois do fim do vínculo (DEV-0236). */
        AFTER_LINK,
        /** O Plus assinado pelo cliente (DEV-0302, DEV-0305). */
        PAID,
        /** O Plus de cortesia concedido pelo admin (DEV-0333), sem cobrança. */
        COURTESY
    }

    public ClientEntitlement {
        Objects.requireNonNull(clientId, "clientId");
        if (linked && linkedUntil == null) {
            throw new IllegalArgumentException("Vínculo ativo sem o último dia de acompanhamento.");
        }
    }

    /** Sem o Plus fora do vínculo. */
    public ClientEntitlement(UUID clientId, boolean linked, LocalDate linkedUntil) {
        this(clientId, linked, linkedUntil, null, null);
    }

    /** Sem o Plus pago. */
    public ClientEntitlement(UUID clientId, boolean linked, LocalDate linkedUntil, Instant afterLinkUntil) {
        this(clientId, linked, linkedUntil, afterLinkUntil, null);
    }

    /** Sem o Plus de cortesia. */
    public ClientEntitlement(
            UUID clientId, boolean linked, LocalDate linkedUntil, Instant afterLinkUntil, Instant paidUntil) {
        this(clientId, linked, linkedUntil, afterLinkUntil, paidUntil, null);
    }

    /**
     * Até quando vale o Plus fora do vínculo: o fim mais tardio entre os 30 dias depois do vínculo, o Plus pago e o de
     * cortesia (PRD 9.2, sem somar); vazio sem nenhum deles.
     */
    public Instant plusUntil() {
        Instant paidOrAfterLink = paidOrAfterLinkUntil();
        if (courtesyUntil == null) return paidOrAfterLink;
        if (paidOrAfterLink == null) return courtesyUntil;
        return courtesyUntil.isAfter(paidOrAfterLink) ? courtesyUntil : paidOrAfterLink;
    }

    /** O fim mais tardio entre os 30 dias depois do vínculo e o Plus pago. */
    private Instant paidOrAfterLinkUntil() {
        if (afterLinkUntil == null) return paidUntil;
        if (paidUntil == null) return afterLinkUntil;
        return paidUntil.isAfter(afterLinkUntil) ? paidUntil : afterLinkUntil;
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

    /**
     * Por que o cliente tem o Plus no instante {@code now}; vazio no grátis. O vínculo vem antes; fora dele, vale o
     * motivo do Plus que termina mais tarde. No empate, o pago vem antes da cortesia, e a cortesia antes dos 30 dias.
     */
    public Optional<Reason> plusReasonAt(Instant now) {
        if (linkedOn(LocalDate.ofInstant(now, ZONE))) {
            return Optional.of(Reason.LINKED);
        }
        boolean paid = paidUntil != null && now.isBefore(paidUntil);
        boolean afterLink = afterLinkUntil != null && now.isBefore(afterLinkUntil);
        if (courtesyWinsAt(now, paid, afterLink)) {
            return Optional.of(Reason.COURTESY);
        }
        if (paid && (!afterLink || !paidUntil.isBefore(afterLinkUntil))) {
            return Optional.of(Reason.PAID);
        }
        if (afterLink) {
            return Optional.of(Reason.AFTER_LINK);
        }
        return Optional.empty();
    }

    /**
     * Se a cortesia vale e termina depois dos outros motivos que valem: depois do pago (no empate, o pago) e não antes dos
     * 30 dias depois do vínculo (no empate, a cortesia).
     */
    private boolean courtesyWinsAt(Instant now, boolean paid, boolean afterLink) {
        boolean courtesy = courtesyUntil != null && now.isBefore(courtesyUntil);
        return courtesy
                && (!paid || courtesyUntil.isAfter(paidUntil))
                && (!afterLink || !courtesyUntil.isBefore(afterLinkUntil));
    }

    public Plan planAt(Instant now) {
        return plusReasonAt(now).isPresent() ? Plan.PLUS : Plan.FREE;
    }
}

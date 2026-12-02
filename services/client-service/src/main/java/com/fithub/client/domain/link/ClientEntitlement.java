package com.fithub.client.domain.link;

import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * O direito do cliente (DEV-0233, FR-61, PRD 9.2): com vínculo ativo dentro do acompanhamento, ele tem tudo do Plus,
 * pago pelo profissional; sem vínculo, fica no grátis. O Plus assinado e os 30 dias de Plus depois do fim do vínculo
 * são da DEV-0236.
 *
 * @param linked se há vínculo ativo, de qualquer tipo, dentro do acompanhamento, no dia em que o direito foi lido
 * @param linkedUntil o último dia de acompanhamento entre os vínculos ativos; vazio sem vínculo ativo
 */
public record ClientEntitlement(UUID clientId, boolean linked, LocalDate linkedUntil) {

    /** O plano do cliente num dia. */
    public enum Plan {
        FREE,
        PLUS
    }

    /** Por que o cliente tem o Plus. Hoje só pelo vínculo; o Plus assinado e o de cortesia chegam na DEV-0236. */
    public enum Reason {
        LINKED
    }

    public ClientEntitlement {
        Objects.requireNonNull(clientId, "clientId");
        if (linked && linkedUntil == null) {
            throw new IllegalArgumentException("Vínculo ativo sem o último dia de acompanhamento.");
        }
    }

    /** Se o cliente está acompanhado no dia {@code today} (America/Sao_Paulo), até o último dia, inclusive. */
    public boolean linkedOn(LocalDate today) {
        return linkedUntil != null && !today.isAfter(linkedUntil);
    }

    public Plan planOn(LocalDate today) {
        return linkedOn(today) ? Plan.PLUS : Plan.FREE;
    }
}

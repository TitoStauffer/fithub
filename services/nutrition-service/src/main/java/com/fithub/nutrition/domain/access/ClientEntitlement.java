package com.fithub.nutrition.domain.access;

import java.time.Instant;
import java.time.LocalDate;

/**
 * O direito do cliente como chegou no último {@code DireitoDoClienteAlterado} do client-service (DEV-0233, DEV-0292,
 * PRD 9.2). É Plus enquanto o dia de hoje em America/Sao_Paulo não passou do {@code linkedUntil} (vínculo ativo, pago
 * pelo profissional) ou enquanto o instante de agora é anterior ao {@code plusUntil} (Plus assinado ou de cortesia,
 * DEV-0236); no resto, grátis, sem esperar outro evento.
 *
 * @param linkedUntil o último dia de acompanhamento entre os vínculos ativos; nulo sem vínculo ativo
 * @param plusUntil até quando vale o Plus fora do vínculo; nulo sem ele
 */
public record ClientEntitlement(LocalDate linkedUntil, Instant plusUntil) {

    /** Cliente de quem nenhum direito chegou: nunca teve vínculo, então está no grátis. */
    public static final ClientEntitlement FREE = new ClientEntitlement(null, null);

    public boolean plusAt(LocalDate today, Instant now) {
        boolean linked = linkedUntil != null && !today.isAfter(linkedUntil);
        boolean plus = plusUntil != null && now.isBefore(plusUntil);
        return linked || plus;
    }
}

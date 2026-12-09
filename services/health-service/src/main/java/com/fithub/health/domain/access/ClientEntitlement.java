package com.fithub.health.domain.access;

import java.time.Instant;
import java.time.LocalDate;

/**
 * O direito do cliente como chegou no último {@code DireitoDoClienteAlterado} do client-service (DEV-0316, ADR-019,
 * item 2; PRD 9.2). O plano é calculado na leitura (item 8): Plus enquanto o dia não passou do {@code linkedUntil}
 * (vínculo ativo) ou enquanto o instante é anterior ao {@code plusUntil} (Plus assinado ou de cortesia).
 *
 * @param linkedUntil o último dia de acompanhamento entre os vínculos ativos; nulo sem vínculo ativo
 * @param plusUntil até quando vale o Plus fora do vínculo; nulo sem ele
 */
public record ClientEntitlement(LocalDate linkedUntil, Instant plusUntil) {}

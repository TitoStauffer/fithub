package com.fithub.client.domain.link;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** O Plus pago de cada cliente, projetado do {@code PlusDoClienteAlterado} (DEV-0305, porta do domínio). */
public interface PaidPlusRecords {

    /**
     * Grava até quando o Plus pago vale, se o evento não for mais antigo que o último aplicado e a conta não tiver sido
     * excluída.
     *
     * @return {@code true} se gravou
     */
    boolean apply(UUID clientId, Instant paidUntil, Instant occurredAt);

    /** Até quando vale o Plus pago do cliente; vazio se ele nunca assinou. */
    Optional<Instant> paidUntilOf(UUID clientId);
}

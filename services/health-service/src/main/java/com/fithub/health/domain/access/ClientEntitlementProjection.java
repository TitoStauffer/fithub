package com.fithub.health.domain.access;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Projeção do {@code DireitoDoClienteAlterado} do client-service (porta do domínio, DEV-0316). */
public interface ClientEntitlementProjection {

    /**
     * Guarda o direito do evento. Um evento mais antigo que o guardado não muda nada; com o mesmo {@code occurredAt},
     * vale o que chegou por último (a troca de profissional grava dois na mesma transação, contrato v1).
     */
    void update(UUID clientId, ClientEntitlement entitlement, Instant occurredAt);

    /** O direito guardado do cliente; vazio se nenhum evento chegou (DEV-0319). */
    Optional<ClientEntitlement> find(UUID clientId);
}

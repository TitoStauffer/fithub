package com.fithub.nutrition.domain.access;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Projeção do {@code DireitoDoClienteAlterado} do client-service (porta do domínio, DEV-0292). */
public interface ClientEntitlementProjection {

    /**
     * Guarda o direito do evento. Um evento mais antigo que o guardado não muda nada; com o mesmo {@code occurredAt},
     * vale o que chegou por último (contrato v1).
     */
    void update(UUID clientId, ClientEntitlement entitlement, Instant occurredAt);

    Optional<ClientEntitlement> find(UUID clientId);
}

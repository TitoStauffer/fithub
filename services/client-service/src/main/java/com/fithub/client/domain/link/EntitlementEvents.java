package com.fithub.client.domain.link;

import java.time.Instant;

/**
 * O {@code DireitoDoClienteAlterado} para os serviços que limitam o cliente grátis (DEV-0233, porta do domínio,
 * ADR-003). Chamada na transação que mudou os vínculos: se ela for desfeita, o evento também é.
 */
public interface EntitlementEvents {

    void changed(ClientEntitlement entitlement, Instant at);
}

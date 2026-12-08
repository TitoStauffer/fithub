package com.fithub.account.domain.plus;

import java.time.Instant;
import java.util.UUID;

/** Publicação das mudanças do Plus pago do cliente (porta, DEV-0302): o client-service calcula o direito com ela. */
public interface PlusEvents {

    /** O Plus pago do cliente passou a ir até {@code paidUntil}; no estorno, até o instante dele. */
    void changed(UUID clientId, Instant paidUntil, Instant occurredAt);
}

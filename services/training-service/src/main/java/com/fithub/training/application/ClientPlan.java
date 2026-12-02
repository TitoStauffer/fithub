package com.fithub.training.application;

import com.fithub.training.domain.access.ClientEntitlement;
import com.fithub.training.domain.access.ClientEntitlementProjection;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * O plano do cliente no training (DEV-0234, PRD 9.2), pelo direito que o client-service publica. Sem direito
 * recebido, o cliente nunca teve vínculo e está no grátis.
 */
@Service
public class ClientPlan {

    /** Quantos dias, contando hoje, os gráficos de evolução mostram no grátis. */
    public static final int FREE_PROGRESS_DAYS = 90;

    private final ClientEntitlementProjection entitlements;
    private final Clock clock;

    public ClientPlan(ClientEntitlementProjection entitlements, Clock clock) {
        this.entitlements = entitlements;
        this.clock = clock;
    }

    public boolean isFree(UUID clientId) {
        Instant now = clock.instant();
        LocalDate today = LocalDate.ofInstant(now, ManagePlans.ZONE);
        return !entitlements.find(clientId).orElse(ClientEntitlement.FREE).plusAt(today, now);
    }
}

package com.fithub.account.application;

import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O Plus pago do cliente (DEV-0302), para a página /plus (DEV-0303): até quando está pago, se a assinatura do Asaas
 * ainda renova e os preços. O Plus dos 30 dias depois do vínculo e o do acompanhamento são do client-service, que
 * junta tudo no direito do cliente.
 */
@Service
public class MyPlus {

    private final PlusRecords records;
    private final PlusPlan plan;
    private final Clock clock;

    public MyPlus(PlusRecords records, PlusPlan plan, Clock clock) {
        this.records = records;
        this.plan = plan;
        this.clock = clock;
    }

    /**
     * @param paidUntil até quando o Plus está pago; vazio se o cliente nunca pagou
     * @param active se o Plus pago vale agora
     * @param renewingCycle o ciclo da assinatura do Asaas viva; vazio sem assinatura ou depois de cancelar
     */
    public record View(
            Optional<Instant> paidUntil, boolean active, Optional<PlusPlan.Cycle> renewingCycle, PlusPlan plan) {}

    @Transactional(readOnly = true)
    public View of(UUID clientId) {
        Instant now = clock.instant();
        Optional<Instant> paidUntil = records.paidUntil(clientId);
        return new View(
                paidUntil,
                paidUntil.filter(now::isBefore).isPresent(),
                records.liveSubscription(clientId).map(PlusRecords.Subscription::cycle),
                plan);
    }

    /** Tudo o que o FitHub guarda do Plus do cliente, para a exportação (NFR-01). */
    @Transactional(readOnly = true)
    public PlusRecords.Export export(UUID clientId) {
        return records.export(clientId);
    }
}

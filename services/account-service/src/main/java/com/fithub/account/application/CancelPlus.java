package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.plus.PlusRecords;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Cancela o Plus do cliente (DEV-0302): a assinatura do Asaas é apagada, e nenhuma cobrança nova é gerada. O período já
 * pago continua valendo até o fim; não há evento, porque o Plus pago não muda. O log traz só o id do Asaas.
 */
@Service
public class CancelPlus {

    private static final Logger log = LoggerFactory.getLogger(CancelPlus.class);

    private final PaymentGateway gateway;
    private final PlusRecords records;
    private final Clock clock;

    public CancelPlus(PaymentGateway gateway, PlusRecords records, Clock clock) {
        this.gateway = gateway;
        this.records = records;
        this.clock = clock;
    }

    /** Devolve {@code false} se não há assinatura do Plus viva para cancelar. */
    @Transactional
    public boolean cancel(UUID clientId) {
        Instant now = clock.instant();
        records.lock(clientId);
        Optional<PlusRecords.Subscription> live = records.liveSubscription(clientId);
        if (live.isEmpty()) {
            return false;
        }
        // O DELETE do Asaas vem antes de gravar: se ele falhar, nada muda aqui, e o cliente tenta de novo.
        gateway.cancel(live.get().id());
        records.endSubscription(live.get().id(), now);
        log.info("Assinatura do Plus {} cancelada", live.get().id());
        return true;
    }
}

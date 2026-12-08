package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Checkout do Plus do cliente no Asaas (DEV-0302, PRD seção 9.2): mensal ou anual, com o preço da configuração e a
 * primeira cobrança hoje. Segue as regras do checkout do profissional (DEV-0100):
 * <ul>
 * <li>Com o Plus pago valendo, ou com uma assinatura do Asaas viva, não há checkout novo: duas assinaturas cobrariam o
 * cartão duas vezes. Quem cancelou espera o fim do período pago para assinar de novo.</li>
 * <li>Um checkout ainda aberto, que não gerou assinatura, é reaproveitado com o ciclo dele, mesmo que outro tenha sido
 * pedido: o link aberto continua pagável. A criação é serializada por cliente.</li>
 * </ul>
 * O vínculo com um profissional não impede a assinatura (decisão do Tito em 07/12/2026): a página avisa que o
 * acompanhamento já cobre tudo.
 */
@Service
public class StartPlusCheckout {

    /** O checkout vale 1 dia no Asaas; reaproveitar até 23 h deixa folga para o cliente pagar. */
    static final Duration REUSE_WINDOW = Duration.ofHours(23);

    private final PaymentGateway gateway;
    private final PlusRecords records;
    private final PlusPlan plan;
    private final Clock clock;

    public StartPlusCheckout(PaymentGateway gateway, PlusRecords records, PlusPlan plan, Clock clock) {
        this.gateway = gateway;
        this.records = records;
        this.plan = plan;
        this.clock = clock;
    }

    /** O resultado: o link do checkout, ou o motivo de não haver um. */
    public sealed interface Result {
        /** O checkout, com o ciclo e o valor da cobrança. */
        record Created(String link, PlusPlan.Cycle cycle, BigDecimal value) implements Result {}

        /** O Plus pago ainda vale. */
        record AlreadyPaid() implements Result {}

        /** Já existe assinatura do Plus no Asaas, ainda não paga ou com cobrança pendente. */
        record AlreadySubscribed() implements Result {}
    }

    @Transactional
    public Result start(UUID clientId, PlusPlan.Cycle cycle) {
        Instant now = clock.instant();
        records.lock(clientId);
        if (records.paidUntil(clientId).filter(now::isBefore).isPresent()) {
            return new Result.AlreadyPaid();
        }
        if (records.liveSubscription(clientId).isPresent()) {
            return new Result.AlreadySubscribed();
        }
        Optional<PlusRecords.OpenCheckout> open = records.openCheckout(clientId, now.minus(REUSE_WINDOW));
        if (open.isPresent()) {
            return new Result.Created(
                    open.get().link(), open.get().cycle(), open.get().value());
        }
        BigDecimal value = plan.price(cycle);
        PaymentGateway.Checkout checkout =
                gateway.createPlusCheckout(clientId, cycle, value, LocalDate.ofInstant(now, PlusPlan.ZONE));
        records.addCheckout(checkout.id(), checkout.link(), clientId, cycle, value, now);
        return new Result.Created(checkout.link(), cycle, value);
    }
}

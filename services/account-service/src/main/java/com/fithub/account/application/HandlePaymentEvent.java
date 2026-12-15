package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.plus.PlusEvents;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.plus.PlusRecords;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Eventos do webhook do Asaas (DEV-0100). O log traz só ids do Asaas.
 * <ul>
 * <li><b>Assinatura criada:</b> liga a assinatura ao checkout do FitHub pelo {@code checkoutSession} dela, para o
 * profissional não abrir outro checkout enquanto ela vive (Code Review do PR #328).</li>
 * <li><b>Assinatura inativada ou apagada:</b> registra o fim; o profissional pode assinar de novo.</li>
 * <li><b>Cobrança confirmada:</b> conta uma vez só, pelo id dela (o Asaas entrega pelo menos uma vez), e estende o
 * período pago até o vencimento seguinte, com 1 dia de folga para a próxima cobrança confirmar. O período vale como o
 * plano da assinatura, o do checkout que a gerou (DEV-0232), lido depois da trava da assinatura do profissional, a mesma
 * da troca de plano: a confirmação que chega durante a troca espera e estende no plano novo (DEV-0304). Ela também
 * pede a conferência do valor da assinatura contra o preço do catálogo (DEV-0361), que o {@link SyncSubscriptionValue}
 * faz fora desta transação: a confirmação nunca falha por causa do Asaas.</li>
 * <li><b>Cobrança estornada ou com chargeback (DEV-0182, decisão do Tito em 27/11/2026):</b> o período pago termina no
 * momento do evento, nunca depois do que já estava. Conta uma vez só por cobrança, e a cobrança desconhecida é
 * ignorada com aviso. O que já foi entregue ao cliente continua com ele (BR-14).</li>
 * <li>Um evento sem os campos de que precisa, ou de assinatura sem checkout do FitHub, é ignorado com aviso: um erro
 * faria o Asaas reentregar sem fim.</li>
 * <li><b>Plus do cliente (DEV-0302):</b> a assinatura cujo checkout é do Plus segue as mesmas regras, nas tabelas do
 * Plus: a cobrança confirmada estende o Plus pago até o vencimento seguinte do ciclo (mensal ou anual), o estorno o
 * encerra no momento do evento, e cada mudança grava o {@code PlusDoClienteAlterado}.</li>
 * </ul>
 */
@Service
public class HandlePaymentEvent {

    /** Cobrança confirmada: no cartão, o CONFIRMED chega primeiro e o RECEIVED cerca de 32 dias depois. */
    static final Set<String> CONFIRMED = Set.of("PAYMENT_CONFIRMED", "PAYMENT_RECEIVED");

    /** Cobrança estornada ou contestada pelo pagador (chargeback). */
    static final Set<String> REFUNDED =
            Set.of("PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE");

    static final String SUBSCRIPTION_CREATED = "SUBSCRIPTION_CREATED";

    /** A assinatura deixou de existir no Asaas. */
    static final Set<String> SUBSCRIPTION_ENDED = Set.of("SUBSCRIPTION_INACTIVATED", "SUBSCRIPTION_DELETED");

    private static final Logger log = LoggerFactory.getLogger(HandlePaymentEvent.class);
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final PaymentRecords records;
    private final PaymentGateway gateway;
    private final SubscriptionRepository subscriptions;
    private final SubscriptionEvents events;
    private final PlusRecords plus;
    private final PlusEvents plusEvents;
    private final Clock clock;

    public HandlePaymentEvent(
            PaymentRecords records,
            PaymentGateway gateway,
            SubscriptionRepository subscriptions,
            SubscriptionEvents events,
            PlusRecords plus,
            PlusEvents plusEvents,
            Clock clock) {
        this.records = records;
        this.gateway = gateway;
        this.subscriptions = subscriptions;
        this.events = events;
        this.plus = plus;
        this.plusEvents = plusEvents;
        this.clock = clock;
    }

    /** De quem é a assinatura do Asaas: do profissional, do Plus de um cliente, ou de nenhum checkout do FitHub. */
    private sealed interface Owner {
        record Professional(PaymentRecords.SubscriptionRecord subscription) implements Owner {}

        record Plus(PlusRecords.Subscription subscription) implements Owner {}

        record Unknown() implements Owner {}
    }

    /** A cobrança do evento, quando ele traz uma. */
    public record Payment(String id, String subscriptionId, BigDecimal value, LocalDate dueDate) {}

    /**
     * Processa o evento; uma falha desfaz tudo, e o Asaas entrega de novo.
     *
     * @param subscriptionId a assinatura dos eventos de assinatura; nulo nos de cobrança
     */
    @Transactional
    public void handle(String type, Payment payment, String subscriptionId) {
        Instant now = clock.instant();
        if (subscriptionId != null) {
            handleSubscription(type, subscriptionId, now);
        }
        if (CONFIRMED.contains(type) && payment != null) {
            handlePayment(payment, now);
        }
        if (REFUNDED.contains(type) && payment != null) {
            handleRefund(payment, now);
        }
    }

    /** Estorno ou chargeback: na primeira vez da cobrança, o período pago termina agora. */
    private void handleRefund(Payment payment, Instant now) {
        // Sem esta guarda o resultado é o mesmo (o update com id nulo não acha a cobrança), então ela não tem mutante:
        // fica pelo aviso no log.
        if (payment.id() == null) {
            log.warn("Estorno sem id de cobrança; ignorado");
            return;
        }
        Optional<UUID> professional = records.refundPayment(payment.id(), now);
        if (professional.isEmpty()) {
            if (!records.hasPayment(payment.id()) && !refundPlus(payment.id(), now)) {
                log.warn("Estorno da cobrança {}, que não foi registrada; ignorado", payment.id());
            }
            return;
        }
        // O instante do evento é o de depois do update: se a republicação dos limites travava a linha, este evento sai
        // mais novo que o dela, e o consumidor fica com o estado do estorno (DEV-0247).
        subscriptions.endPaidAt(professional.get(), now).ifPresent(changed -> events.changed(changed, clock.instant()));
        log.info("Cobrança {} estornada; o período pago terminou", payment.id());
    }

    /**
     * Estorno de cobrança do Plus: na primeira vez, o Plus pago termina agora. Devolve {@code false} se a cobrança não é
     * do Plus.
     */
    private boolean refundPlus(String paymentId, Instant now) {
        Optional<UUID> client = plus.refundPayment(paymentId, now);
        if (client.isEmpty()) {
            return plus.hasPayment(paymentId);
        }
        plus.endPaidAt(client.get(), now)
                .ifPresent(paidUntil -> plusEvents.changed(client.get(), paidUntil, clock.instant()));
        log.info("Cobrança {} do Plus estornada; o Plus pago terminou", paymentId);
        return true;
    }

    /** Assinatura criada: liga ao checkout. Inativada ou apagada: registra o fim. */
    private void handleSubscription(String type, String subscriptionId, Instant now) {
        if (SUBSCRIPTION_CREATED.equals(type) && ownerOf(subscriptionId, now) instanceof Owner.Unknown) {
            log.warn("Assinatura {} sem checkout do FitHub; ignorada", subscriptionId);
        }
        if (SUBSCRIPTION_ENDED.contains(type)) {
            // O id é de uma tabela ou da outra; na outra, o update não acha nada.
            records.endSubscription(subscriptionId, now);
            plus.endSubscription(subscriptionId, now);
        }
    }

    /** Cobrança confirmada: grava uma vez e estende o período pago. */
    private void handlePayment(Payment payment, Instant now) {
        if (payment.id() == null
                || payment.subscriptionId() == null
                || payment.value() == null
                || payment.dueDate() == null) {
            log.warn("Cobrança {} sem id, assinatura, valor ou vencimento; ignorada", payment.id());
            return;
        }
        PaymentRecords.SubscriptionRecord known;
        switch (ownerOf(payment.subscriptionId(), now)) {
            case Owner.Professional professional -> known = professional.subscription();
            case Owner.Plus owner -> {
                confirmPlus(payment, owner.subscription(), now);
                return;
            }
            case Owner.Unknown unknown -> {
                log.warn(
                        "Cobrança {} de uma assinatura {} sem checkout do FitHub; ignorada",
                        payment.id(),
                        payment.subscriptionId());
                return;
            }
        }
        // A trava da troca de plano (DEV-0304): lido depois dela, o plano da assinatura do Asaas é o que vale, e uma
        // troca em andamento termina antes. Ela vem antes de toda gravação abaixo, na ordem subscription →
        // payment_subscription da troca e da conferência do valor (DEV-0361). A assinatura do Asaas nunca é apagada.
        subscriptions.lockByProfessional(known.professionalId());
        Optional<PaymentRecords.SubscriptionRecord> subscription = records.findSubscription(known.id());
        if (!records.addPayment(payment.id(), subscription.get(), payment.value(), payment.dueDate(), now)) {
            return;
        }
        Instant paidUntil =
                payment.dueDate().plusMonths(1).plusDays(1).atStartOfDay(ZONE).toInstant();
        subscriptions
                .extendPaidUntil(
                        subscription.get().professionalId(),
                        paidUntil,
                        subscription.get().plan())
                // O instante do evento é o de depois do update, pelo mesmo motivo do estorno (DEV-0247).
                .ifPresent(changed -> events.changed(changed, clock.instant()));
        // Depois do update da assinatura do FitHub, que trava a linha dela: a conferência do valor trava as duas linhas
        // na mesma ordem (DEV-0361), e as transações nunca se esperam em ciclo.
        records.requestValueSync(subscription.get().id(), now);
    }

    /** Cobrança confirmada do Plus: grava uma vez e estende o Plus pago até o vencimento seguinte do ciclo. */
    private void confirmPlus(Payment payment, PlusRecords.Subscription subscription, Instant now) {
        if (!plus.addPayment(payment.id(), subscription, payment.value(), payment.dueDate(), now)) {
            return;
        }
        plus.extendPaidUntil(
                        subscription.clientId(), PlusPlan.paidUntilAfter(payment.dueDate(), subscription.cycle()), now)
                // O instante do evento é o de depois do update, como no profissional (DEV-0247).
                .ifPresent(paidUntil -> plusEvents.changed(subscription.clientId(), paidUntil, clock.instant()));
    }

    /**
     * A assinatura já ligada ou a que um checkout do FitHub gerou ({@code checkoutSession}): do profissional ou do Plus.
     * Outra assinatura para um checkout já ligado fica sem ligação.
     */
    private Owner ownerOf(String subscriptionId, Instant now) {
        Optional<PaymentRecords.SubscriptionRecord> known = records.findSubscription(subscriptionId);
        if (known.isPresent()) {
            return new Owner.Professional(known.get());
        }
        Optional<PlusRecords.Subscription> knownPlus = plus.findSubscription(subscriptionId);
        if (knownPlus.isPresent()) {
            return new Owner.Plus(knownPlus.get());
        }
        Optional<String> checkoutId = gateway.checkoutOf(subscriptionId);
        if (checkoutId.isEmpty()) {
            return new Owner.Unknown();
        }
        Optional<PaymentRecords.CheckoutRecord> checkout = records.findCheckout(checkoutId.get());
        if (checkout.isPresent()) {
            records.linkSubscription(subscriptionId, checkout.get(), now);
            return records.findSubscription(subscriptionId)
                    .<Owner>map(Owner.Professional::new)
                    .orElseGet(Owner.Unknown::new);
        }
        Optional<PlusRecords.Checkout> plusCheckout = plus.findCheckout(checkoutId.get());
        if (plusCheckout.isPresent()) {
            plus.linkSubscription(subscriptionId, plusCheckout.get(), now);
            return plus.findSubscription(subscriptionId)
                    .<Owner>map(Owner.Plus::new)
                    .orElseGet(Owner.Unknown::new);
        }
        if (plus.isDeletedCheckout(checkoutId.get())) {
            // O checkout aberto de uma conta excluída foi pago depois da exclusão: a assinatura não tem dono no FitHub,
            // e o cartão não pode continuar cobrado (ADR-012). Cada evento dela cancela de novo; o 404 conta como
            // feito.
            gateway.cancel(subscriptionId);
            log.info("Assinatura {} de um checkout do Plus de conta excluída; cancelada", subscriptionId);
        }
        return new Owner.Unknown();
    }
}

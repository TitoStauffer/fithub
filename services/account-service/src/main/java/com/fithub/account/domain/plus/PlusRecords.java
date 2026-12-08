package com.fithub.account.domain.plus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistência do Plus do cliente (porta, DEV-0302): os checkouts, as assinaturas do Asaas, as cobranças confirmadas e
 * até quando o Plus está pago. O cliente é a conta, pelo id dela.
 */
public interface PlusRecords {

    void addCheckout(
            String checkoutId, String link, UUID clientId, PlusPlan.Cycle cycle, BigDecimal value, Instant createdAt);

    Optional<Checkout> findCheckout(String checkoutId);

    /** O checkout criado depois de {@code createdAfter} que ainda não gerou assinatura, para reaproveitar o link. */
    Optional<OpenCheckout> openCheckout(UUID clientId, Instant createdAfter);

    /** Trava, até o fim da transação, a criação de checkout e o cancelamento do cliente: dois cliques não criam dois. */
    void lock(UUID clientId);

    /** A assinatura do Asaas ligada e ainda não terminada do cliente. */
    Optional<Subscription> liveSubscription(UUID clientId);

    /** Liga a assinatura do Asaas ao checkout que a gerou; repetir não muda nada, e outra para o mesmo checkout não liga. */
    void linkSubscription(String subscriptionId, Checkout checkout, Instant now);

    Optional<Subscription> findSubscription(String subscriptionId);

    /** A assinatura terminou (cancelada aqui, inativada ou apagada no Asaas); o período pago não muda. */
    void endSubscription(String subscriptionId, Instant now);

    /** Grava a cobrança confirmada; devolve {@code false} se ela já estava gravada. */
    boolean addPayment(String paymentId, Subscription subscription, BigDecimal value, LocalDate dueDate, Instant now);

    /** Marca a cobrança como estornada. Devolve o cliente dela só na primeira vez: vazio se não existe ou já estava. */
    Optional<UUID> refundPayment(String paymentId, Instant refundedAt);

    /** Se a cobrança foi gravada (confirmada), estornada ou não. */
    boolean hasPayment(String paymentId);

    /** Até quando o Plus do cliente está pago; vazio se ele nunca pagou. */
    Optional<Instant> paidUntil(UUID clientId);

    /** Estende o Plus pago até {@code until}, nunca para trás. Devolve o fim novo só quando ele mudou. */
    Optional<Instant> extendPaidUntil(UUID clientId, Instant until, Instant now);

    /** Encerra o Plus pago em {@code at}, só se ele ia além. Devolve o fim novo só quando ele mudou. */
    Optional<Instant> endPaidAt(UUID clientId, Instant at);

    record Checkout(String id, UUID clientId, PlusPlan.Cycle cycle) {}

    record OpenCheckout(String id, String link, BigDecimal value, PlusPlan.Cycle cycle) {}

    /** A assinatura do Asaas e o ciclo dela, o do checkout que a gerou. */
    record Subscription(String id, UUID clientId, PlusPlan.Cycle cycle) {}

    /**
     * Apaga todo o Plus do cliente: checkouts, assinaturas, cobranças e o período pago (exclusão da conta, ADR-012). Os
     * checkouts ainda abertos ficam só pelo id do Asaas, por alguns dias, para cancelar a assinatura que um deles gerar
     * depois ({@link #isDeletedCheckout}).
     */
    void erase(UUID clientId, Instant now);

    /** Se o checkout é de uma conta excluída e ainda estava aberto na exclusão. */
    boolean isDeletedCheckout(String checkoutId);

    /** Tudo o que o FitHub guarda do Plus do cliente, para a exportação dos dados (NFR-01, LGPD art. 18). */
    Export export(UUID clientId);

    /**
     * @param paidUntil até quando o Plus está pago; nulo se nunca pagou
     * @param updatedAt a última mudança do período pago; nulo se nunca pagou
     */
    record Export(
            Instant paidUntil,
            Instant updatedAt,
            List<CheckoutEntry> checkouts,
            List<SubscriptionEntry> subscriptions,
            List<PaymentEntry> payments) {}

    record CheckoutEntry(String id, PlusPlan.Cycle cycle, BigDecimal value, Instant createdAt) {}

    /** @param endedAt o fim da assinatura; nulo se ela ainda renova */
    record SubscriptionEntry(String id, PlusPlan.Cycle cycle, Instant linkedAt, Instant endedAt) {}

    /** @param refundedAt o estorno ou o chargeback; nulo se não houve */
    record PaymentEntry(
            String id,
            String subscriptionId,
            BigDecimal value,
            LocalDate dueDate,
            Instant confirmedAt,
            Instant refundedAt) {}
}

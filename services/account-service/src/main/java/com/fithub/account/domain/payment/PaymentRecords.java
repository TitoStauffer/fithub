package com.fithub.account.domain.payment;

import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/** Persistência dos checkouts, das assinaturas do meio de pagamento e das cobranças confirmadas (porta, DEV-0100). */
public interface PaymentRecords {

    void addCheckout(
            String checkoutId,
            String link,
            UUID professionalId,
            Subscription.Plan plan,
            BigDecimal value,
            Instant createdAt);

    Optional<CheckoutRecord> findCheckout(String checkoutId);

    /** O checkout criado depois de {@code createdAfter} que ainda não gerou assinatura, para reaproveitar o link. */
    Optional<OpenCheckout> openCheckout(UUID professionalId, Instant createdAfter);

    /**
     * Trava, até o fim da transação, a criação de checkout do profissional: dois cliques ao mesmo tempo não criam dois
     * checkouts (Code Review do PR #328).
     */
    void lockCheckouts(UUID professionalId);

    /** Se o profissional tem assinatura do meio de pagamento ligada e ainda não terminada. */
    boolean hasLiveSubscription(UUID professionalId);

    /** A assinatura do meio de pagamento ligada e ainda não terminada do profissional (DEV-0300). */
    Optional<SubscriptionRecord> liveSubscription(UUID professionalId);

    /** Troca o plano que a assinatura do meio de pagamento paga (DEV-0300): vale nas próximas cobranças. */
    void changeSubscriptionPlan(String subscriptionId, Subscription.Plan plan);

    /**
     * Liga a assinatura do meio de pagamento ao checkout que a gerou; repetir não muda nada. Outra assinatura para o
     * mesmo checkout não é ligada.
     */
    void linkSubscription(String subscriptionId, CheckoutRecord checkout, Instant now);

    Optional<SubscriptionRecord> findSubscription(String subscriptionId);

    /** A assinatura do meio de pagamento foi inativada ou apagada lá: o profissional pode abrir outro checkout. */
    void endSubscription(String subscriptionId, Instant now);

    /** Grava a cobrança confirmada; devolve {@code false} se ela já estava gravada. */
    boolean addPayment(
            String paymentId,
            SubscriptionRecord subscription,
            BigDecimal value,
            LocalDate dueDate,
            Instant confirmedAt);

    /**
     * Marca a cobrança gravada como estornada (DEV-0182). Devolve o profissional dela só na primeira vez: vazio se a
     * cobrança não existe ou já estava estornada.
     */
    Optional<UUID> refundPayment(String paymentId, Instant refundedAt);

    /** Se a cobrança foi gravada (confirmada), estornada ou não. */
    boolean hasPayment(String paymentId);

    record CheckoutRecord(String id, UUID professionalId, Subscription.Plan plan) {}

    /** O checkout aberto, com o plano que ele vende (DEV-0232). */
    record OpenCheckout(String id, String link, BigDecimal value, Subscription.Plan plan) {}

    /**
     * A assinatura do meio de pagamento e o plano que ela paga: o do checkout que a gerou (DEV-0232), ou o da última
     * troca (DEV-0300).
     */
    record SubscriptionRecord(String id, UUID professionalId, Subscription.Plan plan) {}
}

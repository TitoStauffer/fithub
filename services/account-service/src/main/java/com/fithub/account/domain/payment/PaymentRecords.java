package com.fithub.account.domain.payment;

import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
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

    /**
     * Troca o plano que a assinatura do meio de pagamento paga (DEV-0300) e o valor que ela cobra (DEV-0361): vale nas
     * próximas cobranças.
     */
    void changeSubscriptionPlan(String subscriptionId, Subscription.Plan plan, BigDecimal value);

    /**
     * A cobrança confirmada pede a conferência do valor da assinatura contra o preço do catálogo (DEV-0361). Fica
     * gravado na transação de quem chama, e as tentativas recomeçam do zero.
     */
    void requestValueSync(String subscriptionId, Instant requestedAt);

    /**
     * As assinaturas com conferência do valor pedida e ainda abaixo de {@code maxAttempts} tentativas falhas, da pedida
     * há mais tempo para a mais nova.
     */
    List<String> valueSyncsDue(int maxAttempts, int limit);

    /** A conferência do valor pedida e ainda não terminada da assinatura; vazio se não há. */
    Optional<PendingValueSync> pendingValueSync(String subscriptionId);

    /** Termina a conferência do valor: grava o valor que a assinatura cobra e tira o pedido. */
    void finishValueSync(String subscriptionId, BigDecimal value);

    /** Conta uma tentativa falha da conferência do valor; devolve quantas já falharam. */
    int valueSyncFailed(String subscriptionId);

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

    /** O checkout, com o plano que vende e o valor mensal dele. */
    record CheckoutRecord(String id, UUID professionalId, Subscription.Plan plan, BigDecimal value) {}

    /** O checkout aberto, com o plano que ele vende (DEV-0232). */
    record OpenCheckout(String id, String link, BigDecimal value, Subscription.Plan plan) {}

    /**
     * A assinatura do meio de pagamento e o plano que ela paga: o do checkout que a gerou (DEV-0232), ou o da última
     * troca (DEV-0300).
     *
     * @param value o valor mensal que ela cobra (DEV-0361); nulo na assinatura ligada antes da DEV-0361, até a primeira
     *     cobrança confirmada depois dela
     */
    record SubscriptionRecord(String id, UUID professionalId, Subscription.Plan plan, BigDecimal value) {}

    /**
     * A conferência do valor pedida por uma cobrança confirmada (DEV-0361).
     *
     * @param live se a assinatura ainda não terminou: a terminada não cobra mais, e a conferência só sai do pedido
     */
    record PendingValueSync(SubscriptionRecord subscription, boolean live) {}
}

package com.fithub.account.domain.payment;

import com.fithub.account.domain.plus.PlusPlan;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/**
 * O meio de pagamento (porta do domínio, DEV-0100): o Asaas, pelo checkout hospedado dele, só com cartão de crédito em
 * cobrança recorrente mensal (DEV-0098). O pagador informa os dados na página do Asaas; nada deles passa por aqui.
 */
public interface PaymentGateway {

    /** Cria o checkout da assinatura mensal com a primeira cobrança em {@code firstDueDate}. */
    Checkout createCheckout(UUID professionalId, BigDecimal value, LocalDate firstDueDate);

    /**
     * Cria o checkout do Plus do cliente (DEV-0302), mensal ou anual, com a primeira cobrança em {@code firstDueDate}.
     */
    Checkout createPlusCheckout(UUID clientId, PlusPlan.Cycle cycle, BigDecimal value, LocalDate firstDueDate);

    /** O checkout que gerou a assinatura do meio de pagamento, quando ela veio de um. */
    Optional<String> checkoutOf(String subscriptionId);

    /** Troca o valor das próximas cobranças da assinatura, inclusive as já geradas e ainda pendentes. */
    void changeValue(String subscriptionId, BigDecimal value);

    /** Cancela a assinatura: nenhuma cobrança nova é gerada (DEV-0300). */
    void cancel(String subscriptionId);

    /** O checkout criado: o id e o link da página de pagamento. */
    record Checkout(String id, String link) {}
}

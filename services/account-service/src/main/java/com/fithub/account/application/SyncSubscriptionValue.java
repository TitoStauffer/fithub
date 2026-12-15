package com.fithub.account.application;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.payment.PaymentRecords;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O preço novo do plano vale na próxima cobrança das assinaturas vivas (DEV-0361, decisão do Tito em 14/12/2026,
 * ADR-015 item 5). Cada cobrança confirmada do profissional pede a conferência do valor da assinatura do Asaas; aqui,
 * fora da transação do webhook, a assinatura que cobra um valor diferente do preço do plano no catálogo passa a ele no
 * Asaas ({@code PUT /v3/subscriptions/{id}}, com as cobranças pendentes), e a cobrança seguinte vem no preço novo.
 * <ul>
 * <li>Valor igual ao do catálogo não chama o Asaas. Valor desconhecido (assinatura ligada antes da DEV-0361) conta como
 * diferente: uma troca de valor, que deixa o valor conhecido.</li>
 * <li>A falha no Asaas desfaz a conferência e fica contada no pedido, que é tentado de novo a cada rodada, até
 * {@link #MAX_ATTEMPTS} tentativas; depois, a próxima cobrança confirmada pede de novo. A confirmação nunca falha por
 * causa disso.</li>
 * <li>Repetir é seguro: a troca de valor grava o valor, não soma nem cobra, e a conferência terminada sai do pedido.
 * Ela trava a assinatura do profissional, a mesma trava da troca de plano, para as duas não se cruzarem no Asaas.</li>
 * <li>A assinatura terminada não cobra mais: o pedido dela sai sem chamar o Asaas.</li>
 * </ul>
 * O Plus do cliente fica de fora: o preço dele vem da configuração, que não muda sem reiniciar.
 */
@Service
public class SyncSubscriptionValue {

    /** Tentativas falhas antes de esperar a próxima cobrança confirmada. */
    public static final int MAX_ATTEMPTS = 24;

    private static final Logger log = LoggerFactory.getLogger(SyncSubscriptionValue.class);

    private final PaymentRecords records;
    private final PaymentGateway gateway;
    private final SubscriptionRepository subscriptions;
    private final PlanCatalogRepository catalogs;
    private final TransactionOperations transaction;

    public SyncSubscriptionValue(
            PaymentRecords records,
            PaymentGateway gateway,
            SubscriptionRepository subscriptions,
            PlanCatalogRepository catalogs,
            TransactionOperations transaction) {
        this.records = records;
        this.gateway = gateway;
        this.subscriptions = subscriptions;
        this.catalogs = catalogs;
        this.transaction = transaction;
    }

    /**
     * Confere as assinaturas com pedido, até {@code limit}, cada uma na sua transação: a falha de uma não para as
     * outras.
     *
     * @return quantas foram conferidas, com sucesso ou não
     */
    public int syncDue(int limit) {
        List<String> due = records.valueSyncsDue(MAX_ATTEMPTS, limit);
        due.forEach(this::syncOrCount);
        return due.size();
    }

    /** Confere uma assinatura; a falha fica contada no pedido. */
    public void syncOrCount(String subscriptionId) {
        try {
            transaction.executeWithoutResult(status -> sync(subscriptionId));
        } catch (RuntimeException failure) {
            int attempts = records.valueSyncFailed(subscriptionId);
            // Só o id do Asaas e o tipo do erro: a mensagem do cliente HTTP pode trazer o corpo da resposta.
            log.warn(
                    "Troca de valor da assinatura {} falhou ({}), tentativa {} de {}",
                    subscriptionId,
                    failure.getClass().getSimpleName(),
                    attempts,
                    MAX_ATTEMPTS);
        }
    }

    private void sync(String subscriptionId) {
        // O pedido é de uma assinatura gravada; se ela sumiu no meio, a falha só fica no log.
        PaymentRecords.SubscriptionRecord known = records.findSubscription(subscriptionId)
                .orElseThrow(() -> new IllegalStateException("Assinatura sem registro."));
        // A trava da troca de plano: lido depois dela, o plano e o valor são os que valem, e a troca de plano que chega
        // durante a chamada ao Asaas espera o fim desta transação.
        subscriptions.lockByProfessional(known.professionalId());
        Optional<PaymentRecords.PendingValueSync> pending = records.pendingValueSync(subscriptionId);
        if (pending.isEmpty()) {
            return;
        }
        PaymentRecords.SubscriptionRecord subscription = pending.get().subscription();
        if (!pending.get().live()) {
            records.finishValueSync(subscriptionId, subscription.value());
            return;
        }
        BigDecimal price = catalogs.current().of(subscription.plan()).price();
        if (subscription.value() == null || subscription.value().compareTo(price) != 0) {
            gateway.changeValue(subscriptionId, price);
            log.info("Assinatura {} passou ao preço do catálogo do plano {}", subscriptionId, subscription.plan());
        }
        records.finishValueSync(subscriptionId, price);
    }
}

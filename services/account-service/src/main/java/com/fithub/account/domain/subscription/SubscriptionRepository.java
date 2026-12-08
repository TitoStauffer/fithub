package com.fithub.account.domain.subscription;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Persistência das assinaturas (porta do domínio). */
public interface SubscriptionRepository {

    /** Grava a assinatura de um profissional novo, na transação do cadastro. */
    void add(Subscription subscription);

    Optional<Subscription> findByProfessional(UUID professionalId);

    /**
     * A assinatura do profissional, travada até o fim da transação (DEV-0270): um pagamento ou estorno em andamento
     * termina antes, e um que chega depois espera, como na republicação dos limites (DEV-0247).
     */
    Optional<Subscription> lockByProfessional(UUID professionalId);

    /**
     * Estende o período pago até {@code until} no plano {@code plan} (DEV-0100, DEV-0230); um pagamento mais antigo que
     * chega depois nunca encurta. Devolve a assinatura como ficou, ou vazio se o profissional não tem assinatura.
     */
    Optional<Subscription> extendPaidUntil(UUID professionalId, Instant until, Subscription.Plan plan);

    /**
     * Todas as assinaturas, travadas até o fim da transação, para republicar o evento quando o catálogo dos planos muda
     * (DEV-0230). Um pagamento que já mudou a assinatura é lido depois do commit dele; um que chega depois espera a
     * republicação (DEV-0247).
     */
    List<Subscription> all();

    /**
     * Registra {@code fingerprint} como os limites já publicados. Devolve verdadeiro só para quem trocou a impressão
     * digital: com duas instâncias subindo juntas, uma só republica.
     */
    boolean claimCatalog(String fingerprint, Instant now);

    /**
     * Encerra o período pago em {@code at} (estorno ou chargeback, DEV-0182), nunca depois do que já estava. Devolve a
     * assinatura como ficou só quando mudou: vazio se o período já terminava até {@code at}, ou se nada foi pago.
     */
    Optional<Subscription> endPaidAt(UUID professionalId, Instant at);

    /**
     * Troca o plano pago sem mexer no período (DEV-0300, subida de plano). Devolve a assinatura como ficou, ou vazio se
     * o profissional não tem assinatura.
     */
    Optional<Subscription> changePlan(UUID professionalId, Subscription.Plan plan);
}

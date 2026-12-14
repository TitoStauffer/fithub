package com.fithub.account.domain.subscription;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * O catálogo dos planos no banco (DEV-0331, porta do domínio). Cada leitura traz o valor em vigor, então a troca pelo
 * admin vale sem reiniciar o serviço. A primeira leitura com o banco vazio grava o catálogo da configuração.
 */
public interface PlanCatalogRepository {

    /** O catálogo da configuração ({@code fithub.plans.*}), que semeia o banco vazio na primeira subida. */
    record Seed(PlanCatalog catalog) {

        public Seed {
            Objects.requireNonNull(catalog, "catalog");
        }
    }

    /**
     * Uma troca do catálogo, lida da auditoria do admin.
     *
     * @param adminId o {@code sub} do admin que trocou
     * @param previous os termos de antes
     * @param current os termos que a troca gravou
     */
    record Change(
            String adminId,
            Instant changedAt,
            Map<Subscription.Plan, PlanCatalog.Terms> previous,
            Map<Subscription.Plan, PlanCatalog.Terms> current) {}

    /** O catálogo em vigor. */
    PlanCatalog current();

    /** O catálogo em vigor, travado até o fim da transação: duas trocas ao mesmo tempo passam uma depois da outra. */
    PlanCatalog lockCurrent();

    /** Grava o catálogo novo, na transação de quem chama. */
    void replace(PlanCatalog catalog);

    /** As últimas {@code limit} trocas, da mais nova para a mais antiga. */
    List<Change> changes(int limit);
}

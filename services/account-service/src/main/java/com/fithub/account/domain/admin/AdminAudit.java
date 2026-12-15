package com.fithub.account.domain.admin;

import java.time.Instant;
import java.util.UUID;

/**
 * Auditoria das ações do admin no account-service (DEV-0245, ADR-021): quem fez, quando, o quê, em quem e o valor
 * anterior e o novo. Grava na mesma transação da ação, para que nenhuma mudança fique sem registro. Nunca guarda dado
 * de saúde, que o admin não vê.
 */
public interface AdminAudit {

    /** O que o admin fez. Cada ação nova do painel entra aqui. */
    enum Action {
        /** Conferiu ou recusou o registro do profissional no conselho (DEV-0231); o alvo é o profissional. */
        REGISTRATION_REVIEWED,
        /**
         * Abriu o detalhe da conta (DEV-0330): a parte do account-service, com a assinatura, o Plus e os pagamentos; o
         * alvo é a conta, e nada muda.
         */
        ACCOUNT_VIEWED,
        /**
         * A conta apareceu numa página da lista de contas (DEV-0354), com o plano em vigor, a próxima cobrança e o
         * atraso; o alvo é a conta, e nada muda.
         */
        ACCOUNT_LISTED,
        /**
         * Trocou os números do catálogo dos planos (DEV-0331): sem alvo de pessoa, com o catálogo de antes e o novo no
         * texto do {@code PlanCatalog.describe()}.
         */
        PLAN_CATALOG_CHANGED,
        /**
         * Bloqueou a conta (DEV-0334): o login foi desativado no Keycloak e as sessões, encerradas; o alvo é a conta, com
         * {@code blocked=false} no valor anterior e {@code blocked=true;reason=...} no novo.
         */
        ACCOUNT_BLOCKED,
        /**
         * Desbloqueou a conta (DEV-0334); o alvo é a conta, com o bloqueio que valia ({@code blocked=true;reason=...})
         * no valor anterior e {@code blocked=false;reason=...}, com o motivo do desbloqueio, no novo.
         */
        ACCOUNT_UNBLOCKED
    }

    /**
     * Registra a ação.
     *
     * @param adminId o {@code sub} do token do admin
     * @param targetId a conta ou o profissional que a ação mudou; nulo quando não há alvo de pessoa
     * @param previousValue o valor antes da ação; nulo quando não havia
     * @param newValue o valor depois da ação; nulo quando a ação não deixa valor
     */
    void record(String adminId, Action action, UUID targetId, String previousValue, String newValue, Instant at);
}

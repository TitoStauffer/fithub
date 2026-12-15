package com.fithub.client.domain.admin;

import java.time.Instant;
import java.util.UUID;

/**
 * Auditoria das ações do admin no client-service (DEV-0330, ADR-021), no formato da do account-service: quem fez,
 * quando, o quê, em quem e o valor anterior e o novo. Grava na mesma transação da ação. Só ids e os valores da ação
 * (a data e o motivo da cortesia, a validade do convite reenviado), nunca dado de saúde nem o termo que o admin buscou.
 */
public interface AdminAudit {

    /** O que o admin fez. Cada ação nova do painel no client-service entra aqui. */
    enum Action {
        /** A conta apareceu no resultado de uma busca do admin (nome e e-mail); o alvo é a conta. */
        ACCOUNT_FOUND,
        /** Abriu o detalhe da conta: a parte do client-service, com papéis, vínculos e último acesso. */
        ACCOUNT_VIEWED,
        /**
         * Abriu uma página da lista de contas (DEV-0354); sem alvo, com os filtros e a página no valor novo, sem dado
         * pessoal.
         */
        ACCOUNTS_LISTED,
        /** A conta apareceu numa página da lista de contas (nome, e-mail, plano e acesso); o alvo é a conta. */
        ACCOUNT_LISTED,
        /**
         * Concedeu (ou trocou) o Plus de cortesia (DEV-0333); o alvo é o cliente, com a data e o motivo no valor novo e
         * a cortesia que ainda valia, se havia, no anterior.
         */
        PLUS_COURTESY_GRANTED,
        /**
         * Encerrou o Plus de cortesia antes da data (DEV-0333); o alvo é o cliente, com a cortesia que valia no valor
         * anterior e o instante e o motivo do encerramento no novo.
         */
        PLUS_COURTESY_ENDED,
        /**
         * Reenviou o convite pendente do profissional (DEV-0364), com token e código novos; o alvo é o profissional, com
         * o id do convite e a validade anterior no valor anterior e o id, a validade nova e o motivo no novo. Nunca o
         * e-mail do convidado.
         */
        INVITATION_RESENT
    }

    /**
     * Registra a ação.
     *
     * @param adminId o {@code sub} do token do admin
     * @param targetId a conta que a ação leu ou mudou; nulo quando não há alvo de pessoa
     * @param previousValue o valor antes da ação; nulo quando não havia
     * @param newValue o valor depois da ação; nulo quando a ação não deixa valor
     */
    void record(String adminId, Action action, UUID targetId, String previousValue, String newValue, Instant at);
}

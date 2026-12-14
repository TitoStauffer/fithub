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
        REGISTRATION_REVIEWED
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

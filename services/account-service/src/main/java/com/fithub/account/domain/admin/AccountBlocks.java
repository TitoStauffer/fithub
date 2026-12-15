package com.fithub.account.domain.admin;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * O bloqueio das contas pelo admin (porta do domínio, DEV-0334, ADR-021): o estado mais recente de cada conta e se o
 * provedor de identidade já o reflete. O histórico fica na {@link AdminAudit}.
 */
public interface AccountBlocks {

    /**
     * O estado de uma conta.
     *
     * @param reason o motivo do bloqueio em vigor; nulo com a conta desbloqueada
     * @param applied se o provedor de identidade já reflete o estado
     */
    record AccountBlock(UUID accountId, boolean blocked, String reason, Instant changedAt, boolean applied) {

        /** A conta que nunca foi bloqueada. */
        public static AccountBlock none(UUID accountId) {
            return new AccountBlock(accountId, false, null, null, true);
        }
    }

    Optional<AccountBlock> find(UUID accountId);

    /**
     * Trava a linha da conta até o fim da transação, criando-a desbloqueada se ela não existe, e devolve o estado. Só
     * dentro de uma transação: duas ações do admin na mesma conta rodam uma depois da outra.
     */
    AccountBlock lock(UUID accountId, Instant now);

    /** Grava o estado novo da conta travada. */
    void save(AccountBlock block);

    /**
     * Trava a linha da conta e devolve o estado; vazio se a conta não tem linha ou se outra transação a tem travada (ela
     * é que está levando o estado ao provedor de identidade).
     */
    Optional<AccountBlock> lockIfFree(UUID accountId);

    /** O provedor de identidade já reflete o estado da conta travada. */
    void markApplied(UUID accountId);

    /** As contas com o estado ainda por levar ao provedor de identidade, da mudança mais antiga para a mais nova. */
    List<UUID> pending(int limit);

    /** Apaga o estado da conta, com o motivo em vigor (exclusão da conta, ADR-012); sem linha, nada muda. */
    void erase(UUID accountId);
}

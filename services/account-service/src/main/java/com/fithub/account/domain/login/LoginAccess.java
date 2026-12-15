package com.fithub.account.domain.login;

import java.util.UUID;

/**
 * Liga e desliga o login da conta no provedor de identidade (porta do domínio, DEV-0334, ADR-021): o bloqueio pelo
 * admin. Desligar não apaga nada da conta.
 */
public interface LoginAccess {

    /**
     * Desativa o login e encerra todas as sessões abertas da conta, para o refresh token deixar de valer. Repetir não
     * muda nada.
     *
     * @throws RefusedException se o provedor recusa a conta (fora do alcance do serviço, como uma conta admin, ou sem
     *     login)
     * @throws UnavailableException se o provedor não confirmou
     */
    void disable(UUID accountId);

    /**
     * Reativa o login. Repetir não muda nada; a conta sem login (apagada depois do bloqueio) conta como reativada.
     *
     * @throws RefusedException se o provedor recusa a conta (fora do alcance do serviço)
     * @throws UnavailableException se o provedor não confirmou
     */
    void enable(UUID accountId);

    /** O provedor recusou a conta: tentar de novo não adianta. */
    final class RefusedException extends RuntimeException {

        public RefusedException() {
            super("Esta conta não pode ser bloqueada pelo painel: ela é administrativa ou não tem login.");
        }
    }

    /** O provedor não respondeu ou respondeu com erro passageiro: dá para tentar de novo. */
    final class UnavailableException extends RuntimeException {

        public UnavailableException(Throwable cause) {
            super("O serviço de login não respondeu. Tente de novo em instantes.", cause);
        }
    }
}

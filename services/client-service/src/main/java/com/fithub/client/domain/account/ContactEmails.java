package com.fithub.client.domain.account;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * O e-mail das contas, lido do token, para os avisos do acompanhamento (DEV-0244, decisão do Tito em 01/12/2026). Dado
 * pessoal: entra na exportação e sai na exclusão da conta.
 */
public interface ContactEmails {

    /** Guarda ou troca o e-mail da conta. */
    void remember(UUID accountId, String email, Instant at);

    Optional<String> find(UUID accountId);
}

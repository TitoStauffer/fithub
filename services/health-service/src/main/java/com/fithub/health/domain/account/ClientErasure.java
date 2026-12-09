package com.fithub.health.domain.account;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Exclusão do titular que excluiu a conta, no health-service (porta do domínio, DEV-0316, ADR-012, ADR-019). */
public interface ClientErasure {

    /**
     * Apaga de vez tudo o que é do titular no health-service (hoje, as projeções dos vínculos e do direito; com as
     * DEV-0317 e DEV-0318, também os aceites e os totais diários) e guarda o id na lista de contas excluídas. Chamado
     * dentro da transação do consumo.
     */
    void erase(UUID clientId, Instant at);

    /**
     * Se o titular excluiu a conta no instante do evento ou depois dele. Um evento posterior à exclusão é de uma conta
     * que voltou: a conta que também é de profissional mantém o login e o id (DEV-0161, DEV-0165).
     */
    boolean deletedAtOrAfter(UUID clientId, Instant occurredAt);

    /** Tira da lista as contas excluídas antes de {@code cutoff}. Devolve quantas saíram. */
    int purgeDeletedBefore(Instant cutoff);

    /** Uma conta da lista de contas excluídas, com a data da exclusão. */
    record DeletedAccount(UUID clientId, Instant deletedAt) {}

    /** A lista de contas excluídas, da mais antiga para a mais nova (DEV-0172). */
    List<DeletedAccount> deletedAccounts();

    /** Se a infra/backup/restore.sh restaurou o banco e a reaplicação ainda não rodou (DEV-0172). */
    boolean restorePending();

    /** A reaplicação terminou: o marcador de restauração sai. */
    void clearRestorePending();
}

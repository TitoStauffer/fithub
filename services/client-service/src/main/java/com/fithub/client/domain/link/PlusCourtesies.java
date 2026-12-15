package com.fithub.client.domain.link;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;

/** O Plus de cortesia de cada cliente (DEV-0333, porta do domínio): uma linha por cliente, a última concessão. */
public interface PlusCourtesies {

    /**
     * Trava o perfil de cliente da conta até o fim da transação, para a exclusão da conta esperar a concessão (ou a
     * concessão esperar a exclusão e não achar o perfil).
     *
     * @return {@code false} se a conta não tem o perfil de cliente: só profissional, excluída ou desconhecida
     */
    boolean lockClient(UUID clientId);

    /** A cortesia do cliente, valendo ou não; vazio se ele nunca teve. */
    Optional<PlusCourtesy> find(UUID clientId);

    /** Grava a cortesia, trocando a anterior: a data, o motivo e a concessão novos, sem encerramento. */
    void grant(UUID clientId, LocalDate untilOn, String reason, Instant at);

    /** Encerra a cortesia em {@code at}, com o motivo. A aplicação só chama com a cortesia valendo. */
    void end(UUID clientId, String reason, Instant at);
}

package com.fithub.nutrition.domain.access;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Projeção local dos vínculos entre clientes e nutricionistas (DEV-0151, ADR-003): decide o acesso sem perguntar ao
 * client-service. Só vínculos de nutricionista chegam aqui (BR-03).
 */
public interface LinkProjection {

    /**
     * Vínculo ativado, com a data do acompanhamento quando o evento a traz (DEV-0240; nula no evento antigo). Não
     * reativa um vínculo que já chegou encerrado nem volta para trás a data de uma renovação que chegou antes.
     */
    void activate(UUID linkId, UUID clientId, UUID professionalId, Instant occurredAt, LocalDate followUpUntil);

    /**
     * A data do acompanhamento mudou (DEV-0240). Vale a do evento mais novo; nunca reativa um vínculo encerrado, e
     * cria o vínculo ativo se a renovação chegou antes da ativação.
     */
    void renew(UUID linkId, UUID clientId, UUID professionalId, LocalDate followUpUntil, Instant occurredAt);

    /** Vínculo encerrado; registra o encerramento mesmo que a ativação ainda não tenha chegado. */
    void end(UUID linkId, UUID clientId, UUID professionalId, Instant occurredAt);

    /** Se o cliente tem vínculo ativo com algum profissional deste serviço (DEV-0153). */
    boolean hasAnyActiveLink(UUID clientId);

    /** Se o profissional tem vínculo ativo com o cliente, dentro da data do acompanhamento (DEV-0240). */
    boolean hasActiveLink(UUID professionalId, UUID clientId);

    /** Os pacientes com vínculo ativo com a nutricionista (DEV-0092). */
    List<UUID> activeClients(UUID professionalId);
}

package com.fithub.health.domain.access;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Projeção local dos vínculos entre clientes e profissionais, dos dois tipos (DEV-0316, ADR-019, item 2): a leitura do
 * profissional decide o acesso por ela, sem perguntar ao client-service (ADR-003). O vencimento da data do
 * acompanhamento não gera evento: quem lê confere a data.
 */
public interface LinkProjection {

    /**
     * Vínculo ativado, com a data do acompanhamento quando o evento a traz (nula no evento antigo). Não reativa um
     * vínculo que já chegou encerrado nem volta para trás a data de uma renovação mais nova que chegou antes.
     */
    void activate(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            Instant occurredAt,
            LocalDate followUpUntil);

    /**
     * A data do acompanhamento mudou. Vale a do evento mais novo; nunca reativa um vínculo encerrado, e cria o vínculo
     * ativo se a renovação chegou antes da ativação.
     */
    void renew(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            ProfessionalType type,
            LocalDate followUpUntil,
            Instant occurredAt);

    /** Vínculo encerrado; registra o encerramento mesmo que a ativação ainda não tenha chegado. */
    void end(UUID linkId, UUID clientId, UUID professionalId, ProfessionalType type, Instant occurredAt);
}

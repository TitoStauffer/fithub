package com.fithub.training.domain.access;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Projeção local dos vínculos entre clientes e personais (DEV-0039, ADR-003): decide o acesso sem perguntar ao
 * client-service. Só vínculos de personal chegam aqui (BR-03).
 */
public interface LinkProjection {

    /**
     * Vínculo ativado, com a data do acompanhamento quando o evento a traz (DEV-0240; nula no evento antigo) e a escolha
     * do cliente sobre o histórico de treinos (DEV-0291). Não reativa um vínculo que já chegou encerrado nem volta para
     * trás a data de uma renovação que chegou antes.
     */
    void activate(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            Instant occurredAt,
            LocalDate followUpUntil,
            boolean sharesTrainingHistory);

    /**
     * A data do acompanhamento mudou (DEV-0240). Vale a do evento mais novo; nunca reativa um vínculo encerrado, e
     * cria o vínculo ativo se a renovação chegou antes da ativação.
     */
    void renew(UUID linkId, UUID clientId, UUID professionalId, LocalDate followUpUntil, Instant occurredAt);

    /** Vínculo encerrado; registra o encerramento mesmo que a ativação ainda não tenha chegado. */
    void end(UUID linkId, UUID clientId, UUID professionalId, Instant occurredAt);

    /** Se o cliente tem vínculo ativo com algum profissional deste serviço (DEV-0153). */
    boolean hasAnyActiveLink(UUID clientId);

    /**
     * Se o cliente tem vínculo ativo com algum personal, dentro da data do acompanhamento (DEV-0256): com ele, a ficha
     * própria fica só para consulta.
     */
    boolean followedByPersonal(UUID clientId);

    /** Se o profissional tem vínculo ativo com o cliente, dentro da data do acompanhamento (DEV-0240). */
    boolean hasActiveLink(UUID professionalId, UUID clientId);

    /**
     * Desde quando o personal vê as sessões e os recordes do aluno (DEV-0291): o dia em que o vínculo ativo começou, no
     * calendário de São Paulo, quando o cliente escolheu não compartilhar o histórico; vazio quando compartilha. Vínculo
     * cuja ativação ainda não chegou conta como não compartilhado, a partir de hoje.
     */
    Optional<LocalDate> historyStart(UUID professionalId, UUID clientId);

    /** Os alunos com vínculo ativo com o personal (DEV-0091). */
    List<UUID> activeClients(UUID professionalId);
}

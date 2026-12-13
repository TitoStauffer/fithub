package com.fithub.health.domain.consent;

import com.fithub.health.domain.access.ProfessionalType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Aceites dos dados de saúde por vínculo e o histórico de cada mudança (porta do domínio, DEV-0317, FR-68, ADR-019,
 * item 5). O aceite pertence ao vínculo ({@code linkId}): um vínculo novo, mesmo com o mesmo profissional, nasce sem
 * aceite, ou seja, desligado; a renovação é o mesmo vínculo e mantém o aceite como o cliente o deixou.
 */
public interface HealthConsents {

    /** Quem mudou o aceite: o próprio cliente ou o encerramento do vínculo. */
    enum Origin {
        CLIENT,
        LINK_ENDED
    }

    /**
     * Um vínculo ativo do cliente com o estado do aceite. Sem aceite gravado, desligado, sem versão nem data.
     *
     * @param termsVersion a versão do termo do último aceite ligado; nula se nunca foi ligado
     * @param changedAt quando o aceite mudou pela última vez; nulo se nunca mudou
     */
    record LinkConsent(
            UUID linkId,
            UUID professionalId,
            ProfessionalType professionalType,
            boolean granted,
            String termsVersion,
            Instant changedAt) {}

    /** Uma mudança do aceite, como fica no histórico. */
    record Change(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            boolean granted,
            String termsVersion,
            Origin origin,
            Instant occurredAt) {}

    /** Os vínculos ativos do cliente, dentro da data do acompanhamento, com o aceite de cada um. */
    List<LinkConsent> activeLinksOf(UUID clientId);

    /**
     * O vínculo ativo do cliente com o profissional, dentro da data do acompanhamento, travado até o fim da transação
     * para duas mudanças simultâneas não gravarem o histórico em dobro. Vazio se o vínculo não é deste cliente.
     */
    Optional<LinkConsent> lockActiveLink(UUID clientId, UUID professionalId);

    /**
     * O vínculo ativo do cliente com o profissional, dentro da data do acompanhamento, com o aceite, para a leitura do
     * profissional (DEV-0319). Sem trava. Vazio se não há vínculo ativo entre os dois.
     */
    Optional<LinkConsent> activeLink(UUID clientId, UUID professionalId);

    /** Grava o novo estado do aceite do vínculo e a linha do histórico, na mesma transação. */
    void record(Change change);

    /**
     * O vínculo terminou: o aceite ligado é desligado, com a linha do histórico de origem {@link Origin#LINK_ENDED}.
     * Sem aceite ligado, nada muda.
     */
    void revokeForEndedLink(UUID linkId, Instant occurredAt);

    /** Todos os aceites do cliente, de vínculos ativos ou não, para a exportação. */
    List<LinkConsent> allOf(UUID clientId);

    /** O histórico das mudanças dos aceites do cliente, do mais antigo para o mais novo, para a exportação. */
    List<Change> historyOf(UUID clientId);
}

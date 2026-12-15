package com.fithub.client.domain.invitation;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Persistência dos convites (porta do domínio). */
public interface InvitationRepository {

    /**
     * Grava o convite novo. Devolve {@code false} se o hash do token ou do código já existir (colisão,
     * praticamente impossível): quem chama gera outros segredos e tenta de novo.
     */
    boolean saveNew(Invitation invitation);

    Optional<Invitation> findById(UUID id);

    Optional<Invitation> findByTokenHash(String tokenHash);

    Optional<Invitation> findByCodeHash(String codeHash);

    /** Convites do profissional, do mais novo para o mais antigo. */
    List<Invitation> listByProfessional(UUID professionalId);

    /**
     * Os convites pendentes, dentro da validade e com e-mail do profissional, do mais novo para o mais antigo: os que
     * o admin pode reenviar (DEV-0364).
     */
    List<Invitation> listPendingWithEmail(UUID professionalId, Instant now);

    /**
     * Lê o convite travando a linha até o fim da transação (DEV-0364): o reenvio e o aceite do mesmo convite não se
     * cruzam.
     */
    Optional<Invitation> lockById(UUID id);

    /**
     * Marca o convite como aceito se ele ainda estiver pendente, dentro da validade e com o mesmo token que o aceite
     * leu, numa instrução só: de dois aceites simultâneos, só um consegue (uso único), e o link trocado por um reenvio
     * no meio do aceite não vale mais (DEV-0364). Devolve {@code false} se o convite já não valia.
     */
    boolean markAccepted(UUID id, String tokenHash, Instant now);

    /** Grava a mudança de situação (cancelamento). */
    void updateStatus(Invitation invitation);

    /** Grava o token, o código e a validade novos do reenvio (DEV-0364). */
    void renew(Invitation invitation);
}

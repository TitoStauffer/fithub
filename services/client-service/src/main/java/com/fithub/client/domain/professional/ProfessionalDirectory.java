package com.fithub.client.domain.professional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** Projeção dos profissionais no client-service (porta do domínio). */
public interface ProfessionalDirectory {

    Optional<Professional> findById(UUID id);

    /** Profissional dono do código pessoal (já normalizado). */
    Optional<Professional> findByInviteCode(String code);

    /**
     * Grava o profissional vindo do {@code ProfissionalCadastrado}. Repetir o mesmo profissional atualiza nome
     * e tipo e mantém o código pessoal; o primeiro registro ganha um código novo.
     */
    void register(UUID id, ProfessionalType type, String name, Instant registeredAt);

    /**
     * Grava a conferência do registro vinda do {@code RegistroConferido} (DEV-0268). Vale a mais nova por
     * {@code reviewedAt}: um evento mais antigo que chega depois não desfaz o mais novo, e repetir o mesmo não muda nada.
     */
    void reviewRegistration(UUID id, RegistrationSituation situation, Instant reviewedAt);

    /** Troca o código pessoal do profissional; o antigo deixa de valer. Devolve o novo. */
    String rotateInviteCode(UUID id, Instant now);
}

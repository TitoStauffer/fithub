package com.fithub.client.domain.professional;

import java.util.Objects;
import java.util.UUID;

/**
 * Profissional como o client-service o conhece (DEV-0035): projeção do {@code ProfissionalCadastrado}, mais o
 * código pessoal que ele compartilha com os clientes.
 *
 * @param id o {@code sub} da conta do profissional (ADR-009)
 * @param inviteCode código pessoal: permanente até o profissional trocá-lo
 * @param registrationVerified o registro no conselho foi conferido (DEV-0268): o cliente vê o selo; sem conferência ou
 *     com o registro recusado, nada aparece
 */
public record Professional(
        UUID id, ProfessionalType type, String name, String inviteCode, boolean registrationVerified) {

    /** O profissional sem conferência do registro. */
    public Professional(UUID id, ProfessionalType type, String name, String inviteCode) {
        this(id, type, name, inviteCode, false);
    }

    public Professional {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(name, "name");
        Objects.requireNonNull(inviteCode, "inviteCode");
    }
}

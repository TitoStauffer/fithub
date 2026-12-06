package com.fithub.client.domain.professional;

/** O resultado da conferência do registro do profissional no conselho (RegistroConferido v1, DEV-0231). */
public enum RegistrationSituation {
    VERIFIED,
    REJECTED;

    /** O valor do contrato; outro valor, ou nenhum, é {@link IllegalArgumentException}. */
    public static RegistrationSituation fromContract(String value) {
        return valueOf(String.valueOf(value));
    }
}

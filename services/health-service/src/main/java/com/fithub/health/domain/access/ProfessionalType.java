package com.fithub.health.domain.access;

import java.util.Arrays;
import java.util.Optional;

/**
 * Tipo do profissional do vínculo (ADR-019, item 2). O health projeta os dois: o corte do que cada um vê é feito na
 * leitura (item 6), não na projeção.
 */
public enum ProfessionalType {
    PERSONAL_TRAINER("personal_trainer"),
    NUTRITIONIST("nutritionist");

    private final String contractValue;

    ProfessionalType(String contractValue) {
        this.contractValue = contractValue;
    }

    /** O tipo pelo valor do campo {@code professionalType} dos eventos de vínculo; vazio fora do contrato v1. */
    public static Optional<ProfessionalType> fromContract(String value) {
        return Arrays.stream(values())
                .filter(type -> type.contractValue.equals(value))
                .findFirst();
    }
}

package com.fithub.client.domain.assessment;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.UUID;

/**
 * Avaliação corporal (DEV-0044, FR-14, FR-15). O cliente é o dono (BR-01); os profissionais vinculados veem
 * (BR-04). Imutável: corrige-se registrando outra.
 *
 * <p>Decisões do Agent na ausência do Tito, para revisão: tipos e autores abaixo, faixas de peso e circunferências,
 * e {@code sexForFormulas} só para os cálculos de % de gordura (o gênero do perfil pode ser "outro" ou "prefiro não
 * informar").
 *
 * @param clientId o {@code sub} da conta do cliente (ADR-009)
 * @param authorId o {@code sub} de quem registrou
 * @param sexForFormulas sexo usado nas fórmulas de % de gordura, ou {@code null} (sem cálculo)
 * @param photosErasedForInactivityAt quando as fotos de evolução saíram por inatividade no plano grátis (DEV-0298), ou
 *     {@code null}
 */
public record Assessment(
        UUID id,
        UUID clientId,
        Type type,
        LocalDate measuredOn,
        BigDecimal weightKg,
        Circumferences circumferences,
        Sex sexForFormulas,
        Skinfolds skinfolds,
        BodyFat bodyFat,
        UUID authorId,
        AuthorRole authorRole,
        Instant createdAt,
        Instant photosErasedForInactivityAt) {

    /** Presencial é do profissional; online (autoaferida) é do cliente (FR-15). */
    public enum Type {
        PRESENTIAL,
        ONLINE
    }

    public enum AuthorRole {
        CLIENT,
        PROFESSIONAL
    }

    public enum Sex {
        FEMALE,
        MALE
    }

    public static final BigDecimal MIN_WEIGHT = new BigDecimal("20");
    public static final BigDecimal MAX_WEIGHT = new BigDecimal("400");

    /** A avaliação com as fotos que tiver (nenhuma saída por inatividade). */
    public Assessment(
            UUID id,
            UUID clientId,
            Type type,
            LocalDate measuredOn,
            BigDecimal weightKg,
            Circumferences circumferences,
            Sex sexForFormulas,
            Skinfolds skinfolds,
            BodyFat bodyFat,
            UUID authorId,
            AuthorRole authorRole,
            Instant createdAt) {
        this(
                id,
                clientId,
                type,
                measuredOn,
                weightKg,
                circumferences,
                sexForFormulas,
                skinfolds,
                bodyFat,
                authorId,
                authorRole,
                createdAt,
                null);
    }

    public Assessment {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(clientId, "clientId");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(authorId, "authorId");
        Objects.requireNonNull(authorRole, "authorRole");
        Objects.requireNonNull(createdAt, "createdAt");
        if (measuredOn == null) {
            throw new InvalidAssessmentException("measuredOn", "Informe a data da medição.");
        }
        Measures.requireInRange(
                "weightKg", weightKg, MIN_WEIGHT, MAX_WEIGHT, "O peso vai de 20 a 400 kg, com até 1 casa decimal.");
        circumferences = circumferences == null ? Circumferences.NONE : circumferences;
        skinfolds = skinfolds == null ? Skinfolds.NONE : skinfolds;
        bodyFat = bodyFat == null ? BodyFat.NONE : bodyFat;
        if (type == Type.ONLINE && skinfolds.any()) {
            throw new InvalidAssessmentException("skinfolds", "Dobras cutâneas só na avaliação presencial.");
        }
        if ((type == Type.PRESENTIAL) != (authorRole == AuthorRole.PROFESSIONAL)) {
            throw new IllegalArgumentException("Avaliação presencial é do profissional; online, da própria pessoa.");
        }
    }

    /** Avaliação nova, com a data da medição conferida contra hoje: medição no futuro é recusada. */
    public static Assessment record(
            UUID id,
            UUID clientId,
            Type type,
            LocalDate measuredOn,
            BigDecimal weightKg,
            Circumferences circumferences,
            Sex sexForFormulas,
            Skinfolds skinfolds,
            UUID authorId,
            AuthorRole authorRole,
            Integer ageAtMeasurement,
            Integer heightCm,
            BigDecimal bioimpedanceBodyFatPercent,
            LocalDate today,
            Instant now) {
        if (measuredOn != null && measuredOn.isAfter(today)) {
            throw new InvalidAssessmentException("measuredOn", "A data da medição não pode estar no futuro.");
        }
        Skinfolds folds = skinfolds == null ? Skinfolds.NONE : skinfolds;
        // % de gordura calculado uma vez, na gravação (FR-16); sem os dados do protocolo, fica vazio.
        // A Marinha é a estimativa da avaliação online (FR-17); grava a altura do perfil usada na conta.
        BigDecimal navy = type == Type.ONLINE && circumferences != null
                ? BodyFatFormulas.navy(sexForFormulas, heightCm, circumferences).orElse(null)
                : null;
        BodyFat bodyFat = new BodyFat(
                BodyFatFormulas.pollock3(sexForFormulas, ageAtMeasurement, folds)
                        .orElse(null),
                BodyFatFormulas.pollock7(sexForFormulas, ageAtMeasurement, folds)
                        .orElse(null),
                navy,
                navy == null ? null : heightCm,
                bioimpedanceBodyFatPercent);
        return new Assessment(
                id,
                clientId,
                type,
                measuredOn,
                weightKg,
                circumferences,
                sexForFormulas,
                folds,
                bodyFat,
                authorId,
                authorRole,
                now);
    }
}

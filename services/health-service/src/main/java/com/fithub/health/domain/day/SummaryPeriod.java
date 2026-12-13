package com.fithub.health.domain.day;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.Optional;

/**
 * O período do resumo de saúde (DEV-0319, ADR-019, itens 6 e 8). A janela termina hoje, no calendário de São Paulo, e
 * conta hoje:
 *
 * <ul>
 *   <li>{@code week}: os últimos 7 dias, um total por dia;
 *   <li>{@code month}: os últimos 30 dias, um total por dia;
 *   <li>{@code 12w}: as últimas 12 semanas em blocos de 7 dias corridos, o último terminando hoje (não a semana ISO:
 *       todo bloco tem 7 dias e o da semana atual não fica pela metade).
 * </ul>
 *
 * No grátis, só a semana é liberada.
 */
public enum SummaryPeriod {
    WEEK("week", 7, 1),
    MONTH("month", 30, 1),
    TWELVE_WEEKS("12w", 84, 7);

    private final String contractValue;
    private final int days;
    private final int bucketDays;

    SummaryPeriod(String contractValue, int days, int bucketDays) {
        this.contractValue = contractValue;
        this.days = days;
        this.bucketDays = bucketDays;
    }

    /** O período pelo valor do parâmetro {@code period}; vazio fora de {@code week}, {@code month} e {@code 12w}. */
    public static Optional<SummaryPeriod> fromContract(String value) {
        return Arrays.stream(values())
                .filter(period -> period.contractValue.equals(value))
                .findFirst();
    }

    public String contractValue() {
        return contractValue;
    }

    /** Quantos dias cada total soma: 1 na semana e no mês, 7 nas 12 semanas. */
    public int bucketDays() {
        return bucketDays;
    }

    /** O primeiro dia da janela, que termina em {@code today} e o conta. */
    public LocalDate firstDay(LocalDate today) {
        return today.minusDays(days - 1L);
    }

    /** Se o período vale também no grátis (PRD 9.2, ADR-019, item 8): só a semana. */
    public boolean freePlan() {
        return this == WEEK;
    }
}

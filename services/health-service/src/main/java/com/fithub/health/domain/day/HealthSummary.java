package com.fithub.health.domain.day;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;

/**
 * O resumo dos totais de saúde de um período (DEV-0319, ADR-019, itens 6 e 8), calculado na leitura e nunca gravado.
 * Os totais são um por dia (semana e mês) ou um por bloco de 7 dias (12 semanas); as médias são por dia, cada métrica
 * contando só os dias em que ela veio. A mesma agregação serve aos dois:
 *
 * <ul>
 *   <li>passos, distância e calorias ativas: soma no bloco, média por dia com dado no período;
 *   <li>sono: média por dia com sono, o total e cada estágio contando só os dias em que o estágio veio;
 *   <li>frequência cardíaca: média das médias diárias e das de repouso; a mínima é a menor e a máxima, a maior;
 *   <li>atividades: no bloco, a soma dos minutos e das sessões de cada tipo; na média, os minutos de cada tipo por dia
 *       com atividades sincronizadas (o dia que veio com a lista vazia conta como zero).
 * </ul>
 *
 * Dia fora da janela é ignorado. Valor ausente fica nulo: o dia sem dado não vira zero.
 *
 * @param lastSyncedAt o último envio do app, de qualquer dia; nulo se o cliente nunca sincronizou
 * @param alerts os avisos (DEV-0320), sempre sobre a última semana, em qualquer período; vazia sem nenhum
 */
public record HealthSummary(
        SummaryPeriod period,
        LocalDate from,
        LocalDate to,
        Instant lastSyncedAt,
        List<Totals> totals,
        Averages averages,
        List<HealthAlert> alerts) {

    /** Os totais de um dia ou de um bloco de 7 dias; {@code from} e {@code to} entram no bloco. */
    public record Totals(
            LocalDate from,
            LocalDate to,
            Integer steps,
            Integer distanceMeters,
            Integer activeCalories,
            HealthDay.Sleep sleep,
            HealthDay.HeartRate heartRate,
            List<HealthDay.Activity> activities) {}

    /** As médias por dia do período, cada uma só dos dias com a métrica. */
    public record Averages(
            Integer steps,
            Integer distanceMeters,
            Integer activeCalories,
            HealthDay.Sleep sleep,
            HealthDay.HeartRate heartRate,
            List<ActivityAverage> activities) {}

    /** Os minutos de um tipo de atividade por dia com atividades sincronizadas. */
    public record ActivityAverage(String type, Integer minutes) {}

    /** O resumo da janela que termina em {@code today} (São Paulo), a partir dos dias guardados do cliente. */
    public static HealthSummary of(SummaryPeriod period, LocalDate today, List<HealthDay> days, Instant lastSyncedAt) {
        LocalDate from = period.firstDay(today);
        List<HealthDay> sorted = days.stream()
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing(HealthDay::date))
                .toList();
        List<Totals> totals = new ArrayList<>();
        List<HealthDay> inWindow = new ArrayList<>();
        for (LocalDate start = from; !start.isAfter(today); start = start.plusDays(period.bucketDays())) {
            LocalDate first = start;
            LocalDate last = start.plusDays(period.bucketDays() - 1L);
            List<HealthDay> block = sorted.stream()
                    .filter(day -> !day.date().isBefore(first) && !day.date().isAfter(last))
                    .toList();
            inWindow.addAll(block);
            totals.add(totals(first, last, block));
        }
        return new HealthSummary(period, from, today, lastSyncedAt, totals, averages(inWindow), List.of());
    }

    /** O mesmo resumo com os avisos, calculados à parte porque olham uma janela própria ({@link HealthAlert}). */
    public HealthSummary withAlerts(List<HealthAlert> computed) {
        return new HealthSummary(period, from, to, lastSyncedAt, totals, averages, List.copyOf(computed));
    }

    /**
     * O que a nutricionista vê (ADR-019, item 6): só passos, calorias ativas e sono. A distância, a frequência cardíaca
     * e as atividades saem do resumo, nos totais e nas médias, e o aviso de frequência cardíaca sai da lista; os de
     * sono e de passos ficam com os valores, que ela vê.
     */
    public HealthSummary forNutritionist() {
        List<Totals> cut = totals.stream()
                .map(bucket -> new Totals(
                        bucket.from(),
                        bucket.to(),
                        bucket.steps(),
                        null, // distância: fora do que a nutricionista vê
                        bucket.activeCalories(),
                        bucket.sleep(),
                        null, // frequência cardíaca do bloco: fora
                        null)) // atividades do bloco: fora
                .toList();
        Averages cutAverages = new Averages(
                averages.steps(),
                null, // distância média: fora
                averages.activeCalories(),
                averages.sleep(),
                null, // frequência cardíaca média: fora
                null); // atividades médias: fora
        List<HealthAlert> cutAlerts = alerts.stream()
                .filter(alert -> alert.type() != HealthAlert.Type.RESTING_HEART_RATE_HIGH)
                .toList();
        return new HealthSummary(period, from, to, lastSyncedAt, cut, cutAverages, cutAlerts);
    }

    private static Totals totals(LocalDate from, LocalDate to, List<HealthDay> days) {
        return new Totals(
                from,
                to,
                sum(values(days, HealthDay::steps)),
                sum(values(days, HealthDay::distanceMeters)),
                sum(values(days, HealthDay::activeCalories)),
                sleep(days),
                heartRate(days),
                activityTotals(days));
    }

    private static Averages averages(List<HealthDay> days) {
        return new Averages(
                average(values(days, HealthDay::steps)),
                average(values(days, HealthDay::distanceMeters)),
                average(values(days, HealthDay::activeCalories)),
                sleep(days),
                heartRate(days),
                activityAverages(days));
    }

    /** A média por dia com sono: num bloco de um dia, é o sono do dia. */
    private static HealthDay.Sleep sleep(List<HealthDay> days) {
        List<HealthDay.Sleep> sleeps = values(days, HealthDay::sleep);
        if (sleeps.isEmpty()) {
            return null;
        }
        return new HealthDay.Sleep(
                average(values(sleeps, HealthDay.Sleep::totalMinutes)),
                average(values(sleeps, HealthDay.Sleep::lightMinutes)),
                average(values(sleeps, HealthDay.Sleep::deepMinutes)),
                average(values(sleeps, HealthDay.Sleep::remMinutes)),
                average(values(sleeps, HealthDay.Sleep::awakeMinutes)));
    }

    /** Média das médias e das de repouso; a menor das mínimas e a maior das máximas. */
    private static HealthDay.HeartRate heartRate(List<HealthDay> days) {
        List<HealthDay.HeartRate> rates = values(days, HealthDay::heartRate);
        if (rates.isEmpty()) {
            return null;
        }
        return new HealthDay.HeartRate(
                average(values(rates, HealthDay.HeartRate::average)),
                values(rates, HealthDay.HeartRate::minimum).stream()
                        .min(Integer::compare)
                        .orElse(null),
                values(rates, HealthDay.HeartRate::maximum).stream()
                        .max(Integer::compare)
                        .orElse(null),
                average(values(rates, HealthDay.HeartRate::resting)));
    }

    /** A soma dos minutos e das sessões de cada tipo, na ordem em que o tipo aparece. */
    private static List<HealthDay.Activity> activityTotals(List<HealthDay> days) {
        List<List<HealthDay.Activity>> lists = values(days, HealthDay::activities);
        if (lists.isEmpty()) {
            return null;
        }
        Map<String, long[]> byType = new LinkedHashMap<>();
        lists.stream().flatMap(List::stream).filter(Objects::nonNull).forEach(activity -> {
            long[] sums = byType.computeIfAbsent(activity.type(), type -> new long[2]);
            sums[0] += activity.minutes();
            sums[1] += activity.sessions();
        });
        List<HealthDay.Activity> totals = new ArrayList<>();
        byType.forEach(
                (type, sums) -> totals.add(new HealthDay.Activity(type, saturated(sums[0]), saturated(sums[1]))));
        return totals;
    }

    /** Os minutos de cada tipo divididos pelos dias com atividades sincronizadas. */
    private static List<ActivityAverage> activityAverages(List<HealthDay> days) {
        List<List<HealthDay.Activity>> lists = values(days, HealthDay::activities);
        List<HealthDay.Activity> totals = activityTotals(days);
        if (totals == null) {
            return null;
        }
        return totals.stream()
                .map(total -> new ActivityAverage(total.type(), divide(total.minutes(), lists.size())))
                .toList();
    }

    private static <T, V> List<V> values(List<T> items, Function<T, V> field) {
        return items.stream().map(field).filter(Objects::nonNull).toList();
    }

    private static Integer sum(List<Integer> values) {
        if (values.isEmpty()) {
            return null;
        }
        return saturated(values.stream().mapToLong(Integer::longValue).sum());
    }

    private static Integer average(List<Integer> values) {
        if (values.isEmpty()) {
            return null;
        }
        return divide(values.stream().mapToLong(Integer::longValue).sum(), values.size());
    }

    /** Divisão arredondada para o inteiro mais próximo (meio para cima). */
    private static Integer divide(long total, int count) {
        return saturated(Math.round((double) total / count));
    }

    /** A soma de valores sem teto (distância, calorias) não passa do maior inteiro. */
    private static Integer saturated(long value) {
        return (int) Math.min(value, Integer.MAX_VALUE);
    }
}

package com.fithub.health.domain.day;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;

/**
 * Um aviso do resumo de saúde (DEV-0320, ADR-019, item 8): regra fixa, sem IA ({@code NON-GOAL-03}), que compara a
 * última semana do cliente com a base, a média das 4 semanas anteriores dele mesmo. Calculado na leitura, nunca
 * gravado.
 *
 * <ul>
 *   <li><b>Janelas:</b> terminam ontem no calendário de São Paulo, porque hoje ainda está em andamento (os passos de
 *       hoje, pela manhã, dariam o aviso todo dia). A semana são os 7 dias até ontem; os "últimos 3 dias", os 3 dias
 *       até ontem; a base, os 28 dias antes da semana. A leitura precisa, então, dos 35 dias antes de hoje.
 *   <li><b>Médias:</b> por dia, contando só os dias com a métrica, na janela e na base.
 *   <li><b>Limite inclusivo:</b> a média exatamente no limiar já dá o aviso. A comparação é feita em inteiros, sem
 *       arredondar, para o limite ser exato.
 *   <li><b>Base insuficiente:</b> com menos de 14 dias com a métrica na base, o aviso daquela métrica não sai; sem
 *       nenhum dia com a métrica na janela, também não. Base com média zero não dá aviso de queda.
 *   <li><b>Dados parados:</b> pelo último envio do app, de qualquer dia, a 3 dias ou mais de agora; não depende da
 *       base. O cliente que nunca sincronizou não recebe esse aviso: não há o que parar.
 * </ul>
 *
 * @param current a média por dia da janela recente (minutos de sono, passos ou batimentos por minuto), arredondada;
 *     nula em {@link Type#DATA_STALE}
 * @param baseline a média por dia da base, arredondada; nula em {@link Type#DATA_STALE}
 */
public record HealthAlert(Type type, Integer current, Integer baseline) {

    /** Os tipos, estáveis no contrato; a lista sai nesta ordem. */
    public enum Type {
        /** Média do sono total dos últimos 3 dias 15% ou mais abaixo da base. */
        SLEEP_BELOW_NORMAL,
        /** Média diária de passos da semana 30% ou mais abaixo da base. */
        ACTIVITY_BELOW_NORMAL,
        /** Média da frequência cardíaca de repouso dos últimos 3 dias 10% ou mais acima da base. */
        RESTING_HEART_RATE_HIGH,
        /** Nenhuma sincronização há 3 dias ou mais. */
        DATA_STALE
    }

    static final int SLEEP_DROP_PERCENT = 15;
    static final int STEPS_DROP_PERCENT = 30;
    static final int RESTING_RISE_PERCENT = 10;
    static final int RECENT_DAYS = 3;
    static final int WEEK_DAYS = 7;
    static final int BASELINE_DAYS = 28;
    static final int MIN_BASELINE_DAYS = 14;
    static final Duration STALE_AFTER = Duration.ofDays(3);

    /** A soma e a quantidade de dias com a métrica numa janela. */
    private record Mean(long sum, int count) {

        Integer rounded() {
            return (int) Math.round((double) sum / count);
        }
    }

    /** O primeiro dia que os avisos leem: o início da base. */
    public static LocalDate firstDay(LocalDate today) {
        return lastDay(today).minusDays(WEEK_DAYS + BASELINE_DAYS - 1L);
    }

    /** O último dia das janelas: ontem, porque hoje ainda está em andamento. */
    private static LocalDate lastDay(LocalDate today) {
        return today.minusDays(1);
    }

    /**
     * Os avisos do cliente, na ordem de {@link Type}; lista vazia sem nenhum.
     *
     * @param today hoje, no calendário de São Paulo
     * @param now o instante da leitura, para os dados parados
     * @param days os dias guardados do cliente; os fora das janelas são ignorados
     * @param lastSyncedAt o último envio do app; nulo se o cliente nunca sincronizou
     */
    public static List<HealthAlert> evaluate(LocalDate today, Instant now, List<HealthDay> days, Instant lastSyncedAt) {
        LocalDate last = lastDay(today);
        LocalDate recentStart = last.minusDays(RECENT_DAYS - 1L);
        LocalDate weekStart = last.minusDays(WEEK_DAYS - 1L);
        LocalDate baselineStart = weekStart.minusDays(BASELINE_DAYS);
        LocalDate baselineEnd = weekStart.minusDays(1);
        Function<HealthDay, Integer> sleep =
                day -> day.sleep() == null ? null : day.sleep().totalMinutes();
        Function<HealthDay, Integer> resting =
                day -> day.heartRate() == null ? null : day.heartRate().resting();

        List<HealthAlert> alerts = new ArrayList<>();
        drop(
                        Type.SLEEP_BELOW_NORMAL,
                        mean(days, recentStart, last, sleep),
                        mean(days, baselineStart, baselineEnd, sleep),
                        SLEEP_DROP_PERCENT)
                .ifPresent(alerts::add);
        drop(
                        Type.ACTIVITY_BELOW_NORMAL,
                        mean(days, weekStart, last, HealthDay::steps),
                        mean(days, baselineStart, baselineEnd, HealthDay::steps),
                        STEPS_DROP_PERCENT)
                .ifPresent(alerts::add);
        rise(
                        Type.RESTING_HEART_RATE_HIGH,
                        mean(days, recentStart, last, resting),
                        mean(days, baselineStart, baselineEnd, resting),
                        RESTING_RISE_PERCENT)
                .ifPresent(alerts::add);
        if (lastSyncedAt != null && !lastSyncedAt.isAfter(now.minus(STALE_AFTER))) {
            alerts.add(new HealthAlert(Type.DATA_STALE, null, null));
        }
        return List.copyOf(alerts);
    }

    /** Recente ≤ base × (100 − queda) / 100, com as médias em frações exatas. */
    private static Optional<HealthAlert> drop(Type type, Mean recent, Mean baseline, int dropPercent) {
        if (!comparable(recent, baseline) || baseline.sum() == 0) {
            return Optional.empty();
        }
        boolean fires = recent.sum() * baseline.count() * 100 <= baseline.sum() * recent.count() * (100 - dropPercent);
        return fires ? Optional.of(alert(type, recent, baseline)) : Optional.empty();
    }

    /** Recente ≥ base × (100 + alta) / 100, com as médias em frações exatas. */
    private static Optional<HealthAlert> rise(Type type, Mean recent, Mean baseline, int risePercent) {
        if (!comparable(recent, baseline)) {
            return Optional.empty();
        }
        boolean fires = recent.sum() * baseline.count() * 100 >= baseline.sum() * recent.count() * (100 + risePercent);
        return fires ? Optional.of(alert(type, recent, baseline)) : Optional.empty();
    }

    /** Há ao menos um dia com a métrica na janela e a base tem dias suficientes. */
    private static boolean comparable(Mean recent, Mean baseline) {
        return recent.count() > 0 && baseline.count() >= MIN_BASELINE_DAYS;
    }

    private static HealthAlert alert(Type type, Mean recent, Mean baseline) {
        return new HealthAlert(type, recent.rounded(), baseline.rounded());
    }

    /** A métrica dos dias de {@code from} a {@code to}, inclusive, só dos dias em que veio. */
    private static Mean mean(List<HealthDay> days, LocalDate from, LocalDate to, Function<HealthDay, Integer> field) {
        List<Integer> values = days.stream()
                .filter(Objects::nonNull)
                .filter(day -> !day.date().isBefore(from) && !day.date().isAfter(to))
                .map(field)
                .filter(Objects::nonNull)
                .toList();
        return new Mean(values.stream().mapToLong(Integer::longValue).sum(), values.size());
    }
}

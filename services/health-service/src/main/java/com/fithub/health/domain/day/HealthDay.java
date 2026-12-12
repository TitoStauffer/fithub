package com.fithub.health.domain.day;

import java.time.LocalDate;
import java.util.List;

/**
 * Os totais de um dia de saúde, como o app os soma no aparelho a partir do Apple Saúde ou do Health Connect (DEV-0318,
 * ADR-019, item 3). O dia é o do fuso do aparelho. Cada total é opcional: só com o celular vêm passos e distância, e
 * sono e coração dependem de relógio (FR-66). Nunca há amostra, só o total do dia.
 *
 * @param distanceMeters distância do dia, em metros
 * @param activeCalories calorias ativas do dia, em kcal
 * @param activities as atividades do dia, uma por tipo; quando vem, substitui a lista inteira do dia
 */
public record HealthDay(
        LocalDate date,
        Integer steps,
        Integer distanceMeters,
        Integer activeCalories,
        Sleep sleep,
        HeartRate heartRate,
        List<Activity> activities) {

    /** As métricas, uma linha por (cliente, dia, métrica) no banco. */
    public enum Metric {
        STEPS,
        DISTANCE,
        ACTIVE_CALORIES,
        SLEEP,
        HEART_RATE,
        ACTIVITIES
    }

    /** O sono do dia, em minutos: o total e, quando o aparelho mede, cada estágio. */
    public record Sleep(
            Integer totalMinutes,
            Integer lightMinutes,
            Integer deepMinutes,
            Integer remMinutes,
            Integer awakeMinutes) {}

    /** A frequência cardíaca do dia, em batimentos por minuto; cada valor vem só se o aparelho mediu. */
    public record HeartRate(Integer average, Integer minimum, Integer maximum, Integer resting) {}

    /**
     * Um tipo de atividade no dia: a duração somada, em minutos, e quantas sessões.
     *
     * @param type o tipo, em minúsculas e sem espaço, como o app o normaliza (por exemplo, {@code running})
     */
    public record Activity(String type, Integer minutes, Integer sessions) {}
}

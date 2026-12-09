package com.fithub.health.domain.day;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * As faixas e os limites do lote de dias de saúde (DEV-0318, ADR-019, itens 3, 4 e 9). Nenhuma mensagem leva o valor
 * enviado: o dado de saúde não volta na resposta de erro nem vai para log.
 */
public final class HealthDayRules {

    /** Dias por chamada: a primeira conexão lê 30 dias (FR-67). */
    public static final int MAX_DAYS = 31;

    public static final int MAX_STEPS = 200_000;
    public static final int MINUTES_IN_DAY = 24 * 60;
    public static final int MIN_HEART_RATE = 20;
    public static final int MAX_HEART_RATE = 250;

    /** Por quantos meses os totais ficam guardados, contados do dia a que se referem (ADR-019, item 9). */
    public static final int RETENTION_MONTHS = 13;

    /** Tipo de atividade como o app o normaliza: minúsculas, dígitos e sublinhado, até 64 caracteres. */
    private static final Pattern ACTIVITY_TYPE = Pattern.compile("[a-z][a-z0-9_]{0,63}");

    private HealthDayRules() {}

    /** Um campo do lote fora das regras, com o caminho do campo (por exemplo, {@code days[2].steps}). */
    public static class InvalidHealthDayException extends RuntimeException {

        private final String field;

        public InvalidHealthDayException(String field, String message) {
            super(message);
            this.field = field;
        }

        public String field() {
            return field;
        }
    }

    /** O primeiro dia guardado: os anteriores saem no expurgo e não são aceitos no lote. */
    public static LocalDate retentionCutoff(LocalDate today) {
        return today.minusMonths(RETENTION_MONTHS);
    }

    /**
     * Confere o lote inteiro antes de gravar qualquer dia.
     *
     * @param today hoje no calendário de São Paulo; o dia do aparelho pode estar até um dia à frente, nos fusos a leste
     *     (Fernando de Noronha, exterior)
     */
    public static void validate(List<HealthDay> days, LocalDate today) {
        if (days == null || days.isEmpty()) {
            throw new InvalidHealthDayException("days", "Envie ao menos um dia.");
        }
        if (days.size() > MAX_DAYS) {
            throw new InvalidHealthDayException("days", "Envie no máximo " + MAX_DAYS + " dias por vez.");
        }
        Set<LocalDate> seen = new HashSet<>();
        for (int index = 0; index < days.size(); index++) {
            String at = "days[" + index + "]";
            HealthDay day = days.get(index);
            if (day == null) {
                throw new InvalidHealthDayException(at, "Informe o dia.");
            }
            date(day.date(), seen, today, at + ".date");
            range(day.steps(), 0, MAX_STEPS, at + ".steps", "Os passos vão de 0 a 200 mil.");
            nonNegative(day.distanceMeters(), at + ".distanceMeters");
            nonNegative(day.activeCalories(), at + ".activeCalories");
            sleep(day.sleep(), at + ".sleep");
            heartRate(day.heartRate(), at + ".heartRate");
            activities(day.activities(), at + ".activities");
        }
    }

    private static void date(LocalDate date, Set<LocalDate> seen, LocalDate today, String field) {
        if (date == null) {
            throw new InvalidHealthDayException(field, "Informe o dia.");
        }
        if (!seen.add(date)) {
            throw new InvalidHealthDayException(field, "O dia se repete no lote.");
        }
        if (date.isAfter(today.plusDays(1))) {
            throw new InvalidHealthDayException(field, "O dia ainda não chegou.");
        }
        if (date.isBefore(retentionCutoff(today))) {
            throw new InvalidHealthDayException(field, "O FitHub guarda só os últimos 13 meses.");
        }
    }

    private static void sleep(HealthDay.Sleep sleep, String at) {
        if (sleep == null) {
            return;
        }
        if (sleep.totalMinutes() == null) {
            throw new InvalidHealthDayException(at + ".totalMinutes", "Informe a duração do sono.");
        }
        minutes(sleep.totalMinutes(), at + ".totalMinutes");
        minutes(sleep.lightMinutes(), at + ".lightMinutes");
        minutes(sleep.deepMinutes(), at + ".deepMinutes");
        minutes(sleep.remMinutes(), at + ".remMinutes");
        minutes(sleep.awakeMinutes(), at + ".awakeMinutes");
    }

    private static void heartRate(HealthDay.HeartRate heartRate, String at) {
        if (heartRate == null) {
            return;
        }
        if (heartRate.average() == null
                && heartRate.minimum() == null
                && heartRate.maximum() == null
                && heartRate.resting() == null) {
            throw new InvalidHealthDayException(at, "Informe ao menos um valor da frequência cardíaca.");
        }
        beats(heartRate.average(), at + ".average");
        beats(heartRate.minimum(), at + ".minimum");
        beats(heartRate.maximum(), at + ".maximum");
        beats(heartRate.resting(), at + ".resting");
        // Média, mínima e máxima vêm do mesmo conjunto de medidas; a de repouso é medida à parte.
        ordered(heartRate.minimum(), heartRate.maximum(), at + ".minimum", "A mínima não pode passar da máxima.");
        ordered(heartRate.minimum(), heartRate.average(), at + ".average", "A média não pode ficar abaixo da mínima.");
        ordered(heartRate.average(), heartRate.maximum(), at + ".maximum", "A média não pode passar da máxima.");
    }

    private static void activities(List<HealthDay.Activity> activities, String at) {
        if (activities == null) {
            return;
        }
        Set<String> types = new HashSet<>();
        for (int index = 0; index < activities.size(); index++) {
            String item = at + "[" + index + "]";
            HealthDay.Activity activity = activities.get(index);
            if (activity == null) {
                throw new InvalidHealthDayException(item, "Informe a atividade.");
            }
            if (activity.type() == null
                    || !ACTIVITY_TYPE.matcher(activity.type()).matches()) {
                throw new InvalidHealthDayException(item + ".type", "Tipo de atividade inválido.");
            }
            if (!types.add(activity.type())) {
                throw new InvalidHealthDayException(item + ".type", "O tipo de atividade se repete no dia.");
            }
            if (activity.minutes() == null) {
                throw new InvalidHealthDayException(item + ".minutes", "Informe a duração da atividade.");
            }
            minutes(activity.minutes(), item + ".minutes");
            if (activity.sessions() == null || activity.sessions() < 1) {
                throw new InvalidHealthDayException(item + ".sessions", "Informe ao menos uma sessão.");
            }
        }
    }

    private static void nonNegative(Integer value, String field) {
        range(value, 0, Integer.MAX_VALUE, field, "O valor não pode ser negativo.");
    }

    private static void minutes(Integer value, String field) {
        range(value, 0, MINUTES_IN_DAY, field, "A duração vai de 0 a 24 horas.");
    }

    private static void beats(Integer value, String field) {
        range(value, MIN_HEART_RATE, MAX_HEART_RATE, field, "A frequência cardíaca vai de 20 a 250.");
    }

    private static void ordered(Integer lower, Integer upper, String field, String message) {
        if (lower != null && upper != null && lower > upper) {
            throw new InvalidHealthDayException(field, message);
        }
    }

    /** Valor ausente é aceito: a métrica não veio. */
    private static void range(Integer value, int min, int max, String field, String message) {
        if (value != null && (value < min || value > max)) {
            throw new InvalidHealthDayException(field, message);
        }
    }
}

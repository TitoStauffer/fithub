package com.fithub.nutrition.domain.access;

/**
 * O que o cliente pediu fica fora do plano grátis (DEV-0292, PRD 9.2): a evolução da dieta além dos últimos 90 dias e,
 * na proteína estimada e na adesão por dia (DEV-0325, FR-72), o mês e as 12 semanas. Os registros continuam visíveis e
 * na exportação (FR-62).
 */
public class FreePlanLimitException extends RuntimeException {

    private FreePlanLimitException(String message) {
        super(message);
    }

    public static FreePlanLimitException progressPeriod() {
        return new FreePlanLimitException(
                "No plano grátis, os gráficos mostram os últimos 90 dias. Todo o período faz parte do Plus.");
    }

    /** O cliente no grátis pediu o mês ou as 12 semanas da proteína e da adesão por dia (DEV-0325). */
    public static FreePlanLimitException dailyPeriod() {
        return new FreePlanLimitException("No plano grátis, a proteína estimada e a adesão à dieta mostram a última"
                + " semana. O mês e as 12 semanas fazem parte do Plus.");
    }

    /** A nutricionista pediu o mês ou as 12 semanas de um cliente no grátis (DEV-0325). */
    public static FreePlanLimitException clientDailyPeriod() {
        return new FreePlanLimitException("O cliente está no plano grátis: a proteína estimada e a adesão à dieta dele"
                + " mostram a última semana. O mês e as 12 semanas fazem parte do Plus.");
    }
}

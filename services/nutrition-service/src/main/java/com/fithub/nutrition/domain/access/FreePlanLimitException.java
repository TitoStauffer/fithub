package com.fithub.nutrition.domain.access;

/**
 * O que o cliente pediu fica fora do plano grátis (DEV-0292, PRD 9.2): a evolução da dieta além dos últimos 90 dias. Os
 * registros continuam visíveis e na exportação (FR-62).
 */
public class FreePlanLimitException extends RuntimeException {

    private FreePlanLimitException(String message) {
        super(message);
    }

    public static FreePlanLimitException progressPeriod() {
        return new FreePlanLimitException(
                "No plano grátis, os gráficos mostram os últimos 90 dias. Todo o período faz parte do Plus.");
    }
}

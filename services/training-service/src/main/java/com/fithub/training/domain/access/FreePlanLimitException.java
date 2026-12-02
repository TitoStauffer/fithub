package com.fithub.training.domain.access;

/**
 * O que o cliente pediu fica fora do plano grátis (DEV-0234, PRD 9.2): mais de uma ficha própria, gráficos além dos
 * últimos 90 dias e recorde lançado à mão. O que ele já tem continua visível e na exportação (FR-62).
 */
public class FreePlanLimitException extends RuntimeException {

    private FreePlanLimitException(String message) {
        super(message);
    }

    public static FreePlanLimitException ownPlan() {
        return new FreePlanLimitException(
                "No plano grátis, você tem 1 ficha própria: edite a que já existe. Mais fichas fazem parte do Plus.");
    }

    public static FreePlanLimitException progressPeriod() {
        return new FreePlanLimitException(
                "No plano grátis, os gráficos mostram os últimos 90 dias. Todo o período faz parte do Plus.");
    }

    public static FreePlanLimitException manualRecord() {
        return new FreePlanLimitException(
                "No plano grátis, os recordes vêm dos treinos registrados. Lançar recorde à mão faz parte do Plus.");
    }
}

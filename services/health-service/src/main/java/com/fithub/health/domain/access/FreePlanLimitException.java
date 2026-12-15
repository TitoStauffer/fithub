package com.fithub.health.domain.access;

/**
 * O que foi pedido fica fora do plano grátis (DEV-0319, PRD 9.2, ADR-019, item 8): o resumo de saúde do mês e das 12
 * semanas. A resposta segue o bloqueio do E17 nos outros serviços (403, título "Limite do plano grátis" e a explicação
 * no {@code detail}). Os dados continuam guardados e na exportação.
 */
public class FreePlanLimitException extends RuntimeException {

    private FreePlanLimitException(String message) {
        super(message);
    }

    /** O próprio cliente pediu o mês ou as 12 semanas. */
    public static FreePlanLimitException summaryPeriod() {
        return new FreePlanLimitException(
                "No plano grátis, o resumo de saúde mostra a última semana. O mês e as 12 semanas fazem parte do Plus.");
    }

    /**
     * O profissional pediu o mês ou as 12 semanas de um cliente do grátis; {@code followed} é o termo da profissão dele
     * ("aluno" ou "paciente", DEV-0360).
     */
    public static FreePlanLimitException clientSummaryPeriod(String followed) {
        return new FreePlanLimitException("O " + followed + " está no plano grátis: o resumo de saúde mostra a última"
                + " semana. O mês e as 12 semanas fazem parte do Plus.");
    }
}

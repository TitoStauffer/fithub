package com.fithub.account.domain.plus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Objects;

/**
 * Os preços do Plus do cliente (DEV-0302, PRD seção 9.2): mensal ou anual, da configuração, para mudar sem mudar
 * código. Um preço que não é positivo não é aceito, e o serviço não sobe com ele: o Plus não tem plano grátis.
 *
 * @param monthly preço da cobrança mensal
 * @param yearly preço da cobrança anual
 */
public record PlusPlan(BigDecimal monthly, BigDecimal yearly) {

    /** O dia do vencimento é o de São Paulo, como no pagamento do profissional. */
    public static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    /** O ciclo da cobrança recorrente no Asaas. */
    public enum Cycle {
        MONTHLY,
        YEARLY
    }

    public PlusPlan {
        Objects.requireNonNull(monthly, "monthly");
        Objects.requireNonNull(yearly, "yearly");
        if (monthly.signum() <= 0 || yearly.signum() <= 0) {
            throw new IllegalArgumentException("O preço do Plus precisa ser positivo.");
        }
    }

    public BigDecimal price(Cycle cycle) {
        return cycle == Cycle.YEARLY ? yearly : monthly;
    }

    /**
     * Até quando uma cobrança confirmada paga o Plus: o vencimento seguinte, com 1 dia de folga para a próxima cobrança
     * confirmar, como no profissional (DEV-0100).
     */
    public static Instant paidUntilAfter(LocalDate dueDate, Cycle cycle) {
        LocalDate next = cycle == Cycle.YEARLY ? dueDate.plusYears(1) : dueDate.plusMonths(1);
        return next.plusDays(1).atStartOfDay(ZONE).toInstant();
    }
}

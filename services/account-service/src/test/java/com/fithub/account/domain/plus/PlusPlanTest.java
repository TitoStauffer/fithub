package com.fithub.account.domain.plus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** Os preços do Plus (DEV-0302) e até quando uma cobrança paga, no mensal e no anual. */
class PlusPlanTest {

    private static final PlusPlan PLAN = new PlusPlan(new BigDecimal("14.90"), new BigDecimal("119.90"));

    @Test
    void eachCycleHasItsPrice() {
        assertThat(PLAN.price(PlusPlan.Cycle.MONTHLY)).isEqualByComparingTo("14.90");
        assertThat(PLAN.price(PlusPlan.Cycle.YEARLY)).isEqualByComparingTo("119.90");
    }

    // O Plus não tem plano grátis: um preço zero ou negativo não sobe.
    @Test
    void aPriceThatIsNotPositiveIsRefused() {
        assertThatThrownBy(() -> new PlusPlan(BigDecimal.ZERO, new BigDecimal("119.90")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new PlusPlan(new BigDecimal("14.90"), new BigDecimal("-1")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // O vencimento seguinte do ciclo, com 1 dia de folga, à meia-noite de São Paulo (UTC-3).
    @Test
    void aChargePaysUntilTheNextDueDateOfTheCyclePlusOneDay() {
        LocalDate due = LocalDate.of(2026, 12, 8);

        assertThat(PlusPlan.paidUntilAfter(due, PlusPlan.Cycle.MONTHLY))
                .isEqualTo(Instant.parse("2027-01-09T03:00:00Z"));
        assertThat(PlusPlan.paidUntilAfter(due, PlusPlan.Cycle.YEARLY))
                .isEqualTo(Instant.parse("2027-12-09T03:00:00Z"));
    }
}

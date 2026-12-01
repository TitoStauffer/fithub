package com.fithub.account.domain.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** O plano em vigor sai das datas (DEV-0099, DEV-0230). */
class SubscriptionTest {

    private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");
    private static final UUID PROFESSIONAL = UUID.randomUUID();

    @Test
    void aNewProfessionalStartsOnTheStartPlanWithoutAnEndDate() {
        Subscription subscription = Subscription.start(PROFESSIONAL, NOW);

        assertThat(subscription.plan()).isEqualTo(Subscription.Plan.START);
        assertThat(subscription.paidUntil()).isNull();
        assertThat(subscription.status(NOW)).isEqualTo(Subscription.Status.FREE);
        // Sem teste grátis: anos depois, continua no Início.
        assertThat(subscription.planAt(NOW.plus(Duration.ofDays(3650)))).isEqualTo(Subscription.Plan.START);
    }

    @Test
    void thePaidPlanHoldsUntilThePaidPeriodEndsAndThenTheStartPlanHolds() {
        Instant paid = NOW.plus(Duration.ofDays(30));
        Subscription subscription = new Subscription(PROFESSIONAL, Subscription.Plan.PROFESSIONAL, paid, NOW);

        assertThat(subscription.status(NOW)).isEqualTo(Subscription.Status.ACTIVE);
        assertThat(subscription.planAt(paid.minusSeconds(1))).isEqualTo(Subscription.Plan.PROFESSIONAL);
        // No instante exato do fim, o período pago já acabou.
        assertThat(subscription.status(paid)).isEqualTo(Subscription.Status.FREE);
        assertThat(subscription.planAt(paid)).isEqualTo(Subscription.Plan.START);
    }
}

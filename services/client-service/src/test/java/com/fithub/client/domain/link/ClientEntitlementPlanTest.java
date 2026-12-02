package com.fithub.client.domain.link;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** O plano do cliente num dia (DEV-0233): Plus até o último dia de acompanhamento, inclusive; grátis depois. */
class ClientEntitlementPlanTest {

    private static final UUID CLIENT = UUID.randomUUID();
    private static final LocalDate UNTIL = LocalDate.of(2027, 3, 1);

    @Test
    void thePlusHoldsUntilTheLastFollowUpDayInclusive() {
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, true, UNTIL);

        assertThat(entitlement.planOn(UNTIL)).isEqualTo(ClientEntitlement.Plan.PLUS);
        assertThat(entitlement.planOn(UNTIL.plusDays(1))).isEqualTo(ClientEntitlement.Plan.FREE);
    }

    @Test
    void withoutAnActiveLinkTheClientIsFree() {
        assertThat(new ClientEntitlement(CLIENT, false, null).planOn(UNTIL)).isEqualTo(ClientEntitlement.Plan.FREE);
    }

    @Test
    void anActiveLinkAlwaysHasItsLastFollowUpDay() {
        assertThatThrownBy(() -> new ClientEntitlement(CLIENT, true, null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}

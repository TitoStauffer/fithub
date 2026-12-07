package com.fithub.client.domain.link;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * O plano do cliente (DEV-0233, DEV-0236): Plus até o último dia de acompanhamento, inclusive; depois, 30 dias de Plus a
 * partir do fim da cobertura; grátis no resto.
 */
class ClientEntitlementPlanTest {

    private static final UUID CLIENT = UUID.randomUUID();
    private static final LocalDate UNTIL = LocalDate.of(2027, 3, 1);
    // Meia-noite de 01/03/2027 em São Paulo (UTC-3): o início do último dia de acompanhamento.
    private static final Instant UNTIL_START = Instant.parse("2027-03-01T03:00:00Z");
    // Meia-noite de 02/03/2027 em São Paulo: o fim do último dia de acompanhamento.
    private static final Instant UNTIL_END = Instant.parse("2027-03-02T03:00:00Z");

    @Test
    void thePlusHoldsUntilTheLastFollowUpDayInclusive() {
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, true, UNTIL);

        assertThat(entitlement.planAt(UNTIL_END.minusSeconds(1))).isEqualTo(ClientEntitlement.Plan.PLUS);
        assertThat(entitlement.plusReasonAt(UNTIL_START)).contains(ClientEntitlement.Reason.LINKED);
        assertThat(entitlement.planAt(UNTIL_END)).isEqualTo(ClientEntitlement.Plan.FREE);
    }

    @Test
    void withoutAnyLinkTheClientIsFree() {
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, false, null);

        assertThat(entitlement.planAt(UNTIL_START)).isEqualTo(ClientEntitlement.Plan.FREE);
        assertThat(entitlement.plusReasonAt(UNTIL_START)).isEmpty();
    }

    @Test
    void anActiveLinkAlwaysHasItsLastFollowUpDay() {
        assertThatThrownBy(() -> new ClientEntitlement(CLIENT, true, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // O Plus depois do vínculo vale até o instante do plusUntil, exclusive.
    @Test
    void thePlusAfterTheLinkHoldsUntilThePlusUntil() {
        Instant plusUntil = UNTIL_END.plus(ClientEntitlement.PLUS_AFTER_LINK);
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, false, null, plusUntil);

        assertThat(entitlement.plusReasonAt(plusUntil.minusSeconds(1))).contains(ClientEntitlement.Reason.AFTER_LINK);
        assertThat(entitlement.planAt(plusUntil)).isEqualTo(ClientEntitlement.Plan.FREE);
    }

    // Com vínculo e cortesia ao mesmo tempo, o motivo é o vínculo.
    @Test
    void theLinkComesBeforeThePlusAfterTheLink() {
        ClientEntitlement entitlement =
                new ClientEntitlement(CLIENT, true, UNTIL, UNTIL_END.plus(ClientEntitlement.PLUS_AFTER_LINK));

        assertThat(entitlement.plusReasonAt(UNTIL_START)).contains(ClientEntitlement.Reason.LINKED);
        assertThat(entitlement.plusReasonAt(UNTIL_END)).contains(ClientEntitlement.Reason.AFTER_LINK);
    }

    @Test
    void thePlusAfterTheLinkLastsThirtyDays() {
        assertThat(ClientEntitlement.plusAfter(UNTIL_END)).isEqualTo(Instant.parse("2027-04-01T03:00:00Z"));
    }

    // A cobertura acaba no fim do último dia de acompanhamento, ou no encerramento, se ele vier antes.
    @Test
    void theCoverageEndsAtTheEndOfTheFollowUpOrAtAnEarlierEnding() {
        Instant earlier = UNTIL_START.minusSeconds(3600);

        assertThat(ClientEntitlement.coverageEnd(UNTIL, null)).isEqualTo(UNTIL_END);
        assertThat(ClientEntitlement.coverageEnd(UNTIL, earlier)).isEqualTo(earlier);
        assertThat(ClientEntitlement.coverageEnd(UNTIL, UNTIL_END.plusSeconds(3600)))
                .isEqualTo(UNTIL_END);
    }
}

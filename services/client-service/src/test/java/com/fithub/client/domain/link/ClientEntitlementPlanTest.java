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

    // O Plus pago (DEV-0305) vale até o paidUntil, exclusive, com o motivo PAID.
    @Test
    void thePaidPlusHoldsUntilThePaidUntil() {
        Instant paid = UNTIL_END;
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, false, null, null, paid);

        assertThat(entitlement.plusUntil()).isEqualTo(paid);
        assertThat(entitlement.plusReasonAt(paid.minusSeconds(1))).contains(ClientEntitlement.Reason.PAID);
        assertThat(entitlement.planAt(paid)).isEqualTo(ClientEntitlement.Plan.FREE);
    }

    // Os 30 dias e o pago ao mesmo tempo: vale o fim mais tardio, com o motivo dele; no empate, o pago.
    @Test
    void theLatestEndBetweenThePaidPlusAndThePlusAfterTheLinkWins() {
        Instant afterLink = UNTIL_END.plus(ClientEntitlement.PLUS_AFTER_LINK);
        Instant now = UNTIL_END.plusSeconds(3600);

        ClientEntitlement paidLater = new ClientEntitlement(CLIENT, false, null, afterLink, afterLink.plusSeconds(60));
        assertThat(paidLater.plusUntil()).isEqualTo(afterLink.plusSeconds(60));
        assertThat(paidLater.plusReasonAt(now)).contains(ClientEntitlement.Reason.PAID);

        ClientEntitlement afterLinkLater =
                new ClientEntitlement(CLIENT, false, null, afterLink, afterLink.minusSeconds(60));
        assertThat(afterLinkLater.plusUntil()).isEqualTo(afterLink);
        assertThat(afterLinkLater.plusReasonAt(now)).contains(ClientEntitlement.Reason.AFTER_LINK);
        // Quando o pago acaba, sobram os 30 dias.
        assertThat(afterLinkLater.plusReasonAt(afterLink.minusSeconds(30)))
                .contains(ClientEntitlement.Reason.AFTER_LINK);

        ClientEntitlement tie = new ClientEntitlement(CLIENT, false, null, afterLink, afterLink);
        assertThat(tie.plusReasonAt(now)).contains(ClientEntitlement.Reason.PAID);

        // Os 30 dias já vencidos e o pago valendo.
        ClientEntitlement afterLinkOver = new ClientEntitlement(CLIENT, false, null, now.minusSeconds(1), afterLink);
        assertThat(afterLinkOver.plusReasonAt(now)).contains(ClientEntitlement.Reason.PAID);

        // O pago já vencido (um estorno) e os 30 dias valendo.
        ClientEntitlement paidOver = new ClientEntitlement(CLIENT, false, null, afterLink, now.minusSeconds(1));
        assertThat(paidOver.plusReasonAt(now)).contains(ClientEntitlement.Reason.AFTER_LINK);
    }

    // O vínculo ativo vem antes do pago.
    @Test
    void theLinkComesBeforeThePaidPlus() {
        ClientEntitlement entitlement = new ClientEntitlement(CLIENT, true, UNTIL, null, UNTIL_END.plusSeconds(86_400));

        assertThat(entitlement.plusReasonAt(UNTIL_START)).contains(ClientEntitlement.Reason.LINKED);
        assertThat(entitlement.plusReasonAt(UNTIL_END)).contains(ClientEntitlement.Reason.PAID);
    }

    // O Plus de cortesia (DEV-0333) vale até o courtesyUntil, exclusive, e o fim mais tardio decide o motivo. No
    // empate,
    // o pago vem antes da cortesia, e a cortesia antes dos 30 dias depois do vínculo.
    @Test
    void theCourtesyCountsWithTheLatestEndAmongThePlusReasons() {
        Instant now = UNTIL_END.plusSeconds(3600);
        Instant later = now.plusSeconds(86_400);
        Instant earlier = now.plusSeconds(3600);

        ClientEntitlement alone = new ClientEntitlement(CLIENT, false, null, null, null, later);
        assertThat(alone.plusUntil()).isEqualTo(later);
        assertThat(alone.plusReasonAt(later.minusSeconds(1))).contains(ClientEntitlement.Reason.COURTESY);
        assertThat(alone.planAt(later)).isEqualTo(ClientEntitlement.Plan.FREE);

        ClientEntitlement courtesyLater = new ClientEntitlement(CLIENT, false, null, earlier, earlier, later);
        assertThat(courtesyLater.plusUntil()).isEqualTo(later);
        assertThat(courtesyLater.plusReasonAt(now)).contains(ClientEntitlement.Reason.COURTESY);

        ClientEntitlement paidLater = new ClientEntitlement(CLIENT, false, null, null, later, earlier);
        assertThat(paidLater.plusUntil()).isEqualTo(later);
        assertThat(paidLater.plusReasonAt(now)).contains(ClientEntitlement.Reason.PAID);

        ClientEntitlement afterLinkLater = new ClientEntitlement(CLIENT, false, null, later, null, earlier);
        assertThat(afterLinkLater.plusUntil()).isEqualTo(later);
        assertThat(afterLinkLater.plusReasonAt(now)).contains(ClientEntitlement.Reason.AFTER_LINK);

        assertThat(new ClientEntitlement(CLIENT, false, null, null, later, later).plusReasonAt(now))
                .contains(ClientEntitlement.Reason.PAID);
        assertThat(new ClientEntitlement(CLIENT, false, null, later, null, later).plusReasonAt(now))
                .contains(ClientEntitlement.Reason.COURTESY);

        // A cortesia encerrada (o fim já passou) não conta, e o pago que ainda vale fica com o motivo.
        ClientEntitlement ended = new ClientEntitlement(CLIENT, false, null, null, earlier, now.minusSeconds(1));
        assertThat(ended.plusUntil()).isEqualTo(earlier);
        assertThat(ended.plusReasonAt(now)).contains(ClientEntitlement.Reason.PAID);

        // O vínculo ativo vem antes da cortesia.
        assertThat(new ClientEntitlement(CLIENT, true, UNTIL, null, null, later).plusReasonAt(UNTIL_START))
                .contains(ClientEntitlement.Reason.LINKED);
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

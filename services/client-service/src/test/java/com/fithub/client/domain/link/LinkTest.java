package com.fithub.client.domain.link;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class LinkTest {

    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");
    private static final UUID CLIENT = UUID.randomUUID();
    private static final UUID PROFESSIONAL = UUID.randomUUID();

    private static Link active() {
        return Link.start(
                UUID.randomUUID(), CLIENT, PROFESSIONAL, ProfessionalType.PERSONAL_TRAINER, null, NOW, 3, true);
    }

    /** O dia do aceite dos testes (23/11/2026 em São Paulo) e a data de um vínculo de 3 meses. */
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    private static final LocalDate UNTIL = LocalDate.of(2027, 2, 23);

    @Test
    void theLinkStartsWithTheAcceptanceDatePlusTheDurationOnTheSaoPauloCalendar() {
        assertThat(active().followUpUntil()).isEqualTo(UNTIL);
        // 02h de 24/11 em UTC ainda é 23/11 em São Paulo: a data conta a partir do dia local.
        Link lateNight = Link.start(
                UUID.randomUUID(),
                CLIENT,
                PROFESSIONAL,
                ProfessionalType.PERSONAL_TRAINER,
                null,
                Instant.parse("2026-11-24T02:00:00Z"),
                1,
                true);
        assertThat(lateNight.followUpUntil()).isEqualTo(LocalDate.of(2026, 12, 23));
    }

    @Test
    void untilTheDateTheLinkIsActiveAndTheNextDayItIsExpired() {
        Link link = active();

        assertThat(link.stateOn(TODAY)).isEqualTo(Link.State.ACTIVE);
        assertThat(link.stateOn(UNTIL)).isEqualTo(Link.State.ACTIVE);
        assertThat(link.stateOn(UNTIL.plusDays(1))).isEqualTo(Link.State.EXPIRED);
        // Encerrado continua encerrado, com a data vencida ou não.
        assertThat(link.end(Link.Party.CLIENT, NOW).stateOn(TODAY)).isEqualTo(Link.State.ENDED);
        assertThat(link.end(Link.Party.CLIENT, NOW).stateOn(UNTIL.plusDays(1))).isEqualTo(Link.State.ENDED);
    }

    @Test
    void anExpiredLinkIsRenewableFor30DaysAndAnEndedOneNever() {
        Link link = active();

        assertThat(link.renewableOn(TODAY)).isTrue();
        assertThat(link.renewableOn(UNTIL.plusDays(30))).isTrue();
        assertThat(link.renewableOn(UNTIL.plusDays(31))).isFalse();
        assertThat(link.end(Link.Party.PROFESSIONAL, NOW).renewableOn(TODAY)).isFalse();
    }

    @Test
    void aLinkEndedByTheSystemIsEndedAndCannotBeRenewed() {
        Link link = active();

        Link ended = link.end(Link.Party.SYSTEM, NOW);

        assertThat(ended.endedBy()).isEqualTo(Link.Party.SYSTEM);
        assertThat(ended.stateOn(UNTIL.plusDays(31))).isEqualTo(Link.State.ENDED);
        assertThat(ended.renewableOn(TODAY)).isFalse();
    }

    @Test
    void renewingChangesOnlyTheDateAndAcceptsFromTodayUpTo12Months() {
        Link link = active();
        LocalDate day = UNTIL.plusDays(10);

        Link renewed = link.renew(day.plusMonths(2), day);

        assertThat(renewed.followUpUntil()).isEqualTo(day.plusMonths(2));
        assertThat(renewed.stateOn(day)).isEqualTo(Link.State.ACTIVE);
        assertThat(renewed)
                .usingRecursiveComparison()
                .ignoringFields("followUpUntil")
                .isEqualTo(link);
        assertThat(link.renew(day, day).followUpUntil()).isEqualTo(day);
        assertThat(link.renew(day.plusMonths(12), day).followUpUntil()).isEqualTo(day.plusMonths(12));
        assertThatThrownBy(() -> link.renew(day.minusDays(1), day)).isInstanceOf(Link.InvalidFollowUpException.class);
        assertThatThrownBy(() -> link.renew(day.plusMonths(12).plusDays(1), day))
                .isInstanceOf(Link.InvalidFollowUpException.class);
    }

    @Test
    void afterTheGracePeriodOrEndedTheRenewalIsRejected() {
        Link link = active();
        LocalDate late = UNTIL.plusDays(31);

        assertThatThrownBy(() -> link.renew(late.plusMonths(1), late)).isInstanceOf(Link.RenewalClosedException.class);
        assertThatThrownBy(() -> link.end(Link.Party.CLIENT, NOW).renew(TODAY.plusMonths(1), TODAY))
                .isInstanceOf(Link.RenewalClosedException.class);
    }

    @Test
    void aPartyToTheLinkIsTheClientOrTheProfessional() {
        Link link = active();

        assertThat(link.partyOf(CLIENT)).contains(Link.Party.CLIENT);
        assertThat(link.partyOf(PROFESSIONAL)).contains(Link.Party.PROFESSIONAL);
        assertThat(link.partyOf(UUID.randomUUID())).isEmpty();
    }

    @Test
    void endingRecordsDateAndAuthorAndEndingAgainChangesNothing() {
        Link ended = active().end(Link.Party.CLIENT, NOW.plusSeconds(60));

        assertThat(ended.status()).isEqualTo(Link.Status.ENDED);
        assertThat(ended.endedAt()).isEqualTo(NOW.plusSeconds(60));
        assertThat(ended.endedBy()).isEqualTo(Link.Party.CLIENT);
        assertThat(ended.end(Link.Party.PROFESSIONAL, NOW.plusSeconds(120))).isSameAs(ended);
    }

    @Test
    void anEndedLinkWithoutDateOrAuthorIsInvalid() {
        assertThatThrownBy(() -> new Link(
                        UUID.randomUUID(),
                        CLIENT,
                        PROFESSIONAL,
                        ProfessionalType.PERSONAL_TRAINER,
                        Link.Status.ENDED,
                        null,
                        NOW,
                        null,
                        null,
                        UNTIL,
                        false))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void noOneLinksToThemselves() {
        assertThatThrownBy(() -> Link.start(
                        UUID.randomUUID(), CLIENT, CLIENT, ProfessionalType.NUTRITIONIST, null, NOW, 3, false))
                .isInstanceOf(LinkRuleException.class);
    }

    @Test
    void onlyTheLinkWithAPersonalSharesTheTrainingHistory() {
        assertThatThrownBy(() -> Link.start(
                        UUID.randomUUID(), CLIENT, PROFESSIONAL, ProfessionalType.NUTRITIONIST, null, NOW, 3, true))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Link.start(
                                UUID.randomUUID(),
                                CLIENT,
                                PROFESSIONAL,
                                ProfessionalType.PERSONAL_TRAINER,
                                null,
                                NOW,
                                3,
                                true)
                        .end(Link.Party.CLIENT, NOW)
                        .sharesTrainingHistory())
                .isTrue();
        assertThat(active().renew(UNTIL.plusDays(1), UNTIL).sharesTrainingHistory())
                .isTrue();
    }
}

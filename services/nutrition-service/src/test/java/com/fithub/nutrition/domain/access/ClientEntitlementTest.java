package com.fithub.nutrition.domain.access;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** O plano do cliente pelas datas do direito (DEV-0292, contrato do {@code DireitoDoClienteAlterado}). */
class ClientEntitlementTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-02");
    private static final Instant NOW = Instant.parse("2026-12-02T12:00:00Z");

    @Test
    void withoutAnyDateTheClientIsFree() {
        assertThat(ClientEntitlement.FREE.plusAt(TODAY, NOW)).isFalse();
    }

    @Test
    void theFollowUpIsPlusUntilItsLastDayInclusive() {
        assertThat(new ClientEntitlement(TODAY, null).plusAt(TODAY, NOW)).isTrue();
        assertThat(new ClientEntitlement(TODAY.minusDays(1), null).plusAt(TODAY, NOW))
                .isFalse();
    }

    @Test
    void thePlusOutsideTheLinkEndsAtItsInstant() {
        assertThat(new ClientEntitlement(null, NOW.plusSeconds(1)).plusAt(TODAY, NOW))
                .isTrue();
        assertThat(new ClientEntitlement(null, NOW).plusAt(TODAY, NOW)).isFalse();
    }

    @Test
    void eitherDateIsEnoughForThePlus() {
        assertThat(new ClientEntitlement(TODAY.minusDays(1), NOW.plusSeconds(60)).plusAt(TODAY, NOW))
                .isTrue();
        assertThat(new ClientEntitlement(TODAY, NOW.minusSeconds(60)).plusAt(TODAY, NOW))
                .isTrue();
    }
}

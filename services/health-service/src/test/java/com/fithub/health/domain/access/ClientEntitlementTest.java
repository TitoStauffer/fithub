package com.fithub.health.domain.access;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/**
 * O plano do cliente calculado na leitura (DEV-0319, ADR-019, item 8; PRD 9.2): Plus até o último dia do vínculo,
 * inclusive, ou antes do fim do Plus; no resto, grátis.
 */
class ClientEntitlementTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-13");
    private static final Instant NOW = Instant.parse("2026-12-13T15:00:00Z");

    @Test
    void theLinkGivesPlusUntilItsLastDayInclusive() {
        assertThat(new ClientEntitlement(TODAY, null).plusAt(TODAY, NOW)).isTrue();
        assertThat(new ClientEntitlement(TODAY.minusDays(1), null).plusAt(TODAY, NOW))
                .isFalse();
    }

    @Test
    void thePaidPlusLastsUntilItsInstantExclusive() {
        assertThat(new ClientEntitlement(null, NOW.plusSeconds(1)).plusAt(TODAY, NOW))
                .isTrue();
        assertThat(new ClientEntitlement(null, NOW).plusAt(TODAY, NOW)).isFalse();
    }

    @Test
    void aClientWithoutEntitlementIsFree() {
        assertThat(ClientEntitlement.FREE.plusAt(TODAY, NOW)).isFalse();
    }
}

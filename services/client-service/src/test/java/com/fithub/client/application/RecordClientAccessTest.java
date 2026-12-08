package com.fithub.client.application;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.fithub.client.domain.account.AccessRecords;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** O dia do acesso é o do calendário de São Paulo (DEV-0297), não o de UTC. */
class RecordClientAccessTest {

    @Test
    void theDayIsTheOneInSaoPaulo() {
        AccessRecords accesses = mock(AccessRecords.class);
        UUID client = UUID.randomUUID();
        // 02h de 24/11 em UTC: em São Paulo ainda é 23/11.
        Clock clock = Clock.fixed(Instant.parse("2026-11-24T02:00:00Z"), ZoneOffset.UTC);

        new RecordClientAccess(accesses, clock).accessed(client.toString());

        verify(accesses).record(client, LocalDate.of(2026, 11, 23));
    }
}

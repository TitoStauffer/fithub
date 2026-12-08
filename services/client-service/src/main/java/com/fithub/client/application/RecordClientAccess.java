package com.fithub.client.application;

import com.fithub.client.domain.account.AccessRecords;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.stereotype.Service;

/** Registra o dia do acesso do cliente (DEV-0297), no calendário de São Paulo. */
@Service
public class RecordClientAccess {

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private final AccessRecords accesses;
    private final Clock clock;

    public RecordClientAccess(AccessRecords accesses, Clock clock) {
        this.accesses = accesses;
        this.clock = clock;
    }

    /** {@code clientAccount} vem sempre do token. */
    public void accessed(String clientAccount) {
        accesses.record(UUID.fromString(clientAccount), LocalDate.ofInstant(clock.instant(), ZONE));
    }
}

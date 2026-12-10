package com.fithub.health.application;

import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDayRules;
import com.fithub.health.domain.day.HealthDays;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O app envia os totais diários do próprio cliente (DEV-0318, ADR-019, item 4). A conta vem sempre do token, e o
 * cliente grava os próprios dados sem aceite (o aceite só libera a leitura do profissional). O lote inteiro é conferido
 * antes de gravar: um dia fora das regras recusa o lote, sem gravar nenhum. Também guarda os totais de quem não tem
 * vínculo nem Plus: o plano só limita a leitura (ADR-019, item 8).
 */
@Service
public class SyncHealthDays {

    /** O calendário de referência do serviço, o mesmo da data do acompanhamento. */
    public static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");

    private final HealthDays days;
    private final Clock clock;

    public SyncHealthDays(HealthDays days, Clock clock) {
        this.days = days;
        this.clock = clock;
    }

    /** O {@code sub} do token não é o id de uma conta. */
    public static class AccountNotFoundException extends RuntimeException {
        public AccountNotFoundException() {
            super("Conta não encontrada.");
        }
    }

    @Transactional
    public void sync(String clientAccount, List<HealthDay> batch) {
        HealthDayRules.validate(batch, today(clock));
        UUID clientId = ManageHealthConsents.accountId(clientAccount);
        if (clientId == null) {
            throw new AccountNotFoundException();
        }
        days.save(clientId, batch, clock.instant());
    }

    static LocalDate today(Clock clock) {
        return LocalDate.now(clock.withZone(SAO_PAULO));
    }
}

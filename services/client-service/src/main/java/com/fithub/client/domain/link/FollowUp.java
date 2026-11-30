package com.fithub.client.domain.link;

import com.fithub.client.domain.invitation.Invitation;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Regras da data do acompanhamento (DEV-0224, FR-63, FR-64). O vínculo vale até uma data, o último dia de acesso do
 * profissional. Depois dela o vínculo fica vencido, e o profissional pode renovar por mais {@link #GRACE_DAYS} dias.
 *
 * <p>Decisão do Tito em 30/11/2026: a duração vai no convite, de 1 a 12 meses, e o vínculo pelo código pessoal do
 * profissional nasce com 3 meses.
 */
public final class FollowUp {

    /** O calendário das datas do acompanhamento: o dia vira à meia-noite de São Paulo. */
    public static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    /** O máximo que uma renovação alcança, o mesmo do convite. */
    public static final int MAX_MONTHS = Invitation.MAX_FOLLOW_UP_MONTHS;

    /** A duração do vínculo feito pelo código pessoal do profissional, sem convite. */
    public static final int DEFAULT_MONTHS = Invitation.DEFAULT_FOLLOW_UP_MONTHS;

    /** Por quantos dias depois da data o profissional ainda renova o vínculo vencido. */
    public static final int GRACE_DAYS = 30;

    private FollowUp() {}

    /** O dia de hoje no calendário do acompanhamento. */
    public static LocalDate today(Instant now) {
        return now.atZone(ZONE).toLocalDate();
    }

    /** A data de um vínculo que começa hoje e dura estes meses. */
    public static LocalDate until(LocalDate today, int months) {
        return today.plusMonths(months);
    }

    /** O último dia em que o profissional ainda renova um vínculo que venceu nesta data. */
    public static LocalDate lastRenewalDay(LocalDate followUpUntil) {
        return followUpUntil.plusDays(GRACE_DAYS);
    }

    /** A data mais distante que uma renovação feita hoje aceita. */
    public static LocalDate maxUntil(LocalDate today) {
        return today.plusMonths(MAX_MONTHS);
    }
}

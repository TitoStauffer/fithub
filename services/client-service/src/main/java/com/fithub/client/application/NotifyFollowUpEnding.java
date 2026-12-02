package com.fithub.client.application;

import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.FollowUpNoticeMailer;
import com.fithub.client.domain.link.FollowUpNotices;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.stereotype.Service;

/**
 * Aviso por e-mail 7 dias antes da data do acompanhamento (DEV-0244, FR-63), ao cliente e ao profissional. Cada aviso é
 * reservado antes do envio, o que dá um envio por vínculo, data e destinatário mesmo com duas instâncias. Uma renovação
 * traz uma data nova e, com ela, um aviso novo. Envio que falha libera a reserva para a próxima rodada e não para os
 * outros avisos.
 */
@Service
public class NotifyFollowUpEnding {

    /** Quantos dias antes da data do acompanhamento o aviso sai. */
    public static final int NOTICE_DAYS = 7;

    /** Quantos avisos uma rodada envia; o resto fica para a próxima. */
    static final int BATCH = 100;

    private final FollowUpNotices notices;
    private final FollowUpNoticeMailer mailer;
    private final Clock clock;

    public NotifyFollowUpEnding(FollowUpNotices notices, FollowUpNoticeMailer mailer, Clock clock) {
        this.notices = notices;
        this.mailer = mailer;
        this.clock = clock;
    }

    /** Envia os avisos devidos; devolve quantos esta rodada enviou. */
    public int run() {
        Instant now = clock.instant();
        LocalDate today = FollowUp.today(now);
        int sent = 0;
        for (FollowUpNotices.Due notice : notices.due(today, today.plusDays(NOTICE_DAYS), BATCH)) {
            if (!notices.claim(notice.linkId(), notice.followUpUntil(), notice.recipient(), now)) {
                continue;
            }
            if (mailer.send(notice)) {
                sent++;
            } else {
                notices.release(notice.linkId(), notice.followUpUntil(), notice.recipient());
            }
        }
        return sent;
    }
}

package com.fithub.client.application;

import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.FollowUpNoticeMailer;
import com.fithub.client.domain.link.FollowUpNotices;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.stereotype.Service;

/**
 * Aviso por e-mail 7 dias antes da data do acompanhamento (DEV-0244, FR-63), ao cliente e ao profissional. Cada aviso é
 * reservado antes do envio, o que dá um envio por vínculo, data e destinatário mesmo com duas instâncias. Uma renovação
 * traz uma data nova e, com ela, um aviso novo. O envio que falha (inclusive por uma exceção inesperada) fica marcado e
 * volta depois de {@link #RETRY_AFTER}, atrás dos avisos nunca tentados, sem parar os outros. A queda do processo entre a
 * reserva e o envio perde aquele aviso, o que é aceitável para um lembrete (Code Review do PR #496).
 */
@Service
public class NotifyFollowUpEnding {

    /** Quantos dias antes da data do acompanhamento o aviso sai. */
    public static final int NOTICE_DAYS = 7;

    /** Quanto tempo o aviso que falhou espera para ser tentado de novo. */
    public static final Duration RETRY_AFTER = Duration.ofHours(1);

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
        Instant retryBefore = now.minus(RETRY_AFTER);
        int sent = 0;
        for (FollowUpNotices.Due notice : notices.due(today, today.plusDays(NOTICE_DAYS), retryBefore, BATCH)) {
            if (!notices.claim(notice.linkId(), notice.followUpUntil(), notice.recipient(), now, retryBefore)) {
                continue;
            }
            if (sentOk(notice)) {
                sent++;
            } else {
                notices.fail(notice.linkId(), notice.followUpUntil(), notice.recipient(), now);
            }
        }
        return sent;
    }

    /** Qualquer exceção no envio conta como falha: o aviso fica marcado, e a rodada segue para os outros. */
    private boolean sentOk(FollowUpNotices.Due notice) {
        try {
            return mailer.send(notice);
        } catch (RuntimeException unexpected) {
            return false;
        }
    }
}

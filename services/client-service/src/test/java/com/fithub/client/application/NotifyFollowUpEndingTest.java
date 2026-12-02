package com.fithub.client.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.link.FollowUpNoticeMailer;
import com.fithub.client.domain.link.FollowUpNotices;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * A rodada do aviso (DEV-0244): envia só o que reservou, marca o envio que falhou (inclusive por exceção) e segue para
 * os outros avisos. A janela vai de hoje a 7 dias depois, em America/Sao_Paulo, e a falha espera uma hora.
 */
class NotifyFollowUpEndingTest {

    // 02/12/2026 às 01h UTC ainda é 01/12 em São Paulo.
    private static final Instant NOW = Instant.parse("2026-12-02T01:00:00Z");
    private static final LocalDate TODAY = LocalDate.parse("2026-12-01");

    private final FollowUpNotices notices = mock(FollowUpNotices.class);
    private final FollowUpNoticeMailer mailer = mock(FollowUpNoticeMailer.class);
    private final NotifyFollowUpEnding notify =
            new NotifyFollowUpEnding(notices, mailer, Clock.fixed(NOW, ZoneOffset.UTC));

    private static FollowUpNotices.Due notice(FollowUpNotices.Recipient recipient) {
        return new FollowUpNotices.Due(
                UUID.randomUUID(),
                TODAY.plusDays(3),
                recipient,
                "alguem@exemplo.com",
                "Paula",
                ProfessionalType.PERSONAL_TRAINER,
                "Ana");
    }

    @Test
    void theWindowGoesFromTodayToSevenDaysAheadInSaoPaulo() {
        when(notices.due(any(), any(), any(), anyInt())).thenReturn(List.of());

        notify.run();

        verify(notices).due(eq(TODAY), eq(TODAY.plusDays(7)), eq(NOW.minusSeconds(3600)), anyInt());
    }

    @Test
    void onlyAClaimedNoticeIsSent() {
        FollowUpNotices.Due claimed = notice(FollowUpNotices.Recipient.CLIENT);
        FollowUpNotices.Due taken = notice(FollowUpNotices.Recipient.PROFESSIONAL);
        when(notices.due(any(), any(), any(), anyInt())).thenReturn(List.of(claimed, taken));
        when(notices.claim(eq(claimed.linkId()), any(), any(), eq(NOW), any())).thenReturn(true);
        when(notices.claim(eq(taken.linkId()), any(), any(), eq(NOW), any())).thenReturn(false);
        when(mailer.send(claimed)).thenReturn(true);

        assertThat(notify.run()).isEqualTo(1);

        verify(mailer).send(claimed);
        verify(mailer, never()).send(taken);
    }

    @Test
    void aFailedSendIsMarkedAndTheRoundGoesOn() {
        FollowUpNotices.Due failing = notice(FollowUpNotices.Recipient.CLIENT);
        FollowUpNotices.Due next = notice(FollowUpNotices.Recipient.PROFESSIONAL);
        when(notices.due(any(), any(), any(), anyInt())).thenReturn(List.of(failing, next));
        when(notices.claim(any(), any(), any(), any(), any())).thenReturn(true);
        when(mailer.send(failing)).thenReturn(false);
        when(mailer.send(next)).thenReturn(true);

        assertThat(notify.run()).isEqualTo(1);

        verify(notices).fail(failing.linkId(), failing.followUpUntil(), failing.recipient(), NOW);
        verify(notices, never()).fail(eq(next.linkId()), any(), any(), any());
    }

    /** Uma exceção que não é do SMTP também conta como falha e não deixa o aviso reservado sem envio. */
    @Test
    void anUnexpectedExceptionInTheSendIsAFailureToo() {
        FollowUpNotices.Due failing = notice(FollowUpNotices.Recipient.CLIENT);
        FollowUpNotices.Due next = notice(FollowUpNotices.Recipient.PROFESSIONAL);
        when(notices.due(any(), any(), any(), anyInt())).thenReturn(List.of(failing, next));
        when(notices.claim(any(), any(), any(), any(), any())).thenReturn(true);
        when(mailer.send(failing)).thenThrow(new IllegalStateException("sem conexão"));
        when(mailer.send(next)).thenReturn(true);

        assertThat(notify.run()).isEqualTo(1);

        verify(notices).fail(failing.linkId(), failing.followUpUntil(), failing.recipient(), NOW);
    }
}

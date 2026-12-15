package com.fithub.client.application;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.startsWith;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.invitation.Invitation;
import com.fithub.client.domain.invitation.InvitationMailer;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.professional.Professional;
import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O reenvio do convite pelo admin (DEV-0364) trava o convite antes de tirar o instante (aprendizado
 * instante-do-evento-depois-da-trava): um aceite ou outro reenvio em curso termina antes, e a validade nova e a
 * auditoria contam a partir de depois da espera. O e-mail sai depois da gravação, como na criação.
 */
class ManageInvitationsResendTest {

    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");

    private final InvitationRepository invitations = mock(InvitationRepository.class);
    private final ProfessionalDirectory professionals = mock(ProfessionalDirectory.class);
    private final InvitationMailer mailer = mock(InvitationMailer.class);
    private final AdminAudit audit = mock(AdminAudit.class);
    private final Clock clock = mock(Clock.class);
    private final UUID professionalId = UUID.randomUUID();
    private final UUID invitationId = UUID.randomUUID();
    private final ManageInvitations manage = new ManageInvitations(
            invitations,
            professionals,
            mailer,
            audit,
            TransactionOperations.withoutTransaction(),
            clock,
            "fithub://convite/");

    @Test
    void theResendTakesTheInstantAfterLockingTheInvitationAndSendsTheEmailAfterSaving() {
        Invitation pending = new Invitation(
                invitationId,
                professionalId,
                "convidada@exemplo.com",
                "a".repeat(64),
                "b".repeat(64),
                Invitation.Status.PENDING,
                NOW.plus(Duration.ofDays(1)),
                NOW.minus(Duration.ofDays(6)),
                null,
                3);
        when(invitations.lockById(invitationId)).thenReturn(Optional.of(pending));
        when(clock.instant()).thenReturn(NOW);
        when(professionals.findById(professionalId))
                .thenReturn(Optional.of(
                        new Professional(professionalId, ProfessionalType.PERSONAL_TRAINER, "Paula", "ABCDEFGH")));
        when(mailer.send(anyString(), any(), anyString(), anyString(), any())).thenReturn(true);

        manage.resendByAdmin("admin", professionalId, invitationId, "Motivo");

        InOrder order = inOrder(invitations, clock, audit, mailer);
        order.verify(invitations).lockById(invitationId);
        order.verify(clock).instant();
        order.verify(invitations).renew(any());
        order.verify(audit)
                .record(
                        eq("admin"),
                        eq(AdminAudit.Action.INVITATION_RESENT),
                        eq(professionalId),
                        anyString(),
                        anyString(),
                        eq(NOW));
        order.verify(mailer)
                .send(
                        eq("convidada@exemplo.com"),
                        any(),
                        startsWith("fithub://convite/"),
                        anyString(),
                        eq(NOW.plus(Invitation.VALIDITY)));
    }
}

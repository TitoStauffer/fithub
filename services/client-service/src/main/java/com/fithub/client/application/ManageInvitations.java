package com.fithub.client.application;

import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.invitation.InvalidInvitationException;
import com.fithub.client.domain.invitation.Invitation;
import com.fithub.client.domain.invitation.InvitationMailer;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.invitation.InviteSecrets;
import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.professional.Professional;
import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.commons.ids.UuidV7;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Convites do profissional ao cliente (DEV-0035, FR-10): criar (por e-mail ou para compartilhar), listar,
 * cancelar e consultar pelo link ou pelo código, para a tela de aceite. O admin reenvia o convite pendente por e-mail
 * (DEV-0364), com o motivo.
 */
@Service
public class ManageInvitations {

    private static final int MAX_ATTEMPTS = 3;

    /** O maior motivo aceito no reenvio pelo admin, como no Plus de cortesia (DEV-0333). */
    public static final int MAX_RESEND_REASON_LENGTH = 200;

    private final InvitationRepository invitations;
    private final ProfessionalDirectory professionals;
    private final InvitationMailer mailer;
    private final AdminAudit audit;
    private final TransactionOperations transaction;
    private final Clock clock;
    private final String linkBase;

    public ManageInvitations(
            InvitationRepository invitations,
            ProfessionalDirectory professionals,
            InvitationMailer mailer,
            AdminAudit audit,
            TransactionOperations transaction,
            Clock clock,
            @Value("${fithub.invitations.link-base:fithub://convite/}") String linkBase) {
        this.invitations = invitations;
        this.professionals = professionals;
        this.mailer = mailer;
        this.audit = audit;
        this.transaction = transaction;
        this.clock = clock;
        this.linkBase = linkBase;
    }

    /**
     * O convite reenviado pelo admin (DEV-0364).
     *
     * @param emailSent se o e-mail saiu; com o SMTP fora do ar, o convite já tem o link novo e o admin reenvia depois
     */
    public record Resent(Invitation invitation, boolean emailSent) {}

    /** Convite criado, com o link e o código em claro: a única vez que eles existem fora do e-mail. */
    public record Created(Invitation invitation, String link, String code, boolean emailSent) {}

    /**
     * O que a tela de aceite mostra: quem convida e o que será compartilhado (BR-04).
     *
     * @param professionalRegistrationVerified o registro de quem convida foi conferido (DEV-0268, FR-60)
     */
    public record Preview(
            Kind kind,
            String professionalName,
            ProfessionalType professionalType,
            boolean professionalRegistrationVerified,
            Set<SharedData> sharedData,
            Instant expiresAt,
            int followUpMonths) {

        public enum Kind {
            INVITATION,
            PROFESSIONAL_CODE
        }
    }

    /** Convite vencido, já usado ou cancelado (410). */
    public static final class GoneException extends RuntimeException {

        public GoneException() {
            super("Este convite não vale mais. Peça um novo ao profissional.");
        }
    }

    /** Convite ou código que não existe, ou convite de outro profissional (404). */
    public static final class NotFoundException extends RuntimeException {

        public NotFoundException() {
            super("Convite não encontrado.");
        }
    }

    public Created create(String professionalAccount, String email, Integer followUpMonths) {
        Professional professional = professionalOf(professionalAccount);
        // Recusa a duração inválida antes de gerar os segredos.
        int months = Invitation.followUpMonthsOrDefault(followUpMonths);
        Instant now = clock.instant();
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            String token = InviteSecrets.newToken();
            String code = InviteSecrets.newCode();
            Invitation invitation = Invitation.create(
                    UuidV7.next(clock),
                    professional.id(),
                    email,
                    InviteSecrets.hash(token),
                    InviteSecrets.hash(code),
                    now,
                    months);
            if (invitations.saveNew(invitation)) {
                String link = linkBase + token;
                // O e-mail sai depois da gravação: se falhar, o convite vale e o profissional compartilha o link.
                boolean sent = invitation.email() != null
                        && mailer.send(invitation.email(), professional, link, code, invitation.expiresAt());
                return new Created(invitation, link, code, sent);
            }
        }
        throw new IllegalStateException("Não foi possível gerar segredos únicos para o convite.");
    }

    /**
     * Reenvia, a pedido do admin, o convite pendente do profissional (DEV-0364, ADR-021, item 14): o mesmo convite ganha
     * token e código novos e a validade de {@link Invitation#VALIDITY} a partir de agora, e o e-mail sai de novo. O link
     * anterior deixa de valer: o banco só guarda o hash, e o link em claro não existe mais para ser reenviado. O convite
     * fica travado da leitura à gravação, para dois reenvios, ou um reenvio e um aceite, não se cruzarem; o instante é
     * tirado depois da trava. O reenvio fica na auditoria do admin com o motivo, sem o e-mail do convidado. Como na
     * criação, o e-mail sai depois da gravação.
     *
     * @param professionalId a conta do detalhe do admin: o convite de outro profissional, ou sem e-mail, é 404
     */
    public Resent resendByAdmin(String adminId, UUID professionalId, UUID invitationId, String reason) {
        String motive = resendReason(reason);
        String token = InviteSecrets.newToken();
        String code = InviteSecrets.newCode();
        Invitation renewed = transaction.execute(status -> {
            Invitation current = invitations
                    .lockById(invitationId)
                    .filter(found -> found.professionalId().equals(professionalId) && found.email() != null)
                    .orElseThrow(NotFoundException::new);
            Instant now = clock.instant();
            Invitation next = current.renew(InviteSecrets.hash(token), InviteSecrets.hash(code), now);
            invitations.renew(next);
            audit.record(
                    adminId,
                    AdminAudit.Action.INVITATION_RESENT,
                    professionalId,
                    "invitation=" + current.id() + ";expiresAt=" + current.expiresAt(),
                    "invitation=" + next.id() + ";expiresAt=" + next.expiresAt() + ";reason=" + motive,
                    now);
            return next;
        });
        Professional professional = professionals.findById(professionalId).orElseThrow(NotFoundException::new);
        boolean sent = mailer.send(renewed.email(), professional, linkBase + token, code, renewed.expiresAt());
        return new Resent(renewed, sent);
    }

    /** O motivo do reenvio, sem os espaços das pontas: de 1 a {@link #MAX_RESEND_REASON_LENGTH} caracteres. */
    static String resendReason(String reason) {
        String stripped = reason == null ? "" : reason.strip();
        if (stripped.isEmpty()) {
            throw new InvalidInvitationException("reason", "Escreva o motivo.");
        }
        if (stripped.length() > MAX_RESEND_REASON_LENGTH) {
            throw new InvalidInvitationException("reason", "O motivo tem no máximo 200 caracteres.");
        }
        return stripped;
    }

    public List<Invitation> listMine(String professionalAccount) {
        return invitations.listByProfessional(
                professionalOf(professionalAccount).id());
    }

    /** Cancela um convite do próprio profissional. Convite de outro profissional é 404, como se não existisse. */
    public Invitation cancel(String professionalAccount, UUID invitationId) {
        UUID professionalId = professionalOf(professionalAccount).id();
        Invitation invitation = invitations
                .findById(invitationId)
                .filter(found -> found.professionalId().equals(professionalId))
                .orElseThrow(NotFoundException::new);
        Invitation cancelled = invitation.cancel(clock.instant());
        if (cancelled != invitation) {
            invitations.updateStatus(cancelled);
        }
        return cancelled;
    }

    /** Consulta pelo token do link. */
    public Preview previewByToken(String token) {
        if (token == null || token.isBlank()) {
            throw new NotFoundException();
        }
        return previewOf(invitations.findByTokenHash(InviteSecrets.hash(token)).orElseThrow(NotFoundException::new));
    }

    /**
     * O que a tela de entrada mostra antes do login (DEV-0229): quem convida e o e-mail do convite, para o cadastro
     * já abrir com ele. Nada do vínculo, nem o que será compartilhado: isso fica na consulta autenticada.
     *
     * @param email o e-mail do convite; nulo no convite para compartilhar
     */
    public record PublicPreview(String professionalName, ProfessionalType professionalType, String email) {}

    /**
     * Consulta sem login, só pelo token do link (DEV-0229): o código, curto, nunca vale aqui. Convite vencido, usado
     * ou cancelado é 410, e token desconhecido é 404, como na consulta autenticada.
     */
    public PublicPreview publicPreviewByToken(String token) {
        if (token == null || token.isBlank()) {
            throw new NotFoundException();
        }
        Invitation invitation =
                invitations.findByTokenHash(InviteSecrets.hash(token)).orElseThrow(NotFoundException::new);
        Preview preview = previewOf(invitation);
        return new PublicPreview(preview.professionalName(), preview.professionalType(), invitation.email());
    }

    /** Consulta pelo código: primeiro o código de um convite, depois o código pessoal de um profissional. */
    public Preview previewByCode(String rawCode) {
        String code = InviteSecrets.normalizeCode(rawCode).orElseThrow(NotFoundException::new);
        Optional<Invitation> invitation = invitations.findByCodeHash(InviteSecrets.hash(code));
        if (invitation.isPresent()) {
            return previewOf(invitation.get());
        }
        Professional professional = professionals.findByInviteCode(code).orElseThrow(NotFoundException::new);
        return new Preview(
                Preview.Kind.PROFESSIONAL_CODE,
                professional.name(),
                professional.type(),
                professional.registrationVerified(),
                ConsentTerms.SCOPE,
                null,
                Invitation.DEFAULT_FOLLOW_UP_MONTHS);
    }

    private Preview previewOf(Invitation invitation) {
        if (!invitation.usableAt(clock.instant())) {
            throw new GoneException();
        }
        Professional professional =
                professionals.findById(invitation.professionalId()).orElseThrow(NotFoundException::new);
        return new Preview(
                Preview.Kind.INVITATION,
                professional.name(),
                professional.type(),
                professional.registrationVerified(),
                ConsentTerms.SCOPE,
                invitation.expiresAt(),
                invitation.followUpMonths());
    }

    private Professional professionalOf(String account) {
        return professionals.findById(UUID.fromString(account)).orElseThrow(ProfessionalNotReadyException::new);
    }
}

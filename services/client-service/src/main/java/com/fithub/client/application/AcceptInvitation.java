package com.fithub.client.application;

import com.fithub.client.domain.invitation.InvalidInvitationException;
import com.fithub.client.domain.invitation.Invitation;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.invitation.InviteSecrets;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.LinkRuleException;
import com.fithub.client.domain.professional.Professional;
import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.profile.ClientEvents;
import com.fithub.client.domain.profile.ClientProfile;
import com.fithub.client.domain.profile.ClientProfileRepository;
import com.fithub.client.domain.profile.ProfileRequiredException;
import com.fithub.commons.ids.UuidV7;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Aceite do convite pelo cliente (DEV-0036, FR-11, FR-13): pelo token do link, pelo código do convite ou pelo
 * código pessoal do profissional. Exige o consentimento explícito na versão do termo que a tela mostrou, e grava
 * vínculo e consentimento na mesma transação.
 */
@Service
public class AcceptInvitation {

    private final InvitationRepository invitations;
    private final ProfessionalDirectory professionals;
    private final ClientProfileRepository profiles;
    private final LinkRepository links;
    private final LinkEvents events;
    private final ClientEvents clientEvents;
    private final TransactionOperations transaction;
    private final Clock clock;

    public AcceptInvitation(
            InvitationRepository invitations,
            ProfessionalDirectory professionals,
            ClientProfileRepository profiles,
            LinkRepository links,
            LinkEvents events,
            ClientEvents clientEvents,
            TransactionOperations transaction,
            Clock clock) {
        this.invitations = invitations;
        this.professionals = professionals;
        this.profiles = profiles;
        this.links = links;
        this.events = events;
        this.clientEvents = clientEvents;
        this.transaction = transaction;
        this.clock = clock;
    }

    /**
     * O que o cliente enviou. {@code clientAccount} vem sempre do token. {@code replaceCurrent} confirma a troca: o
     * vínculo atual do mesmo tipo é encerrado no mesmo passo (DEV-0227). {@code shareTrainingHistory} é a escolha do
     * cliente sobre o histórico de treinos (DEV-0228): obrigatória no convite de personal, ignorada no de nutricionista.
     */
    public record Command(
            String clientAccount,
            String token,
            String code,
            Boolean consent,
            String termsVersion,
            boolean replaceCurrent,
            Boolean shareTrainingHistory) {}

    public record Result(Link link, Professional professional) {}

    /** O termo mudou depois que a tela o mostrou: o cliente precisa ler a versão nova. */
    public static final class TermsOutdatedException extends RuntimeException {

        public TermsOutdatedException() {
            super("O termo de consentimento mudou. Leia a versão atual antes de aceitar.");
        }
    }

    /**
     * O cliente já tem outro profissional do mesmo tipo e não confirmou a troca (DEV-0227). Leva só o nome do
     * profissional atual, para a tela oferecer a troca.
     */
    public static final class CurrentLinkException extends RuntimeException {

        private final String currentProfessionalName;

        public CurrentLinkException(String message, String currentProfessionalName) {
            super(message);
            this.currentProfessionalName = currentProfessionalName;
        }

        public String currentProfessionalName() {
            return currentProfessionalName;
        }
    }

    public Result accept(Command command) {
        if (!Boolean.TRUE.equals(command.consent())) {
            throw new InvalidInvitationException("consent", "Para aceitar, confirme o consentimento.");
        }
        if (!ConsentTerms.isCurrent(command.termsVersion())) {
            throw new TermsOutdatedException();
        }
        ClientProfile profile = profiles.findByAccountId(command.clientAccount())
                .orElseThrow(() -> new ProfileRequiredException("Crie seu perfil antes de aceitar um convite."));
        UUID clientId = UUID.fromString(command.clientAccount());
        Target target = targetOf(command);
        Professional professional = target.professional();
        boolean personal = professional.type() == ProfessionalType.PERSONAL_TRAINER;
        if (personal && command.shareTrainingHistory() == null) {
            throw new InvalidInvitationException(
                    "shareTrainingHistory", "Escolha se o personal vê o seu histórico de treinos.");
        }
        Instant now = clock.instant();
        Link link = Link.start(
                UuidV7.next(clock),
                clientId,
                professional.id(),
                professional.type(),
                target.invitation().map(Invitation::id).orElse(null),
                now,
                // A duração vem do convite; pelo código pessoal do profissional, vale o padrão (DEV-0224).
                target.invitation().map(Invitation::followUpMonths).orElse(FollowUp.DEFAULT_MONTHS),
                // O nutricionista não vê treino (BR-03): a escolha só vale no vínculo com personal.
                personal && command.shareTrainingHistory());

        transaction.executeWithoutResult(status -> {
            links.findActive(clientId, professional.type()).ifPresent(active -> {
                if (active.professionalId().equals(professional.id())) {
                    throw activeLinkRule(true, professional.type());
                }
                if (!command.replaceCurrent()) {
                    throw new CurrentLinkException(
                            activeLinkRule(false, professional.type()).getMessage(),
                            professionals
                                    .findById(active.professionalId())
                                    .map(Professional::name)
                                    .orElse(null));
                }
                // Troca em um passo (DEV-0227): o cliente encerra o vínculo atual, com o VinculoEncerrado antes do
                // VinculoAtivado no outbox. Se outro pedido já o encerrou, vale aquele encerramento.
                Link ended = active.end(Link.Party.CLIENT, now);
                if (links.end(ended)) {
                    events.ended(ended);
                }
            });
            // Uso único: o convite só vira aceito se ainda estiver pendente e válido neste instante, e com o token que
            // foi lido: um reenvio do admin no meio do aceite troca o link, e o antigo não vale mais (DEV-0364).
            if (target.invitation().isPresent()
                    && !invitations.markAccepted(
                            target.invitation().get().id(),
                            target.invitation().get().tokenHash(),
                            now)) {
                throw new ManageInvitations.GoneException();
            }
            try {
                links.saveWithConsent(link, ConsentTerms.SCOPE, ConsentTerms.CURRENT_VERSION, now);
                // VinculoAtivado no outbox, na mesma transação do vínculo (DEV-0038).
                events.activated(link, ConsentTerms.SCOPE);
                // Logo depois, os dados básicos do cliente: o training e o nutrition só guardam a cópia com vínculo
                // ativo (DEV-0153), então ela chega por aqui, na ordem do outbox.
                clientEvents.updated(profile);
            } catch (LinkRepository.ActiveLinkConflict raced) {
                // Outro aceite do mesmo tipo ganhou a corrida; a transação inteira (inclusive o convite) volta.
                throw activeLinkRule(false, professional.type());
            }
        });
        return new Result(link, professional);
    }

    private record Target(Professional professional, Optional<Invitation> invitation) {}

    private Target targetOf(Command command) {
        Optional<Invitation> invitation;
        if (command.token() != null && !command.token().isBlank()) {
            invitation = invitations.findByTokenHash(InviteSecrets.hash(command.token()));
            if (invitation.isEmpty()) {
                throw new ManageInvitations.NotFoundException();
            }
        } else {
            String code =
                    InviteSecrets.normalizeCode(command.code()).orElseThrow(ManageInvitations.NotFoundException::new);
            invitation = invitations.findByCodeHash(InviteSecrets.hash(code));
            if (invitation.isEmpty()) {
                // Código pessoal do profissional: vínculo sem convite.
                Professional professional =
                        professionals.findByInviteCode(code).orElseThrow(ManageInvitations.NotFoundException::new);
                return new Target(professional, Optional.empty());
            }
        }
        if (!invitation.get().usableAt(clock.instant())) {
            throw new ManageInvitations.GoneException();
        }
        Professional professional = professionals
                .findById(invitation.get().professionalId())
                .orElseThrow(ManageInvitations.NotFoundException::new);
        return new Target(professional, invitation);
    }

    private static LinkRuleException activeLinkRule(boolean sameProfessional, ProfessionalType type) {
        if (sameProfessional) {
            return new LinkRuleException("Você já está vinculado a este profissional.");
        }
        return new LinkRuleException(
                type == ProfessionalType.NUTRITIONIST
                        ? "Você já tem um nutricionista ativo. Encerre o vínculo atual antes de aceitar outro."
                        : "Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro.");
    }
}

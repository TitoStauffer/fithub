package com.fithub.account.application;

import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalEvents;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Conferência do registro no conselho pelo admin (DEV-0231, FR-60): ele consulta o CREF ou o CRN na consulta pública do
 * conselho, sem API oficial, e marca conferido ou recusado. A mudança vai, na mesma transação, para o
 * {@code RegistroConferido} e para o {@code AssinaturaAlterada}, que leva o limite do Início já com a conferência, e
 * para a auditoria do admin (DEV-0245), com a situação anterior e a nova.
 */
@Service
public class ReviewRegistration {

    /** Quantos profissionais a fila do admin mostra de uma vez. */
    public static final int PAGE = 200;

    private final ProfessionalRepository professionals;
    private final ProfessionalEvents events;
    private final SubscriptionRepository subscriptions;
    private final SubscriptionEvents subscriptionEvents;
    private final AdminAudit audit;
    private final TransactionOperations transaction;
    private final Clock clock;

    public ReviewRegistration(
            ProfessionalRepository professionals,
            ProfessionalEvents events,
            SubscriptionRepository subscriptions,
            SubscriptionEvents subscriptionEvents,
            AdminAudit audit,
            TransactionOperations transaction,
            Clock clock) {
        this.professionals = professionals;
        this.events = events;
        this.subscriptions = subscriptions;
        this.subscriptionEvents = subscriptionEvents;
        this.audit = audit;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** O admin tentou conferir o próprio registro (Code Review do PR #487). */
    public static final class SelfReviewException extends RuntimeException {

        public SelfReviewException() {
            super("Você não pode conferir o próprio registro; outro admin confere.");
        }
    }

    /** O profissional não existe. */
    public static final class NotFoundException extends RuntimeException {

        public NotFoundException() {
            super("Profissional não encontrado.");
        }
    }

    /** Os profissionais com o registro na situação dada, do cadastro mais antigo para o mais novo. */
    public List<Professional> list(Professional.Situation situation) {
        return professionals.findBySituation(situation, PAGE);
    }

    /**
     * Grava o resultado da conferência. Repetir o mesmo resultado não muda nada, nem publica nem audita de novo; trocar o
     * resultado (correção do admin) publica os dois eventos e audita outra vez.
     */
    public Professional review(UUID professionalId, Professional.ReviewResult result, String adminAccount) {
        if (professionalId.toString().equals(adminAccount)) {
            throw new SelfReviewException();
        }
        return transaction.execute(status -> {
            Professional current = professionals.findById(professionalId).orElseThrow(NotFoundException::new);
            // A assinatura fica travada antes da conferência (DEV-0270). Um pagamento ou estorno em andamento leu o
            // registro antigo: ele termina antes, e o instante desta conferência, tomado depois da trava, sai mais novo
            // que o dele. Um que chega depois espera o commit e já lê o registro conferido.
            Optional<Subscription> subscription = subscriptions.lockByProfessional(professionalId);
            Instant now = clock.instant();
            return professionals
                    .review(professionalId, result.situation(), adminAccount, now)
                    .map(changed -> {
                        events.registrationReviewed(changed, now);
                        audit.record(
                                adminAccount,
                                AdminAudit.Action.REGISTRATION_REVIEWED,
                                professionalId,
                                current.situation().name(),
                                changed.situation().name(),
                                now);
                        subscription.ifPresent(locked -> subscriptionEvents.changed(locked, now));
                        return changed;
                    })
                    .orElse(current);
        });
    }
}

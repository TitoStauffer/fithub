package com.fithub.account.application;

import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalEvents;
import com.fithub.account.domain.professional.ProfessionalRepository;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Conferência do registro no conselho pelo admin (DEV-0231, FR-60): ele consulta o CREF ou o CRN na consulta pública do
 * conselho, sem API oficial, e marca conferido ou recusado. A mudança vai, na mesma transação, para o
 * {@code RegistroConferido} e para o {@code AssinaturaAlterada}, que leva o limite do Início já com a conferência.
 */
@Service
public class ReviewRegistration {

    /** Quantos profissionais a fila do admin mostra de uma vez. */
    public static final int PAGE = 200;

    private final ProfessionalRepository professionals;
    private final ProfessionalEvents events;
    private final SubscriptionRepository subscriptions;
    private final SubscriptionEvents subscriptionEvents;
    private final TransactionOperations transaction;
    private final Clock clock;

    public ReviewRegistration(
            ProfessionalRepository professionals,
            ProfessionalEvents events,
            SubscriptionRepository subscriptions,
            SubscriptionEvents subscriptionEvents,
            TransactionOperations transaction,
            Clock clock) {
        this.professionals = professionals;
        this.events = events;
        this.subscriptions = subscriptions;
        this.subscriptionEvents = subscriptionEvents;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** O resultado pedido não é de conferência (só VERIFIED ou REJECTED). */
    public static final class InvalidResultException extends RuntimeException {

        public InvalidResultException() {
            super("O resultado da conferência é VERIFIED (confere) ou REJECTED (não confere).");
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
     * Grava o resultado da conferência. Repetir o mesmo resultado não muda nada nem publica de novo; trocar o resultado
     * (correção do admin) publica os dois eventos outra vez.
     */
    public Professional review(UUID professionalId, Professional.Situation result, String adminAccount) {
        // O resultado vazio a API já recusa na validação do corpo; aqui só falta recusar o "declarado".
        if (result == Professional.Situation.DECLARED) {
            throw new InvalidResultException();
        }
        return transaction.execute(status -> {
            Professional current = professionals.findById(professionalId).orElseThrow(NotFoundException::new);
            Instant now = clock.instant();
            return professionals
                    .review(professionalId, result, adminAccount, now)
                    .map(changed -> {
                        events.registrationReviewed(changed, now);
                        subscriptions
                                .findByProfessional(professionalId)
                                .ifPresent(subscription -> subscriptionEvents.changed(subscription, now));
                        return changed;
                    })
                    .orElse(current);
        });
    }
}

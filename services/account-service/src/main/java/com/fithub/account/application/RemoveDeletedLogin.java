package com.fithub.account.application;

import com.fithub.account.domain.admin.AccountBlocks;
import com.fithub.account.domain.login.DeletedLogins;
import com.fithub.account.domain.login.LoginAccounts;
import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.plus.PlusRecords;
import com.fithub.account.domain.professional.ProfessionalRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * O cliente excluiu a conta (DEV-0161, {@code ContaExcluida}, ADR-012): o login sai do Keycloak e o id entra na lista
 * de logins apagados (DEV-0173). Se a mesma conta também é de profissional, o login fica, porque o lado profissional
 * continua (a exclusão pelo profissional está fora do MVP), e o id não entra na lista. O papel {@code client} vem do
 * papel padrão do realm e fica com ela.
 *
 * <p>O Plus do cliente (DEV-0302) sai sempre, mesmo quando o login fica: a assinatura viva é cancelada no Asaas, para
 * o cartão não ser cobrado de quem não tem mais conta, e checkouts, assinaturas, cobranças e o período pago são
 * apagados (ADR-012, item 1). A reaplicação depois de uma restauração apaga de novo o Plus de quem está na lista.
 *
 * <p>O bloqueio do admin (DEV-0334, ADR-021, item 12) sai junto com o login, com o motivo em vigor: sem login não há o
 * que bloquear. Quando o login fica, o bloqueio fica com ele, porque ele vale para a conta e não só para o lado
 * cliente. A auditoria do admin guarda o histórico (ADR-021, item 6).
 */
@Service
public class RemoveDeletedLogin {

    /** Quanto tempo o id fica na lista: o mesmo dos backups (ADR-012, item 4). */
    static final Duration DELETED_LOGIN_RETENTION = Duration.ofDays(30);

    private final ProfessionalRepository professionals;
    private final LoginAccounts logins;
    private final DeletedLogins deletedLogins;
    private final PlusRecords plus;
    private final PaymentGateway gateway;
    private final AccountBlocks blocks;
    private final Clock clock;

    public RemoveDeletedLogin(
            ProfessionalRepository professionals,
            LoginAccounts logins,
            DeletedLogins deletedLogins,
            PlusRecords plus,
            PaymentGateway gateway,
            AccountBlocks blocks,
            Clock clock) {
        this.professionals = professionals;
        this.logins = logins;
        this.deletedLogins = deletedLogins;
        this.plus = plus;
        this.gateway = gateway;
        this.blocks = blocks;
        this.clock = clock;
    }

    /** Devolve se o login foi apagado ({@code false} quando a conta também é de profissional). */
    @Transactional
    public boolean accountDeleted(UUID clientId, Instant occurredAt) {
        erasePlus(clientId);
        if (professionals.findByAccountId(clientId.toString()).isPresent()) {
            return false;
        }
        blocks.erase(clientId);
        logins.delete(clientId);
        deletedLogins.record(clientId, occurredAt);
        return true;
    }

    /**
     * Cancela no Asaas a assinatura viva do Plus e apaga o Plus do cliente. O Asaas é chamado por último: se ele falhar,
     * nada é apagado e o evento volta para a fila; se o resto falhar depois dele, a reentrega cancela de novo, e o
     * Asaas responde que a assinatura não existe mais.
     */
    private void erasePlus(UUID clientId) {
        plus.lock(clientId);
        Optional<PlusRecords.Subscription> live = plus.liveSubscription(clientId);
        plus.erase(clientId, clock.instant());
        live.ifPresent(subscription -> gateway.cancel(subscription.id()));
    }

    /**
     * Reapaga no Keycloak cada login da lista (DEV-0173), só depois de uma restauração (marcador da restore.sh). O
     * usuário já ausente conta como apagado, então repetir é seguro. Devolve quantos logins foram processados.
     */
    public int reapplyDeletions() {
        if (!deletedLogins.restorePending()) {
            return 0;
        }
        List<UUID> accountIds = deletedLogins.accountIds();
        for (UUID accountId : accountIds) {
            // A assinatura do Asaas já foi cancelada na exclusão; o backup só trouxe de volta as linhas.
            plus.erase(accountId, clock.instant());
            blocks.erase(accountId);
            logins.delete(accountId);
        }
        // Só no fim: se o Keycloak falhar no meio, o marcador fica e a reaplicação roda de novo no próximo ciclo.
        deletedLogins.clearRestorePending();
        return accountIds.size();
    }

    /** Expurgo da lista de logins apagados; devolve quantos saíram. */
    public int purgeDeletedLogins() {
        return deletedLogins.purgeDeletedBefore(clock.instant().minus(DELETED_LOGIN_RETENTION));
    }
}

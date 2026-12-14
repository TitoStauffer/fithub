package com.fithub.client.application;

import com.fithub.client.domain.admin.AdminAccounts;
import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.LinkRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A busca de contas e a parte do client-service no detalhe da conta, para o painel de admin (DEV-0330, ADR-021). A
 * busca é por e-mail exato (quando o termo tem {@code @}) ou por um trecho do nome. Toda conta que o admin vê, na busca
 * ou no detalhe, fica na auditoria do admin, na mesma transação da leitura. Nada de saúde sai daqui.
 */
@Service
public class ReadAdminAccounts {

    /** Quantas contas a busca devolve, no máximo. */
    public static final int SEARCH_LIMIT = 20;

    /** O menor trecho de nome aceito na busca. */
    public static final int MIN_NAME_LENGTH = 2;

    /** O maior termo aceito: o tamanho máximo de um e-mail (RFC 5321). */
    public static final int MAX_QUERY_LENGTH = 320;

    private final AdminAccounts accounts;
    private final LinkRepository links;
    private final ClientEntitlements entitlements;
    private final AdminAudit audit;
    private final Clock clock;

    public ReadAdminAccounts(
            AdminAccounts accounts,
            LinkRepository links,
            ClientEntitlements entitlements,
            AdminAudit audit,
            Clock clock) {
        this.accounts = accounts;
        this.links = links;
        this.entitlements = entitlements;
        this.audit = audit;
        this.clock = clock;
    }

    /** O termo da busca não serve: vazio, curto demais para um nome ou longo demais. */
    public static final class InvalidSearchException extends RuntimeException {

        public InvalidSearchException() {
            super("Digite o e-mail completo ou pelo menos " + MIN_NAME_LENGTH + " letras do nome.");
        }
    }

    /** O client-service não conhece a conta. */
    public static final class NotFoundException extends RuntimeException {

        public NotFoundException() {
            super("Conta não encontrada.");
        }
    }

    /**
     * A parte do client-service no detalhe.
     *
     * @param plan o plano do cliente agora, com o motivo do Plus; vazio se a conta não é cliente
     * @param today o dia da leitura em São Paulo, para o estado de cada vínculo
     */
    public record Detail(
            AdminAccounts.Account account,
            Optional<ClientEntitlements.View> plan,
            List<LinkRepository.WithOtherParty> links,
            LocalDate today) {}

    @Transactional
    public List<AdminAccounts.Summary> search(String adminId, String query) {
        String term = query == null ? "" : query.strip();
        if (term.length() > MAX_QUERY_LENGTH) {
            throw new InvalidSearchException();
        }
        List<AdminAccounts.Summary> found;
        if (term.contains("@")) {
            found = accounts.findByEmail(term, SEARCH_LIMIT);
        } else if (term.length() < MIN_NAME_LENGTH) {
            throw new InvalidSearchException();
        } else {
            found = accounts.findByName(term, SEARCH_LIMIT);
        }
        Instant now = clock.instant();
        found.forEach(account -> audit.record(adminId, AdminAudit.Action.ACCOUNT_FOUND, account.id(), null, null, now));
        return found;
    }

    @Transactional
    public Detail read(String adminId, UUID accountId) {
        AdminAccounts.Account account = accounts.find(accountId).orElseThrow(NotFoundException::new);
        Optional<ClientEntitlements.View> plan =
                account.clientSince() == null ? Optional.empty() : Optional.of(entitlements.of(accountId.toString()));
        Instant now = clock.instant();
        Detail detail = new Detail(account, plan, links.listByAccount(accountId), FollowUp.today(now));
        audit.record(adminId, AdminAudit.Action.ACCOUNT_VIEWED, accountId, null, null, now);
        return detail;
    }
}

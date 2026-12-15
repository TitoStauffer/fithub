package com.fithub.client.application;

import com.fithub.client.domain.admin.AdminAccounts;
import com.fithub.client.domain.admin.AdminAudit;
import com.fithub.client.domain.invitation.Invitation;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.link.PlusCourtesies;
import com.fithub.client.domain.link.PlusCourtesy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A busca de contas, a parte do client-service no detalhe da conta (DEV-0330) e a lista filtrável (DEV-0354), para o
 * painel de admin (ADR-021). A busca é por e-mail exato (quando o termo tem {@code @}) ou por um trecho do nome. Toda
 * conta que o admin vê, na busca ou no detalhe, e cada página da lista, com os filtros, ficam na auditoria do admin, na
 * mesma transação da leitura. Nada de saúde sai daqui.
 */
@Service
public class ReadAdminAccounts {

    /** Quantas contas a busca devolve, no máximo. */
    public static final int SEARCH_LIMIT = 20;

    /** O menor trecho de nome aceito na busca. */
    public static final int MIN_NAME_LENGTH = 2;

    /** O maior termo aceito: o tamanho máximo de um e-mail (RFC 5321). */
    public static final int MAX_QUERY_LENGTH = 320;

    /** Quantas contas cabem numa página da lista (DEV-0354). */
    public static final int PAGE_SIZE = 50;

    private final AdminAccounts accounts;
    private final LinkRepository links;
    private final ClientEntitlements entitlements;
    private final PlusCourtesies courtesies;
    private final InvitationRepository invitations;
    private final AdminAudit audit;
    private final Clock clock;

    public ReadAdminAccounts(
            AdminAccounts accounts,
            LinkRepository links,
            ClientEntitlements entitlements,
            PlusCourtesies courtesies,
            InvitationRepository invitations,
            AdminAudit audit,
            Clock clock) {
        this.accounts = accounts;
        this.links = links;
        this.entitlements = entitlements;
        this.courtesies = courtesies;
        this.invitations = invitations;
        this.audit = audit;
        this.clock = clock;
    }

    /** O termo da busca não serve: vazio, curto demais para um nome ou longo demais. */
    public static final class InvalidSearchException extends RuntimeException {

        public InvalidSearchException() {
            super("Digite o e-mail completo ou pelo menos " + MIN_NAME_LENGTH + " letras do nome.");
        }
    }

    /** A página pedida não existe: negativa. */
    public static final class InvalidPageException extends RuntimeException {

        public InvalidPageException() {
            super("A página começa em 0.");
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
     * @param courtesy a última cortesia do cliente (DEV-0333), valendo ou não; vazia se ele nunca teve
     * @param pendingInvitations os convites pendentes por e-mail do profissional (DEV-0364), que o admin pode reenviar;
     *     vazia se a conta não é profissional
     * @param today o dia da leitura em São Paulo, para o estado de cada vínculo
     */
    public record Detail(
            AdminAccounts.Account account,
            Optional<ClientEntitlements.View> plan,
            Optional<PlusCourtesy> courtesy,
            List<LinkRepository.WithOtherParty> links,
            List<Invitation> pendingInvitations,
            LocalDate today) {}

    /**
     * Uma página da lista.
     *
     * @param page a página, a partir de 0
     * @param hasNext se há outra página depois desta
     */
    public record Page(List<AdminAccounts.Listed> accounts, int page, boolean hasNext) {}

    /**
     * Uma página da lista de contas, de {@link #PAGE_SIZE} em {@link #PAGE_SIZE}. O plano do cliente é o mesmo do
     * detalhe ({@link ClientEntitlement#planAt}): o Plus pelo vínculo, nos 30 dias depois dele ou pago. O do profissional
     * é o pago enquanto o período pago vale (DEV-0359). Ativo é quem acessou hoje ou nos 29 dias anteriores, em São
     * Paulo, como nos números do negócio (DEV-0329). A página fica na auditoria com os filtros, sem dado pessoal, e cada
     * conta que ela mostra, com o id, como na busca.
     */
    @Transactional
    public Page list(String adminId, AdminAccounts.ListFilter filter, int page) {
        if (page < 0) {
            throw new InvalidPageException();
        }
        Instant now = clock.instant();
        LocalDate today = FollowUp.today(now);
        // O Plus depois do vínculo vale até 30 dias depois do fim da cobertura (o fim do último dia de acompanhamento
        // ou o encerramento, o que vier antes). Fim + 30 dias depois de agora é o mesmo que fim depois de agora - 30
        // dias: o último dia de acompanhamento a partir do dia de São Paulo desse instante e o encerramento depois
        // dele.
        Instant afterLinkStart = now.minus(ClientEntitlement.PLUS_AFTER_LINK);
        AdminAccounts.Moment moment = new AdminAccounts.Moment(
                now,
                today.minusDays(ReadBusinessMetrics.ACTIVE_DAYS - 1),
                FollowUp.today(afterLinkStart),
                afterLinkStart);
        // Uma conta a mais diz se há outra página, sem contar a lista inteira.
        List<AdminAccounts.Listed> found = accounts.list(filter, moment, PAGE_SIZE + 1, (long) page * PAGE_SIZE);
        boolean hasNext = found.size() > PAGE_SIZE;
        List<AdminAccounts.Listed> shown = hasNext ? found.subList(0, PAGE_SIZE) : found;
        // A consulta, com os filtros, e cada conta que ela mostrou (nome e e-mail vistos), como na busca.
        audit.record(adminId, AdminAudit.Action.ACCOUNTS_LISTED, null, null, describe(filter, page), now);
        shown.forEach(
                account -> audit.record(adminId, AdminAudit.Action.ACCOUNT_LISTED, account.id(), null, null, now));
        return new Page(shown, page, hasNext);
    }

    /** Os filtros e a página, para a auditoria: só os valores escolhidos, nenhum dado de pessoa. */
    static String describe(AdminAccounts.ListFilter filter, int page) {
        return "type=" + filter.type() + ";plan=" + filter.plan() + ";active=" + filter.active() + ";sort="
                + filter.sort() + ";page=" + page;
    }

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
        // Os convites pendentes (com o e-mail do convidado) entram na mesma leitura, auditada como ACCOUNT_VIEWED.
        Detail detail = new Detail(
                account,
                plan,
                courtesies.find(accountId),
                links.listByAccount(accountId),
                invitations.listPendingWithEmail(accountId, now),
                FollowUp.today(now));
        audit.record(adminId, AdminAudit.Action.ACCOUNT_VIEWED, accountId, null, null, now);
        return detail;
    }
}

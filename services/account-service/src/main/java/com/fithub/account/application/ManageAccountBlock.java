package com.fithub.account.application;

import com.fithub.account.domain.admin.AccountBlocks;
import com.fithub.account.domain.admin.AccountBlocks.AccountBlock;
import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.login.LoginAccess;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Bloqueio e desbloqueio da conta pelo admin (DEV-0334, FR-77, ADR-021, item 13). Bloquear desativa o login no
 * Keycloak e encerra as sessões abertas; os dados da conta continuam guardados. Cada ação leva um motivo obrigatório e
 * fica na auditoria do admin, na mesma transação do estado.
 *
 * <p>O estado gravado nunca diz "bloqueada" com o login liberado:
 *
 * <ul>
 *   <li><b>Bloquear</b> grava o estado e a auditoria e desativa o login no Keycloak na mesma transação, com a linha da
 *       conta travada. Se o Keycloak recusa ou não responde, nada é gravado e o admin recebe o erro (409 ou 503).
 *   <li><b>Desbloquear</b> grava primeiro o estado desbloqueado, ainda por levar ao Keycloak, e a auditoria; depois
 *       reativa o login. Se o Keycloak não responde, o estado fica pendente e {@link #applyPending(int)} tenta de novo a
 *       cada rodada da tarefa agendada, até o login voltar.
 * </ul>
 */
@Service
public class ManageAccountBlock {

    /** O maior motivo aceito, como o do Plus de cortesia (DEV-0333). */
    public static final int MAX_REASON = 200;

    private static final Logger log = LoggerFactory.getLogger(ManageAccountBlock.class);

    private final AccountBlocks blocks;
    private final LoginAccess logins;
    private final AdminAudit audit;
    private final TransactionOperations transaction;
    private final Clock clock;

    public ManageAccountBlock(
            AccountBlocks blocks,
            LoginAccess logins,
            AdminAudit audit,
            TransactionOperations transaction,
            Clock clock) {
        this.blocks = blocks;
        this.logins = logins;
        this.audit = audit;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** O motivo veio vazio ou longo demais (400). */
    public static final class InvalidReasonException extends RuntimeException {

        public InvalidReasonException(String message) {
            super(message);
        }
    }

    /** O admin tentou bloquear a própria conta (403): ficaria sem acesso ao painel. */
    public static final class SelfBlockException extends RuntimeException {

        public SelfBlockException() {
            super("Você não pode bloquear a própria conta.");
        }
    }

    /** A conta já está bloqueada (409). */
    public static final class AlreadyBlockedException extends RuntimeException {

        public AlreadyBlockedException() {
            super("Esta conta já está bloqueada.");
        }
    }

    /** A conta não está bloqueada (409). */
    public static final class NotBlockedException extends RuntimeException {

        public NotBlockedException() {
            super("Esta conta não está bloqueada.");
        }
    }

    /** O estado da conta; a que nunca foi bloqueada vem desbloqueada. */
    public AccountBlock read(UUID accountId) {
        return blocks.find(accountId).orElseGet(() -> AccountBlock.none(accountId));
    }

    /**
     * Bloqueia a conta.
     *
     * @throws LoginAccess.RefusedException se o Keycloak recusa a conta (admin ou sem login); nada é gravado
     * @throws LoginAccess.UnavailableException se o Keycloak não confirmou; nada é gravado
     */
    public AccountBlock block(UUID accountId, String reason, String adminId) {
        String motive = reasonOf(reason);
        if (accountId.toString().equals(adminId)) {
            throw new SelfBlockException();
        }
        return transaction.execute(status -> {
            Instant now = clock.instant();
            AccountBlock current = blocks.lock(accountId, now);
            if (current.blocked()) {
                throw new AlreadyBlockedException();
            }
            AccountBlock blocked = new AccountBlock(accountId, true, motive, now, true);
            blocks.save(blocked);
            audit.record(
                    adminId, AdminAudit.Action.ACCOUNT_BLOCKED, accountId, describe(current), describe(blocked), now);
            // O Keycloak por último: se ele recusar ou não responder, a exceção desfaz o estado e a auditoria.
            logins.disable(blocked.accountId());
            return blocked;
        });
    }

    /** Desbloqueia a conta. O login volta agora ou, se o Keycloak não responder, na próxima rodada da retentativa. */
    public AccountBlock unblock(UUID accountId, String reason, String adminId) {
        String motive = reasonOf(reason);
        AccountBlock unblocked = transaction.execute(status -> {
            Instant now = clock.instant();
            AccountBlock current = blocks.lock(accountId, now);
            if (!current.blocked()) {
                throw new NotBlockedException();
            }
            AccountBlock next = new AccountBlock(accountId, false, null, now, false);
            blocks.save(next);
            audit.record(
                    adminId,
                    AdminAudit.Action.ACCOUNT_UNBLOCKED,
                    accountId,
                    describe(current),
                    "blocked=false;reason=" + motive,
                    now);
            return next;
        });
        apply(accountId);
        return blocks.find(accountId).orElse(unblocked);
    }

    /** Leva ao Keycloak o estado das contas que ainda não chegou lá; devolve quantas foram levadas. */
    public int applyPending(int limit) {
        return (int) blocks.pending(limit).stream().filter(this::apply).count();
    }

    /**
     * Leva ao Keycloak o estado atual da conta, com a linha travada: um bloqueio que chega no meio espera, e o Keycloak
     * termina com o estado mais novo. Repetir o estado que já chegou lá não muda nada no Keycloak. A recusa do Keycloak
     * é definitiva (a conta saiu do alcance do client): o estado é dado por levado, para a retentativa não insistir a
     * cada rodada. Devolve se o estado chegou lá ou foi recusado.
     */
    private boolean apply(UUID accountId) {
        try {
            return Boolean.TRUE.equals(transaction.execute(status -> blocks.lockIfFree(accountId)
                    .map(current -> {
                        try {
                            if (current.blocked()) {
                                logins.disable(accountId);
                            } else {
                                logins.enable(accountId);
                            }
                        } catch (LoginAccess.RefusedException refusedForGood) {
                            // O Keycloak não deixa o client mudar esta conta (saiu do grupo app-accounts): tentar de
                            // novo não muda nada, então a retentativa para aqui, com o aviso no log.
                            log.warn("Estado do bloqueio recusado pelo Keycloak; a retentativa desiste da conta.");
                        }
                        blocks.markApplied(accountId);
                        return true;
                    })
                    .orElse(false)));
        } catch (RuntimeException failure) {
            // Sem dado pessoal no log: só o tipo da falha. A tarefa agendada tenta de novo.
            log.warn(
                    "Estado do bloqueio pendente no Keycloak: {}",
                    failure.getClass().getSimpleName());
            return false;
        }
    }

    private static String reasonOf(String reason) {
        String motive = reason == null ? "" : reason.strip();
        if (motive.isEmpty()) {
            throw new InvalidReasonException("Escreva o motivo.");
        }
        if (motive.length() > MAX_REASON) {
            throw new InvalidReasonException("O motivo tem até " + MAX_REASON + " caracteres.");
        }
        return motive;
    }

    private static String describe(AccountBlock block) {
        return block.blocked() ? "blocked=true;reason=" + block.reason() : "blocked=false";
    }
}

package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.application.ManageAccountBlock;
import com.fithub.account.domain.login.LoginAccess;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Bloqueio e desbloqueio da conta pelo admin (DEV-0334, ADR-021, item 13): bloquear desativa o login no Keycloak e
 * encerra as sessões sem apagar dado; desbloquear reativa; cada ação leva o motivo para a auditoria; o estado gravado
 * nunca diz "bloqueada" com o login liberado. O Keycloak é um falso que guarda o login ativo e as sessões encerradas.
 */
// O mesmo contexto do AdminMetricsTest (relógio, tokens e o Keycloak falso), para não abrir outro pool de conexões no
// banco de teste (aprendizado pool-de-conexoes-por-contexto).
@ContextConfiguration(classes = {AccountServiceApplication.class, AdminMetricsTest.Fakes.class})
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class AdminAccountBlockTest extends ServiceIntegrationTest {

    /** O relógio do AdminMetricsTest.Fakes. */
    private static final Instant NOW = Instant.parse("2026-12-01T02:00:00Z");

    private static final String ADMIN = UUID.randomUUID().toString();

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    FakeLoginAccess keycloak;

    @Autowired
    ManageAccountBlock manageAccountBlock;

    /** O Keycloak falso: o login de cada conta (ativo sem registro), as sessões encerradas e a falha da vez. */
    static class FakeLoginAccess implements LoginAccess {

        enum Failure {
            NONE,
            REFUSED,
            UNAVAILABLE
        }

        final Map<UUID, Boolean> enabled = new ConcurrentHashMap<>();
        final List<UUID> calls = new CopyOnWriteArrayList<>();
        final Set<UUID> sessionsEnded = ConcurrentHashMap.newKeySet();
        final AtomicReference<Failure> failure = new AtomicReference<>(Failure.NONE);

        @Override
        public void disable(UUID accountId) {
            calls.add(accountId);
            fail();
            enabled.put(accountId, false);
            sessionsEnded.add(accountId);
        }

        @Override
        public void enable(UUID accountId) {
            calls.add(accountId);
            fail();
            enabled.put(accountId, true);
        }

        boolean loginEnabled(UUID accountId) {
            return enabled.getOrDefault(accountId, true);
        }

        long callsFor(UUID accountId) {
            return calls.stream().filter(accountId::equals).count();
        }

        private void fail() {
            Failure now = failure.get();
            if (now == Failure.REFUSED) {
                throw new RefusedException();
            }
            if (now == Failure.UNAVAILABLE) {
                throw new UnavailableException(new IllegalStateException("Keycloak fora do ar"));
            }
        }
    }

    @BeforeEach
    void keycloakUp() {
        keycloak.failure.set(FakeLoginAccess.Failure.NONE);
    }

    private ResultActions act(UUID account, String action, String body, String token) throws Exception {
        return mvc.perform(post("/admin/accounts/" + account + "/" + action)
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions block(UUID account, String reason) throws Exception {
        return act(account, "block", "{\"reason\": \"" + reason + "\"}", "admin-" + ADMIN);
    }

    private ResultActions unblock(UUID account, String reason) throws Exception {
        return act(account, "unblock", "{\"reason\": \"" + reason + "\"}", "admin-" + ADMIN);
    }

    private ResultActions read(UUID account) throws Exception {
        return mvc.perform(
                get("/admin/accounts/" + account + "/block").header("Authorization", "Bearer admin-" + ADMIN));
    }

    @Test
    void onlyTheAdminReadsBlocksAndUnblocks() throws Exception {
        UUID account = UUID.randomUUID();
        String body = "{\"reason\": \"Fraude\"}";

        mvc.perform(get("/admin/accounts/" + account + "/block")).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/accounts/" + account + "/block").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isForbidden());
        for (String action : List.of("block", "unblock")) {
            mvc.perform(post("/admin/accounts/" + account + "/" + action)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isUnauthorized());
            act(account, action, body, "conta-" + UUID.randomUUID()).andExpect(status().isForbidden());
        }

        assertThat(keycloak.loginEnabled(account)).isTrue();
        assertThat(keycloak.sessionsEnded).doesNotContain(account);
        assertThat(audits(account)).isEmpty();
        assertThat(row(account)).isEmpty();
    }

    @Test
    void anAccountNeverBlockedReadsAsUnblocked() throws Exception {
        read(UUID.randomUUID())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocked").value(false))
                .andExpect(jsonPath("$.pending").value(false))
                // Ausentes do corpo, não nulos: o contrato os declara só opcionais (aprendizado
                // nulo-sobre-ref-no-openapi).
                .andExpect(jsonPath("$").value(not(hasKey("reason"))))
                .andExpect(jsonPath("$").value(not(hasKey("changedAt"))));
    }

    @Test
    void blockingDisablesTheLoginEndsTheSessionsKeepsTheDataAndAuditsTheReason() throws Exception {
        UUID account = professional();

        block(account, "  Fraude no pagamento  ")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocked").value(true))
                .andExpect(jsonPath("$.reason").value("Fraude no pagamento"))
                .andExpect(jsonPath("$.changedAt").value(NOW.toString()))
                .andExpect(jsonPath("$.pending").value(false));

        assertThat(keycloak.loginEnabled(account)).isFalse();
        assertThat(keycloak.sessionsEnded).contains(account);
        read(account)
                .andExpect(jsonPath("$.blocked").value(true))
                .andExpect(jsonPath("$.reason").value("Fraude no pagamento"));
        assertThat(audits(account))
                .containsExactly(
                        List.of(ADMIN, "ACCOUNT_BLOCKED", "blocked=false", "blocked=true;reason=Fraude no pagamento"));
        // Bloquear não é excluir: o cadastro de profissional e a assinatura continuam.
        assertThat(count("select count(*) from professional where id = ?", account))
                .isEqualTo(1);
        assertThat(count("select count(*) from subscription where professional_id = ?", account))
                .isEqualTo(1);
    }

    @Test
    void unblockingEnablesTheLoginAndAuditsBothReasons() throws Exception {
        UUID account = UUID.randomUUID();
        block(account, "Fraude").andExpect(status().isOk());

        unblock(account, "Pagamento conferido")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocked").value(false))
                .andExpect(jsonPath("$").value(not(hasKey("reason"))))
                .andExpect(jsonPath("$.pending").value(false));

        assertThat(keycloak.loginEnabled(account)).isTrue();
        read(account).andExpect(jsonPath("$.blocked").value(false));
        // O relógio do teste é fixo: as duas linhas têm o mesmo instante, e a ordem do id (UUIDv7) não é garantida.
        assertThat(audits(account))
                .containsExactlyInAnyOrder(
                        List.of(ADMIN, "ACCOUNT_BLOCKED", "blocked=false", "blocked=true;reason=Fraude"),
                        List.of(
                                ADMIN,
                                "ACCOUNT_UNBLOCKED",
                                "blocked=true;reason=Fraude",
                                "blocked=false;reason=Pagamento conferido"));
        // E bloqueia de novo depois.
        block(account, "Outra fraude").andExpect(status().isOk());
        assertThat(keycloak.loginEnabled(account)).isFalse();
    }

    @Test
    void aKeycloakThatDoesNotAnswerOrRefusesTheBlockLeavesNothingSaved() throws Exception {
        UUID account = UUID.randomUUID();

        keycloak.failure.set(FakeLoginAccess.Failure.UNAVAILABLE);
        block(account, "Fraude").andExpect(status().isServiceUnavailable());
        keycloak.failure.set(FakeLoginAccess.Failure.REFUSED);
        block(account, "Fraude")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.reason").value("ACCOUNT_NOT_BLOCKABLE"));

        read(account).andExpect(jsonPath("$.blocked").value(false));
        assertThat(row(account)).isEmpty();
        assertThat(audits(account)).isEmpty();
    }

    @Test
    void anUnblockTheKeycloakMissedStaysPendingUntilTheRetryEnablesTheLogin() throws Exception {
        UUID account = UUID.randomUUID();
        block(account, "Fraude").andExpect(status().isOk());

        keycloak.failure.set(FakeLoginAccess.Failure.UNAVAILABLE);
        unblock(account, "Engano")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocked").value(false))
                .andExpect(jsonPath("$.pending").value(true));
        assertThat(keycloak.loginEnabled(account)).isFalse();
        assertThat(audits(account)).hasSize(2);
        // A retentativa com o Keycloak ainda fora do ar não marca nada.
        manageAccountBlock.applyPending(50);
        read(account).andExpect(jsonPath("$.pending").value(true));

        keycloak.failure.set(FakeLoginAccess.Failure.NONE);
        assertThat(manageAccountBlock.applyPending(50)).isPositive();

        assertThat(keycloak.loginEnabled(account)).isTrue();
        read(account)
                .andExpect(jsonPath("$.blocked").value(false))
                .andExpect(jsonPath("$.pending").value(false));
    }

    @Test
    void aBlockAfterAPendingUnblockWinsOverTheRetry() throws Exception {
        UUID account = UUID.randomUUID();
        block(account, "Fraude").andExpect(status().isOk());
        keycloak.failure.set(FakeLoginAccess.Failure.UNAVAILABLE);
        unblock(account, "Engano").andExpect(jsonPath("$.pending").value(true));
        keycloak.failure.set(FakeLoginAccess.Failure.NONE);

        block(account, "Era fraude mesmo")
                .andExpect(jsonPath("$.blocked").value(true))
                .andExpect(jsonPath("$.pending").value(false));
        long calls = keycloak.callsFor(account);
        manageAccountBlock.applyPending(50);

        // A retentativa não reativa o login nem chama o Keycloak: o bloqueio novo já chegou lá.
        assertThat(keycloak.callsFor(account)).isEqualTo(calls);
        assertThat(keycloak.loginEnabled(account)).isFalse();
        read(account).andExpect(jsonPath("$.blocked").value(true));
    }

    // Code Review do PR #711: o ramo do bloqueio na retentativa. Numa corrida, o desbloqueio grava e faz commit, outro
    // admin bloqueia, e só então a retentativa trava a linha: ela leva o bloqueio, nunca reativa o login.
    @Test
    void aBlockTheKeycloakHasNotSeenIsTakenThereByTheRetry() throws Exception {
        UUID account = UUID.randomUUID();
        jdbc.sql("insert into account_block (account_id, blocked, reason, changed_at, applied)"
                        + " values (?, true, 'Fraude', ?, false)")
                .params(account, Timestamp.from(NOW))
                .update();

        manageAccountBlock.applyPending(50);

        assertThat(keycloak.loginEnabled(account)).isFalse();
        assertThat(keycloak.sessionsEnded).contains(account);
        read(account)
                .andExpect(jsonPath("$.blocked").value(true))
                .andExpect(jsonPath("$.pending").value(false));
    }

    // Code Review do PR #711: a recusa do Keycloak no desbloqueio é definitiva (a conta saiu do alcance do client), e a
    // retentativa não insiste a cada rodada.
    @Test
    void anUnblockTheKeycloakRefusesIsNotRetried() throws Exception {
        UUID account = UUID.randomUUID();
        block(account, "Fraude").andExpect(status().isOk());

        keycloak.failure.set(FakeLoginAccess.Failure.REFUSED);
        unblock(account, "Engano")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocked").value(false))
                .andExpect(jsonPath("$.pending").value(false));
        long calls = keycloak.callsFor(account);
        manageAccountBlock.applyPending(50);

        assertThat(keycloak.callsFor(account)).isEqualTo(calls);
        assertThat(audits(account)).hasSize(2);
    }

    @Test
    void theReasonIsRequiredAndShort() throws Exception {
        UUID account = UUID.randomUUID();

        for (String body : List.of("{\"reason\": \"   \"}", "{}", "{\"reason\": \"" + "a".repeat(201) + "\"}")) {
            act(account, "block", body, "admin-" + ADMIN)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errors[0].field").value("reason"));
        }
        block(account, "Fraude").andExpect(status().isOk());
        act(account, "unblock", "{\"reason\": \"\"}", "admin-" + ADMIN)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"));

        // O motivo de 200 caracteres passa.
        unblock(account, "b".repeat(200)).andExpect(status().isOk());
        assertThat(audits(account)).hasSize(2);
    }

    @Test
    void theAdminCannotBlockTheirOwnAccount() throws Exception {
        UUID self = UUID.fromString(ADMIN);

        block(self, "Teste")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.reason").value("SELF_BLOCK"));

        assertThat(keycloak.loginEnabled(self)).isTrue();
        assertThat(keycloak.sessionsEnded).doesNotContain(self);
        assertThat(audits(self)).isEmpty();
    }

    @Test
    void blockingTwiceOrUnblockingAnUnblockedAccountIsAConflict() throws Exception {
        UUID account = UUID.randomUUID();

        unblock(account, "Engano")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.reason").value("ACCOUNT_NOT_BLOCKED"));
        block(account, "Fraude").andExpect(status().isOk());
        block(account, "Fraude de novo")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.reason").value("ACCOUNT_ALREADY_BLOCKED"));

        assertThat(audits(account)).hasSize(1);
        read(account).andExpect(jsonPath("$.reason").value("Fraude"));
    }

    private List<List<String>> audits(UUID account) {
        return jdbc.sql("""
                        select admin_id, action, previous_value, new_value from admin_action_log
                         where target_id = :id order by id
                        """)
                .param("id", account)
                .query((row, index) -> List.of(
                        row.getString("admin_id"),
                        row.getString("action"),
                        row.getString("previous_value"),
                        row.getString("new_value")))
                .list();
    }

    private List<Boolean> row(UUID account) {
        return jdbc.sql("select blocked from account_block where account_id = ?")
                .param(account)
                .query(Boolean.class)
                .list();
    }

    private int count(String sql, UUID account) {
        return jdbc.sql(sql).param(account).query(Integer.class).single();
    }

    private UUID professional() {
        UUID id = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        Timestamp createdAt = Timestamp.from(NOW.minusSeconds(86_400));
        jdbc.sql("insert into organization (id, owner_account_id, created_at) values (?, ?, ?)")
                .params(organization, id.toString(), createdAt)
                .update();
        jdbc.sql("insert into professional (id, account_id, type, council, registration_number, registration_category,"
                        + " registration_state, situation, organization_id, role_status, created_at, name)"
                        + " values (?, ?, 'PERSONAL', 'CREF', '123', 'G', 'SP', 'DECLARED', ?, 'ASSIGNED', ?,"
                        + " 'Profissional de teste')")
                .params(id, id.toString(), organization, createdAt)
                .update();
        jdbc.sql(
                        "insert into subscription (professional_id, plan, paid_until, created_at) values (?, 'START', null, ?)")
                .params(id, createdAt)
                .update();
        return id;
    }
}

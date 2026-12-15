package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.domain.account.AccountErasure;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O Plus de cortesia do admin (DEV-0333, ADR-021, item 12): só o admin concede e encerra; a cortesia vale até o fim do
 * dia escolhido em São Paulo, de hoje até 12 meses, com o motivo obrigatório; entra no direito do cliente, que é
 * republicado ({@code DireitoDoClienteAlterado}); com o Plus pago, vale o fim mais distante; encerrar volta ao pago que
 * ainda vale; aparece no detalhe do admin e na exportação do titular; sai na exclusão da conta; e cada concessão e
 * encerramento ficam na auditoria com o motivo.
 */
// O mesmo contexto do AdminAccountsTest (relógio e tokens), sem outro pool de conexões (pool-de-conexoes-por-contexto).
@Import(ClientApiFakes.class)
class AdminPlusCourtesyTest extends ServiceIntegrationTest {

    /** O relógio dos testes é fixo em 2026-11-23T12:00:00Z, que em São Paulo ainda é 23/11. */
    private static final String NOW = "2026-11-23T12:00:00Z";

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    private static final String ENTITLEMENT = "client.entitlement-changed.v1";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    LinkRepository links;

    @Autowired
    AccountErasure erasure;

    @Autowired
    TransactionOperations transaction;

    private final String admin = UUID.randomUUID().toString();

    // --- acesso ---

    @Test
    void onlyTheAdminGrantsAndEndsTheCourtesy() throws Exception {
        UUID client = client();

        mvc.perform(post("/admin/accounts/" + client + "/plus-courtesy")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(grantBody("2027-01-31", "Teste")))
                .andExpect(status().isUnauthorized());
        for (String token : List.of("conta-" + client, "personal-" + UUID.randomUUID())) {
            mvc.perform(post("/admin/accounts/" + client + "/plus-courtesy")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(grantBody("2027-01-31", "Teste")))
                    .andExpect(status().isForbidden());
            mvc.perform(post("/admin/accounts/" + client + "/plus-courtesy/end")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(endBody("Teste")))
                    .andExpect(status().isForbidden());
        }

        assertThat(courtesyRows(client)).isZero();
        assertThat(audits(client)).isEmpty();
        assertThat(entitlementEvents(client)).isEmpty();
    }

    // --- conceder ---

    @Test
    void theCourtesyGivesThePlusUntilTheEndOfTheDayAndPublishesTheEntitlement() throws Exception {
        UUID client = client();

        String granted = grant(client, "2027-01-31", "  Compensação pela falha de 20/11  ")
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        // O motivo sem os espaços das pontas.
        assertThat((Map<String, Object>) JsonPath.read(granted, "$"))
                .containsOnlyKeys("until", "reason", "grantedAt", "active")
                .containsEntry("until", "2027-01-31")
                .containsEntry("reason", "Compensação pela falha de 20/11")
                .containsEntry("grantedAt", NOW)
                .containsEntry("active", true);
        // Vale até a meia-noite seguinte ao último dia, em São Paulo (UTC-3).
        String event = lastEntitlement(client);
        assertThat((String) JsonPath.read(event, "$.plusUntil")).isEqualTo("2027-02-01T03:00:00Z");
        assertThat((String) JsonPath.read(event, "$.occurredAt")).isEqualTo(NOW);
        assertThat((Boolean) JsonPath.read(event, "$.linked")).isFalse();
        // O cliente vê o Plus de cortesia no app.
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("COURTESY"))
                .andExpect(jsonPath("$.plusUntil").value("2027-02-01T03:00:00Z"));
        // E o admin, no detalhe da conta.
        String detail = detail(client);
        assertThat((String) JsonPath.read(detail, "$.client.plan")).isEqualTo("PLUS");
        assertThat((String) JsonPath.read(detail, "$.client.plusReason")).isEqualTo("COURTESY");
        assertThat((Map<String, Object>) JsonPath.read(detail, "$.client.plusCourtesy"))
                .containsOnlyKeys("until", "reason", "grantedAt", "active")
                .containsEntry("until", "2027-01-31")
                .containsEntry("active", true);
        assertThat(audits(client))
                .containsExactly(List.of(
                        admin,
                        "PLUS_COURTESY_GRANTED",
                        NOW,
                        "-",
                        "until=2027-01-31;reason=Compensação pela falha de 20/11"));
        // Quem tem só a cortesia também entra na republicação do direito de todos.
        assertThat(links.clientsWithLinks()).contains(client);
    }

    @Test
    void grantingAgainReplacesTheCourtesyAndAuditsTheOneThatHeld() throws Exception {
        UUID client = client();
        grant(client, "2027-01-31", "Primeira").andExpect(status().isOk());
        end(client, "Encerrada").andExpect(status().isOk());
        grant(client, "2027-03-31", "Segunda").andExpect(status().isOk());
        grant(client, "2026-12-31", "Terceira").andExpect(status().isOk());

        // A cortesia encerrada não vale mais: a segunda concessão não tem valor anterior. O relógio do teste é fixo, e
        // o
        // id (UUIDv7) não guarda a ordem dentro do mesmo milissegundo.
        assertThat(audits(client))
                .extracting(row -> List.of(row.get(1), row.get(3), row.get(4)))
                .containsExactlyInAnyOrder(
                        List.of("PLUS_COURTESY_GRANTED", "-", "until=2027-01-31;reason=Primeira"),
                        List.of(
                                "PLUS_COURTESY_ENDED",
                                "until=2027-01-31;reason=Primeira",
                                "endedAt=" + NOW + ";reason=Encerrada"),
                        List.of("PLUS_COURTESY_GRANTED", "-", "until=2027-03-31;reason=Segunda"),
                        List.of(
                                "PLUS_COURTESY_GRANTED",
                                "until=2027-03-31;reason=Segunda",
                                "until=2026-12-31;reason=Terceira"));
        // A concessão nova tira o encerramento da anterior e pode encurtar a data.
        assertThat((Map<String, Object>) JsonPath.read(detail(client), "$.client.plusCourtesy"))
                .containsOnlyKeys("until", "reason", "grantedAt", "active")
                .containsEntry("until", "2026-12-31")
                .containsEntry("reason", "Terceira");
        assertThat((String) JsonPath.read(lastEntitlement(client), "$.plusUntil"))
                .isEqualTo("2027-01-01T03:00:00Z");
    }

    // --- somar com o Plus pago ---

    @Test
    void withThePaidPlusTheLatestEndWinsInBothDirections() throws Exception {
        // O pago termina depois da cortesia: vale o pago.
        UUID paidLater = client();
        paidPlus(paidLater, Instant.parse("2027-06-01T03:00:00Z"));
        grant(paidLater, "2027-01-31", "Cortesia curta").andExpect(status().isOk());

        assertThat((String) JsonPath.read(lastEntitlement(paidLater), "$.plusUntil"))
                .isEqualTo("2027-06-01T03:00:00Z");
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + paidLater))
                .andExpect(jsonPath("$.reason").value("PAID"))
                .andExpect(jsonPath("$.plusUntil").value("2027-06-01T03:00:00Z"));

        // A cortesia termina depois do pago: vale a cortesia.
        UUID courtesyLater = client();
        paidPlus(courtesyLater, Instant.parse("2026-12-10T03:00:00Z"));
        grant(courtesyLater, "2027-05-31", "Cortesia longa").andExpect(status().isOk());

        assertThat((String) JsonPath.read(lastEntitlement(courtesyLater), "$.plusUntil"))
                .isEqualTo("2027-06-01T03:00:00Z");
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + courtesyLater))
                .andExpect(jsonPath("$.reason").value("COURTESY"))
                .andExpect(jsonPath("$.plusUntil").value("2027-06-01T03:00:00Z"));
    }

    // --- encerrar ---

    @Test
    void endingTheCourtesyGoesBackToThePaidPlusThatStillHolds() throws Exception {
        UUID client = client();
        paidPlus(client, Instant.parse("2026-12-10T03:00:00Z"));
        grant(client, "2027-05-31", "Cortesia").andExpect(status().isOk());

        String ended = end(client, " Pedido do cliente ")
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat((Map<String, Object>) JsonPath.read(ended, "$"))
                .containsOnlyKeys("until", "reason", "grantedAt", "endedAt", "endReason", "active")
                .containsEntry("endedAt", NOW)
                .containsEntry("endReason", "Pedido do cliente")
                .containsEntry("active", false);
        assertThat((String) JsonPath.read(lastEntitlement(client), "$.plusUntil"))
                .isEqualTo("2026-12-10T03:00:00Z");
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("PAID"));
        assertThat(audits(client))
                .contains(List.of(
                        admin,
                        "PLUS_COURTESY_ENDED",
                        NOW,
                        "until=2027-05-31;reason=Cortesia",
                        "endedAt=" + NOW + ";reason=Pedido do cliente"));
    }

    @Test
    void endingTheCourtesyWithoutThePaidPlusGoesBackToTheFreePlan() throws Exception {
        UUID client = client();
        grant(client, "2027-05-31", "Cortesia").andExpect(status().isOk());

        end(client, "Pedido do cliente").andExpect(status().isOk());

        // O Plus fora do vínculo termina agora: os consumidores ficam no grátis sem esperar outro evento.
        assertThat((String) JsonPath.read(lastEntitlement(client), "$.plusUntil"))
                .isEqualTo(NOW);
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("FREE"));
        String detail = detail(client);
        assertThat((String) JsonPath.read(detail, "$.client.plan")).isEqualTo("FREE");
        assertThat((Map<String, Object>) JsonPath.read(detail, "$.client.plusCourtesy"))
                .containsEntry("endedAt", NOW)
                .containsEntry("endReason", "Pedido do cliente")
                .containsEntry("active", false);
    }

    @Test
    void onlyACourtesyThatHoldsCanBeEnded() throws Exception {
        UUID never = client();
        UUID expired = client();
        // O último dia foi ontem: a cortesia terminou hoje à meia-noite de São Paulo.
        courtesy(expired, TODAY.minusDays(1), null);
        UUID ended = client();
        courtesy(ended, TODAY.plusDays(10), Instant.parse("2026-11-20T12:00:00Z"));
        // O último dia é hoje: ainda vale, e pode ser encerrada.
        UUID lastDay = client();
        courtesy(lastDay, TODAY, null);

        for (UUID client : List.of(never, expired, ended)) {
            end(client, "Encerrar")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.reason").value("PLUS_COURTESY_NOT_ACTIVE"));
            assertThat(audits(client)).as(client.toString()).isEmpty();
            assertThat(entitlementEvents(client)).as(client.toString()).isEmpty();
        }
        end(lastDay, "Encerrar").andExpect(status().isOk());
        // Quem nunca teve cortesia não recebe a chave no detalhe, nem nula.
        mvc.perform(get("/admin/accounts/" + never).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.client", not(hasKey("plusCourtesy"))));
    }

    // --- validações ---

    @Test
    void theDateGoesFromTodayToTwelveMonthsAhead() throws Exception {
        UUID client = client();

        grant(client, TODAY.minusDays(1).toString(), "Motivo")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("until"))
                .andExpect(jsonPath("$.errors[0].message").value("A data não pode ser passada."));
        grant(client, TODAY.plusMonths(12).plusDays(1).toString(), "Motivo")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("until"))
                .andExpect(
                        jsonPath("$.errors[0].message").value("A cortesia vale no máximo 12 meses a partir de hoje."));
        grantRaw(client, "{\"reason\": \"Motivo\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("until"))
                .andExpect(jsonPath("$.errors[0].message").value("Escolha até quando vale a cortesia."));
        assertThat(courtesyRows(client)).isZero();
        assertThat(audits(client)).isEmpty();
        assertThat(entitlementEvents(client)).isEmpty();

        // Os limites: hoje e 12 meses a partir de hoje.
        grant(client, TODAY.toString(), "Motivo").andExpect(status().isOk());
        grant(client, TODAY.plusMonths(12).toString(), "Motivo").andExpect(status().isOk());
    }

    @Test
    void theReasonIsRequiredWithUpToTwoHundredCharacters() throws Exception {
        UUID client = client();

        grantRaw(client, "{\"until\": \"2027-01-31\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"))
                .andExpect(jsonPath("$.errors[0].message").value("Escreva o motivo."));
        grant(client, "2027-01-31", "   ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"));
        grant(client, "2027-01-31", "a".repeat(201))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"))
                .andExpect(jsonPath("$.errors[0].message").value("O motivo tem no máximo 200 caracteres."));
        // Os dois campos recusados de uma vez.
        grantRaw(client, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors.length()").value(2));
        assertThat(courtesyRows(client)).isZero();
        assertThat(audits(client)).isEmpty();

        // 200 caracteres, contados sem os espaços das pontas.
        grant(client, "2027-01-31", " " + "a".repeat(200) + " ").andExpect(status().isOk());
        end(client, "  ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"));
        end(client, "b".repeat(201)).andExpect(status().isBadRequest());
        assertThat(audits(client)).hasSize(1);
        end(client, "b".repeat(200)).andExpect(status().isOk());
    }

    @Test
    void anAccountWithoutTheClientProfileGetsNoCourtesy() throws Exception {
        UUID professional = UUID.randomUUID();
        jdbc.sql("insert into professional (id, professional_type, name, invite_code, registered_at, updated_at)"
                        + " values (?, 'PERSONAL_TRAINER', 'Paulo', ?, now(), now())")
                .params(professional, inviteCode())
                .update();
        UUID unknown = UUID.randomUUID();
        // A conta que excluiu o lado cliente não tem mais o perfil.
        UUID deleted = client();
        transaction.executeWithoutResult(status -> erasure.erase(deleted, null, Instant.parse(NOW)));

        for (UUID account : List.of(professional, unknown, deleted)) {
            grant(account, "2027-01-31", "Motivo")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.reason").value("PROFILE_REQUIRED"));
            assertThat(courtesyRows(account)).as(account.toString()).isZero();
            assertThat(audits(account)).as(account.toString()).isEmpty();
            assertThat(entitlementEvents(account)).as(account.toString()).isEmpty();
        }
    }

    // --- exportação e exclusão ---

    @Test
    void theHolderExportsTheCourtesyWithTheReasons() throws Exception {
        UUID client = client();
        UUID without = client();
        grant(client, "2027-01-31", "Compensação").andExpect(status().isOk());

        // A cortesia que vale sai sem as chaves do encerramento, nem nulas.
        String active = mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat((Map<String, Object>) JsonPath.read(active, "$.plusCourtesy"))
                .containsOnlyKeys("until", "reason", "grantedAt")
                .containsEntry("until", "2027-01-31")
                .containsEntry("reason", "Compensação")
                .containsEntry("grantedAt", NOW);

        end(client, "Pedido do cliente").andExpect(status().isOk());

        String export = mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat((Map<String, Object>) JsonPath.read(export, "$.plusCourtesy"))
                .containsOnlyKeys("until", "reason", "grantedAt", "endedAt", "endReason")
                .containsEntry("until", "2027-01-31")
                .containsEntry("reason", "Compensação")
                .containsEntry("grantedAt", NOW)
                .containsEntry("endedAt", NOW)
                .containsEntry("endReason", "Pedido do cliente");
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + without))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(hasKey("plusCourtesy"))));
    }

    @Test
    void theAccountDeletionErasesTheCourtesy() throws Exception {
        UUID client = client();
        UUID other = client();
        grant(client, "2027-01-31", "Compensação").andExpect(status().isOk());
        grant(other, "2027-01-31", "Compensação").andExpect(status().isOk());

        transaction.executeWithoutResult(status -> erasure.erase(client, null, Instant.parse(NOW)));

        assertThat(courtesyRows(client)).isZero();
        assertThat(courtesyRows(other)).isOne();
        // A auditoria do admin fica, como registro do controlador (ADR-021, item 6).
        assertThat(audits(client)).hasSize(1);
    }

    // --- apoio ---

    private ResultActions grant(UUID account, String until, String reason) throws Exception {
        return grantRaw(account, grantBody(until, reason));
    }

    private ResultActions grantRaw(UUID account, String body) throws Exception {
        return mvc.perform(post("/admin/accounts/" + account + "/plus-courtesy")
                .header("Authorization", "Bearer admin-" + admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions end(UUID account, String reason) throws Exception {
        return mvc.perform(post("/admin/accounts/" + account + "/plus-courtesy/end")
                .header("Authorization", "Bearer admin-" + admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(endBody(reason)));
    }

    private static String grantBody(String until, String reason) {
        return "{\"until\": \"" + until + "\", \"reason\": \"" + reason + "\"}";
    }

    private static String endBody(String reason) {
        return "{\"reason\": \"" + reason + "\"}";
    }

    private String detail(UUID account) throws Exception {
        return mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    /** A auditoria da cortesia, sem as leituras do detalhe: admin, ação, instante, valor anterior ("-" se nulo) e novo. */
    private List<List<String>> audits(UUID account) {
        return jdbc.sql("""
                        select admin_id, action, acted_at, previous_value, new_value from admin_action_log
                         where target_id = :id and action like 'PLUS_COURTESY_%' order by id
                        """)
                .param("id", account)
                .query((row, index) -> List.of(
                        row.getString("admin_id"),
                        row.getString("action"),
                        row.getTimestamp("acted_at").toInstant().toString(),
                        row.getString("previous_value") == null ? "-" : row.getString("previous_value"),
                        row.getString("new_value")))
                .list();
    }

    private List<String> entitlementEvents(UUID client) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = :key and payload ->> 'clientId' = :client
                         order by sequence
                        """)
                .param("key", ENTITLEMENT)
                .param("client", client.toString())
                .query(String.class)
                .list();
    }

    private String lastEntitlement(UUID client) {
        List<String> events = entitlementEvents(client);
        assertThat(events).isNotEmpty();
        String last = events.getLast();
        assertThat(EventContracts.validate(EventContract.CLIENT_ENTITLEMENT_CHANGED_V1, last))
                .isEmpty();
        return last;
    }

    private int courtesyRows(UUID client) {
        return jdbc.sql("select count(*) from client_plus_courtesy where client_id = :id")
                .param("id", client)
                .query(Integer.class)
                .single();
    }

    private UUID client() {
        UUID account = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_profile (account_id, name, birth_date, gender, height_cm, goal, created_at,
                            updated_at)
                        values (:account, 'Cliente da cortesia', date '1990-11-24', 'FEMALE', 165, 'HEALTH',
                            now(), now())
                        """).param("account", account.toString()).update();
        return account;
    }

    private void paidPlus(UUID client, Instant paidUntil) {
        jdbc.sql("insert into client_paid_plus (client_id, paid_until, occurred_at) values (?, ?, ?)")
                .params(client, Timestamp.from(paidUntil), Timestamp.from(Instant.parse("2026-11-01T12:00:00Z")))
                .update();
    }

    private void courtesy(UUID client, LocalDate untilOn, Instant endedAt) {
        jdbc.sql("insert into client_plus_courtesy (client_id, until_on, reason, granted_at, ended_at, end_reason)"
                        + " values (?, ?, 'Antiga', ?, ?, ?)")
                .params(
                        client,
                        untilOn,
                        Timestamp.from(Instant.parse("2026-11-01T12:00:00Z")),
                        endedAt == null ? null : Timestamp.from(endedAt),
                        endedAt == null ? null : "Encerrada")
                .update();
    }

    private static String inviteCode() {
        String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        StringBuilder code = new StringBuilder();
        for (int index = 0; index < 8; index++) {
            code.append(alphabet.charAt(ThreadLocalRandom.current().nextInt(alphabet.length())));
        }
        return code.toString();
    }
}

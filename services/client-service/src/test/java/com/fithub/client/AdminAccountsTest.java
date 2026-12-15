package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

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

/**
 * Busca de contas e a parte do client-service no detalhe da conta do admin (DEV-0330, ADR-021): só o admin usa; a busca
 * é por e-mail exato ou trecho do nome, até 20 contas; o detalhe traz nome, e-mail, papéis, vínculos, o plano do cliente
 * e o último acesso, só com as chaves do contrato (nenhum dado de saúde nem do perfil além do nome); e toda conta vista,
 * na busca ou no detalhe, fica na auditoria do admin. O banco é compartilhado: cada teste usa um trecho de nome único.
 */
@Import(ClientApiFakes.class)
class AdminAccountsTest extends ServiceIntegrationTest {

    /** O relógio dos testes é fixo em 2026-11-23T12:00:00Z, que em São Paulo ainda é 23/11. */
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    private static final String NOW = "2026-11-23T12:00:00Z";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    private final String admin = UUID.randomUUID().toString();

    // --- acesso ---

    @Test
    void onlyTheAdminSearchesAndReadsAccounts() throws Exception {
        UUID account = UUID.fromString(profile("Ana " + token(), "2026-10-01T12:00:00Z"));

        mvc.perform(post("/admin/accounts/search")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("ana")))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/accounts/" + account)).andExpect(status().isUnauthorized());
        mvc.perform(post("/admin/accounts/search")
                        .header("Authorization", "Bearer personal-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body("ana")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isForbidden());

        assertThat(audits(account)).isEmpty();
    }

    // --- busca ---

    @Test
    void theSearchByEmailIsExactAndIgnoresCase() throws Exception {
        String token = token();
        String account = profile("Bia " + token, "2026-10-01T12:00:00Z");
        email(account, "Bia." + token + "@Teste.fithub");

        List<Map<String, Object>> found = search(("bia." + token + "@teste.FITHUB").toUpperCase());

        assertThat(found).hasSize(1);
        assertThat(found.getFirst())
                .containsOnlyKeys("id", "name", "email", "client")
                .containsEntry("id", account)
                .containsEntry("name", "Bia " + token)
                .containsEntry("email", "Bia." + token + "@Teste.fithub")
                .containsEntry("client", true);
        // Só o e-mail inteiro: um pedaço dele não acha a conta.
        assertThat(search(token + "@teste.fithub")).isEmpty();
    }

    @Test
    void theSearchByNameFindsClientsAndProfessionalsOnceInNameOrder() throws Exception {
        String token = token();
        // Em minúsculas, ainda vem antes de "Bruno": a ordem do nome não separa maiúsculas.
        String client = profile("ana " + token + " Souza", "2026-10-01T12:00:00Z");
        UUID professional = professional("Bruno " + token + " Lima", "PERSONAL_TRAINER");
        // A mesma conta é cliente e profissional, com o trecho nos dois nomes: aparece uma vez, com o nome do perfil.
        UUID both = professional("Carla " + token + " Profissional", "NUTRITIONIST");
        profile(both.toString(), "Carla " + token.toUpperCase(), "2026-10-01T12:00:00Z");

        List<Map<String, Object>> found = search(token.toLowerCase());

        assertThat(found)
                .extracting(account -> List.of(
                        account.get("id"),
                        account.get("name"),
                        account.get("client"),
                        String.valueOf(account.get("professionalType"))))
                .containsExactly(
                        List.of(client, "ana " + token + " Souza", true, "null"),
                        List.of(professional.toString(), "Bruno " + token + " Lima", false, "PERSONAL_TRAINER"),
                        List.of(both.toString(), "Carla " + token.toUpperCase(), true, "NUTRITIONIST"));
        assertThat(found.get(1)).containsOnlyKeys("id", "name", "client", "professionalType");
    }

    @Test
    void wildcardsInTheSearchAreLetters() throws Exception {
        String token = token();
        profile("Dani " + token, "2026-10-01T12:00:00Z");
        String withBackslash = profile("Fabi\\" + token, "2026-10-01T12:00:00Z");

        assertThat(search("%" + token)).isEmpty();
        assertThat(search("_" + token)).isEmpty();
        assertThat(search("i\\" + token))
                .extracting(account -> account.get("id"))
                .containsExactly(withBackslash);
    }

    @Test
    void theSearchReturnsAtMostTwentyAccountsAndAuditsEachOneShown() throws Exception {
        String token = token();
        for (int index = 0; index < 21; index++) {
            profile("Gabi " + token + " " + (char) ('a' + index), "2026-10-01T12:00:00Z");
        }

        List<Map<String, Object>> found = search(token);

        assertThat(found).hasSize(20);
        assertThat(found.getLast()).containsEntry("name", "Gabi " + token + " t");
        for (Map<String, Object> account : found) {
            assertThat(audits(UUID.fromString((String) account.get("id"))))
                    .containsExactly(List.of(admin, "ACCOUNT_FOUND", NOW));
        }
        assertThat(jdbc.sql("select count(*) from admin_action_log where admin_id = :admin")
                        .param("admin", admin)
                        .query(Long.class)
                        .single())
                .isEqualTo(20);
    }

    @Test
    void aTermTooShortTooLongOrEmptyIsRefused() throws Exception {
        String longEmail = "a".repeat(310) + "@teste.com";

        searching("{}").andExpect(status().isBadRequest());
        searching(body("")).andExpect(status().isBadRequest());
        searching(body(" a "))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("query"))
                .andExpect(jsonPath("$.errors[0].message")
                        .value("Digite o e-mail completo ou pelo menos 2 letras do nome."));
        searching(body("b" + longEmail)).andExpect(status().isBadRequest());
        // Os limites: 2 letras de nome e 320 caracteres de e-mail.
        searching(body(" " + token().substring(0, 2) + " ")).andExpect(status().isOk());
        searching(body(longEmail)).andExpect(status().isOk());
    }

    // --- detalhe ---

    @Test
    void theDetailOfAClientShowsTheLinksThePlanAndTheLastAccessWithoutHealthData() throws Exception {
        String token = token();
        String client = profile("Helena " + token, "2026-10-01T12:00:00Z");
        UUID clientId = UUID.fromString(client);
        email(client, token + "@teste.fithub");
        clientLastAccess(clientId, TODAY.minusDays(3));
        // O perfil de saúde existe, mas nada dele sai no detalhe.
        jdbc.sql("insert into client_health (account_id, conditions, notes, created_at, updated_at)"
                        + " values (?, ?, 'Nota de saúde', now(), now())")
                .params(client, new String[] {"DIABETES"})
                .update();
        UUID personal = professional("Paulo " + token, "PERSONAL_TRAINER");
        UUID nutritionist = professional("Nina " + token, "NUTRITIONIST");
        UUID former = professional("Fábio " + token, "PERSONAL_TRAINER");
        UUID active = link(clientId, personal, "PERSONAL_TRAINER", "2026-10-02T12:00:00Z", TODAY, null);
        UUID expired = link(clientId, nutritionist, "NUTRITIONIST", "2026-09-02T12:00:00Z", TODAY.minusDays(1), null);
        UUID ended = link(
                clientId,
                former,
                "PERSONAL_TRAINER",
                "2026-08-02T12:00:00Z",
                TODAY.plusDays(30),
                "2026-09-01T12:00:00Z");
        // O vínculo de outra pessoa não aparece.
        link(UUID.randomUUID(), personal, "PERSONAL_TRAINER", "2026-10-03T12:00:00Z", TODAY, null);

        String json = detail(clientId);

        assertThat((Map<String, Object>) JsonPath.read(json, "$"))
                .containsOnlyKeys("id", "name", "email", "client", "links")
                .containsEntry("id", client)
                .containsEntry("name", "Helena " + token)
                .containsEntry("email", token + "@teste.fithub");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.client"))
                .containsOnlyKeys("createdAt", "lastAccessOn", "plan", "plusReason")
                .containsEntry("createdAt", "2026-10-01T12:00:00Z")
                .containsEntry("lastAccessOn", TODAY.minusDays(3).toString())
                .containsEntry("plan", "PLUS")
                .containsEntry("plusReason", "LINKED");
        List<Map<String, Object>> links = JsonPath.read(json, "$.links");
        assertThat(links)
                .extracting(link -> List.of(
                        link.get("id"),
                        link.get("side"),
                        link.get("otherPartyId"),
                        link.get("otherPartyName"),
                        link.get("state")))
                .containsExactly(
                        List.of(active.toString(), "CLIENT", personal.toString(), "Paulo " + token, "ACTIVE"),
                        List.of(expired.toString(), "CLIENT", nutritionist.toString(), "Nina " + token, "EXPIRED"),
                        List.of(ended.toString(), "CLIENT", former.toString(), "Fábio " + token, "ENDED"));
        assertThat(links.getFirst())
                .containsOnlyKeys(
                        "id",
                        "side",
                        "otherPartyId",
                        "otherPartyName",
                        "professionalType",
                        "startedAt",
                        "followUpUntil",
                        "state")
                .containsEntry("professionalType", "PERSONAL_TRAINER")
                .containsEntry("startedAt", "2026-10-02T12:00:00Z")
                .containsEntry("followUpUntil", TODAY.toString());
        assertThat(links.getLast()).containsEntry("endedAt", "2026-09-01T12:00:00Z");
    }

    @Test
    void theDetailOfAProfessionalShowsTheClientsByTheProfileName() throws Exception {
        String token = token();
        UUID professional = professional("Igor " + token, "PERSONAL_TRAINER");
        professionalLastAccess(professional, TODAY);
        UUID client = UUID.fromString(profile("Joana " + token, "2026-10-01T12:00:00Z"));
        UUID withoutProfile = UUID.randomUUID();
        UUID first = link(client, professional, "PERSONAL_TRAINER", "2026-10-02T12:00:00Z", TODAY, null);
        UUID second = link(withoutProfile, professional, "PERSONAL_TRAINER", "2026-10-01T12:00:00Z", TODAY, null);

        String json = detail(professional);

        assertThat((Map<String, Object>) JsonPath.read(json, "$"))
                .containsOnlyKeys("id", "name", "professional", "links")
                .containsEntry("name", "Igor " + token);
        // Sem convite pendente, a lista dos convites (DEV-0364) vem vazia.
        assertThat((Map<String, Object>) JsonPath.read(json, "$.professional"))
                .containsOnlyKeys("type", "registeredAt", "lastAccessOn", "pendingInvitations")
                .containsEntry("pendingInvitations", List.of())
                .containsEntry("type", "PERSONAL_TRAINER")
                .containsEntry("registeredAt", "2026-09-01T12:00:00Z")
                .containsEntry("lastAccessOn", TODAY.toString());
        List<Map<String, Object>> links = JsonPath.read(json, "$.links");
        assertThat(links)
                .extracting(link -> List.of(link.get("id"), link.get("side"), link.get("otherPartyId")))
                .containsExactly(
                        List.of(first.toString(), "PROFESSIONAL", client.toString()),
                        List.of(second.toString(), "PROFESSIONAL", withoutProfile.toString()));
        assertThat(links.getFirst()).containsEntry("otherPartyName", "Joana " + token);
        assertThat(links.getLast()).doesNotContainKey("otherPartyName");
    }

    @Test
    void anAccountThatIsBothShowsBothSidesWithTheProfileName() throws Exception {
        String token = token();
        UUID account = professional("Kátia " + token + " Profissional", "NUTRITIONIST");
        profile(account.toString(), "Kátia " + token, "2026-10-01T12:00:00Z");

        String json = detail(account);

        assertThat((Map<String, Object>) JsonPath.read(json, "$"))
                .containsOnlyKeys("id", "name", "client", "professional", "links")
                .containsEntry("name", "Kátia " + token);
        // Sem vínculo e sem Plus pago, o cliente está no grátis; sem acesso registrado, a data não vem.
        assertThat((Map<String, Object>) JsonPath.read(json, "$.client"))
                .containsOnlyKeys("createdAt", "plan")
                .containsEntry("plan", "FREE");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.professional"))
                .containsOnlyKeys("type", "registeredAt", "pendingInvitations");
    }

    @Test
    void anAccountKnownOnlyByTheEmailHasTheDetailWithTheEmail() throws Exception {
        String account = UUID.randomUUID().toString();
        email(account, "so.email." + token() + "@teste.fithub");

        assertThat((Map<String, Object>) JsonPath.read(detail(UUID.fromString(account)), "$"))
                .containsOnlyKeys("id", "email", "links");
    }

    @Test
    void anUnknownAccountIsNotFoundAndNotAudited() throws Exception {
        UUID account = UUID.randomUUID();

        mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Conta não encontrada"));

        assertThat(audits(account)).isEmpty();
    }

    @Test
    void everyDetailReadIsAuditedWithTheAdminTheAccountAndTheMoment() throws Exception {
        UUID account = UUID.fromString(profile("Lia " + token(), "2026-10-01T12:00:00Z"));

        detail(account);
        detail(account);

        assertThat(audits(account))
                .containsExactly(List.of(admin, "ACCOUNT_VIEWED", NOW), List.of(admin, "ACCOUNT_VIEWED", NOW));
    }

    // --- apoio ---

    private ResultActions searching(String content) throws Exception {
        return mvc.perform(post("/admin/accounts/search")
                .header("Authorization", "Bearer admin-" + admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(content));
    }

    private List<Map<String, Object>> search(String query) throws Exception {
        return JsonPath.read(
                searching(body(query))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$");
    }

    private String detail(UUID account) throws Exception {
        return mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private static String body(String query) {
        return "{\"query\": \"" + query.replace("\\", "\\\\").replace("\"", "\\\"") + "\"}";
    }

    /** Um trecho de nome que nenhum outro teste usa: só letras, para não cair em id. */
    private static String token() {
        String alphabet = "bcdfghjklmnpqrstvwxz";
        StringBuilder token = new StringBuilder("Zq");
        for (int index = 0; index < 10; index++) {
            token.append(alphabet.charAt(ThreadLocalRandom.current().nextInt(alphabet.length())));
        }
        return token.toString();
    }

    private List<List<Object>> audits(UUID account) {
        return jdbc.sql("""
                        select admin_id, action, acted_at, previous_value, new_value from admin_action_log
                         where target_id = :id order by id
                        """)
                .param("id", account)
                .query((row, index) -> {
                    assertThat(row.getString("previous_value")).isNull();
                    assertThat(row.getString("new_value")).isNull();
                    return List.<Object>of(
                            row.getString("admin_id"),
                            row.getString("action"),
                            row.getTimestamp("acted_at").toInstant().toString());
                })
                .list();
    }

    private String profile(String name, String createdAt) {
        return profile(UUID.randomUUID().toString(), name, createdAt);
    }

    private String profile(String account, String name, String createdAt) {
        jdbc.sql("""
                        insert into client_profile (account_id, name, birth_date, gender, height_cm, goal, created_at,
                            updated_at)
                        values (:account, :name, date '1990-11-24', 'FEMALE', 165, 'HEALTH', :at, :at)
                        """)
                .param("account", account)
                .param("name", name)
                .param("at", Timestamp.from(Instant.parse(createdAt)))
                .update();
        return account;
    }

    private void email(String account, String email) {
        jdbc.sql("insert into account_email (account_id, email, updated_at) values (?, ?, now())")
                .params(UUID.fromString(account), email)
                .update();
    }

    private void clientLastAccess(UUID client, LocalDate on) {
        jdbc.sql("insert into client_last_access (client_id, last_access_on) values (?, ?)")
                .params(client, on)
                .update();
    }

    private void professionalLastAccess(UUID professional, LocalDate on) {
        jdbc.sql("insert into professional_last_access (professional_id, last_access_on) values (?, ?)")
                .params(professional, on)
                .update();
    }

    private UUID professional(String name, String type) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into professional (id, professional_type, name, invite_code, registered_at, updated_at)"
                        + " values (?, ?, ?, ?, ?, now())")
                .params(id, type, name, inviteCode(), Timestamp.from(Instant.parse("2026-09-01T12:00:00Z")))
                .update();
        return id;
    }

    private UUID link(
            UUID client, UUID professional, String type, String startedAt, LocalDate followUpUntil, String endedAt) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " ended_at, ended_by, follow_up_until, shares_training_history)"
                        + " values (?, ?, ?, ?, ?, ?, ?, ?, ?, false)")
                .params(
                        id,
                        client,
                        professional,
                        type,
                        endedAt == null ? "ACTIVE" : "ENDED",
                        Timestamp.from(Instant.parse(startedAt)),
                        endedAt == null ? null : Timestamp.from(Instant.parse(endedAt)),
                        endedAt == null ? null : "CLIENT",
                        followUpUntil)
                .update();
        return id;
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

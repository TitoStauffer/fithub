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
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * A lista filtrável de contas do admin (DEV-0354, ADR-021): só o admin lista; os filtros de tipo, plano e ativo; o plano
 * do cliente igual ao do detalhe (vínculo, 30 dias depois dele ou pago) e o do profissional pelo período pago
 * (DEV-0359); a ordem por criação, último acesso e fim do período pago; páginas de 50; só as chaves do contrato; e cada
 * página auditada com os filtros. O banco é compartilhado e a lista é de todas as contas: cada teste percorre todas as
 * páginas e confere só as contas que ele mesmo gravou.
 */
// O mesmo contexto do AdminAccountsTest (relógio e tokens), sem outro pool de conexões (pool-de-conexoes-por-contexto).
@Import(ClientApiFakes.class)
class AdminAccountListTest extends ServiceIntegrationTest {

    /** O relógio dos testes é fixo em 2026-11-23T12:00:00Z, que em São Paulo ainda é 23/11. */
    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    /** O primeiro dia da janela de ativos: hoje e os 29 dias anteriores. */
    private static final LocalDate ACTIVE_SINCE = LocalDate.of(2026, 10, 25);

    /** Agora - 30 dias: a cobertura do vínculo precisa terminar depois dele para dar o Plus. */
    private static final Instant AFTER_LINK_START = Instant.parse("2026-10-24T12:00:00Z");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    private final String admin = UUID.randomUUID().toString();

    // --- acesso ---

    @Test
    void onlyTheAdminListsAccounts() throws Exception {
        UUID personal = UUID.randomUUID();

        mvc.perform(post("/admin/accounts/list")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/admin/accounts/list")
                        .header("Authorization", "Bearer personal-" + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());

        assertThat(listings(personal.toString())).isEmpty();
    }

    // --- plano ---

    @Test
    void theClientPlanIsThePlanInForceAsInTheDetail() throws Exception {
        UUID free = client("Free", "2026-10-01T12:00:00Z");
        UUID linked = client("Linked", "2026-10-01T12:00:00Z");
        link(linked, TODAY, null);
        // O último dia de acompanhamento mais antigo que ainda dá o Plus: a cobertura termina em 25/10 à meia-noite de
        // São Paulo e os 30 dias, em 24/11 às 03:00 UTC, depois de agora.
        UUID lastCoveredDay = client("LastCoveredDay", "2026-10-01T12:00:00Z");
        link(lastCoveredDay, LocalDate.of(2026, 10, 24), null);
        // Um dia antes: os 30 dias terminaram hoje às 03:00 UTC.
        UUID coverageOver = client("CoverageOver", "2026-10-01T12:00:00Z");
        link(coverageOver, LocalDate.of(2026, 10, 23), null);
        // Encerrado um segundo depois de agora - 30 dias, com o acompanhamento ainda longe do fim: ainda é Plus.
        UUID endedRecently = client("EndedRecently", "2026-10-01T12:00:00Z");
        link(endedRecently, TODAY.plusDays(30), AFTER_LINK_START.plusSeconds(1));
        // Encerrado exatamente em agora - 30 dias: os 30 dias terminam agora, e o Plus não vale mais.
        UUID endedAtTheLimit = client("EndedAtTheLimit", "2026-10-01T12:00:00Z");
        link(endedAtTheLimit, TODAY.plusDays(30), AFTER_LINK_START);
        UUID paid = client("Paid", "2026-10-01T12:00:00Z");
        paidPlus(paid, NOW.plusSeconds(1));
        UUID paidUntilNow = client("PaidUntilNow", "2026-10-01T12:00:00Z");
        paidPlus(paidUntilNow, NOW);
        // O vínculo e o Plus pago de outra conta, que não está na lista dos clientes, não dão o Plus a ninguém.
        UUID stranger = UUID.randomUUID();
        link(stranger, TODAY, null);
        paidPlus(stranger, NOW.plusSeconds(3600));
        List<UUID> clients =
                List.of(free, linked, lastCoveredDay, coverageOver, endedRecently, endedAtTheLimit, paid, paidUntilNow);

        Map<String, Map<String, Object>> listed = listAll("\"type\": \"CLIENT\"");

        Map<UUID, String> expected = new LinkedHashMap<>();
        expected.put(free, "FREE");
        expected.put(linked, "PLUS");
        expected.put(lastCoveredDay, "PLUS");
        expected.put(coverageOver, "FREE");
        expected.put(endedRecently, "PLUS");
        expected.put(endedAtTheLimit, "FREE");
        expected.put(paid, "PLUS");
        expected.put(paidUntilNow, "FREE");
        for (UUID client : clients) {
            Map<String, Object> account = listed.get(client.toString());
            assertThat(account).as(client.toString()).containsOnlyKeys("id", "name", "createdAt", "client");
            assertThat((Map<String, Object>) account.get("client"))
                    .as(client.toString())
                    .containsExactly(Map.entry("plan", expected.get(client)));
            // O mesmo plano que o detalhe da conta mostra (ClientEntitlement.planAt).
            assertThat((String) JsonPath.read(detail(client), "$.client.plan"))
                    .as(client.toString())
                    .isEqualTo(expected.get(client));
        }
        assertThat(ours(listAll("\"type\": \"CLIENT\", \"plan\": \"PLUS\""), clients))
                .containsExactlyInAnyOrder(linked, lastCoveredDay, endedRecently, paid);
        assertThat(ours(listAll("\"type\": \"CLIENT\", \"plan\": \"FREE\""), clients))
                .containsExactlyInAnyOrder(free, coverageOver, endedAtTheLimit, paidUntilNow);
    }

    // O Plus de cortesia do admin (DEV-0333): vale até o último dia, em São Paulo, se não foi encerrado até agora.
    @Test
    void theCourtesyIsPlusWhileItHoldsAsInTheDetail() throws Exception {
        UUID lastDay = client("CourtesyLastDay", "2026-10-01T12:00:00Z");
        courtesy(lastDay, TODAY, null);
        UUID dayOver = client("CourtesyDayOver", "2026-10-01T12:00:00Z");
        courtesy(dayOver, TODAY.minusDays(1), null);
        UUID endedNow = client("CourtesyEndedNow", "2026-10-01T12:00:00Z");
        courtesy(endedNow, TODAY.plusDays(30), NOW);
        UUID endsLater = client("CourtesyEndsLater", "2026-10-01T12:00:00Z");
        courtesy(endsLater, TODAY.plusDays(30), NOW.plusSeconds(1));
        // A cortesia de outra conta, que não está na lista dos clientes, não dá o Plus a ninguém.
        courtesy(UUID.randomUUID(), TODAY.plusDays(30), null);
        List<UUID> clients = List.of(lastDay, dayOver, endedNow, endsLater);

        Map<String, Map<String, Object>> listed = listAll("\"type\": \"CLIENT\"");

        Map<UUID, String> expected = Map.of(lastDay, "PLUS", dayOver, "FREE", endedNow, "FREE", endsLater, "PLUS");
        for (UUID client : clients) {
            assertThat((Map<String, Object>) listed.get(client.toString()).get("client"))
                    .as(client.toString())
                    .containsExactly(Map.entry("plan", expected.get(client)));
            assertThat((String) JsonPath.read(detail(client), "$.client.plan"))
                    .as(client.toString())
                    .isEqualTo(expected.get(client));
        }
        assertThat(ours(listAll("\"plan\": \"PLUS\""), clients)).containsExactlyInAnyOrder(lastDay, endsLater);
    }

    @Test
    void theProfessionalPlanIsPaidWhileThePaidPeriodLasts() throws Exception {
        UUID paid = professional("Paid", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        paidPlan(paid, NOW.plusSeconds(1));
        UUID paidUntilNow = professional("PaidUntilNow", "NUTRITIONIST", "2026-09-01T12:00:00Z");
        paidPlan(paidUntilNow, NOW);
        // O evento do Início, sem período pago.
        UUID start = professional("Start", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        paidPlan(start, null);
        UUID withoutProjection = professional("WithoutProjection", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        // O plano pago de quem não é profissional nem cliente não aparece.
        paidPlan(UUID.randomUUID(), NOW.plusSeconds(3600));
        List<UUID> professionals = List.of(paid, paidUntilNow, start, withoutProjection);

        Map<String, Map<String, Object>> listed = listAll("\"type\": \"PROFESSIONAL\"");

        assertThat(listed.get(paid.toString()))
                .containsOnlyKeys("id", "name", "createdAt", "professional")
                .containsEntry("professional", Map.of("type", "PERSONAL_TRAINER", "paid", true));
        assertThat(listed.get(paidUntilNow.toString()))
                .containsEntry("professional", Map.of("type", "NUTRITIONIST", "paid", false));
        assertThat(listed.get(start.toString()))
                .containsEntry("professional", Map.of("type", "PERSONAL_TRAINER", "paid", false));
        assertThat(listed.get(withoutProjection.toString()))
                .containsEntry("professional", Map.of("type", "PERSONAL_TRAINER", "paid", false));
        assertThat(ours(listAll("\"plan\": \"PAID\""), professionals)).containsExactly(paid);
        assertThat(ours(listAll("\"type\": \"PROFESSIONAL\", \"plan\": \"FREE\""), professionals))
                .containsExactlyInAnyOrder(paidUntilNow, start, withoutProjection);
    }

    @Test
    void theTypeAndThePlanFilterTheSideOfTheAccount() throws Exception {
        UUID plusClient = client("PlusClient", "2026-10-01T12:00:00Z");
        paidPlus(plusClient, NOW.plusSeconds(3600));
        UUID freeClient = client("FreeClient", "2026-10-01T12:00:00Z");
        UUID paidProfessional = professional("PaidProfessional", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        paidPlan(paidProfessional, NOW.plusSeconds(3600));
        UUID freeProfessional = professional("FreeProfessional", "NUTRITIONIST", "2026-09-01T12:00:00Z");
        // A mesma conta é cliente no grátis e profissional no plano pago.
        UUID both = professional("Both", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        client(both, "Both", "2026-10-01T12:00:00Z");
        paidPlan(both, NOW.plusSeconds(3600));
        // O AssinaturaAlterada pode chegar antes do cadastro de profissional (DEV-0359): sem o cadastro, a conta é só
        // cliente, e o plano pago não vale para ela.
        UUID earlyPaidPlan = client("EarlyPaidPlan", "2026-10-01T12:00:00Z");
        paidPlan(earlyPaidPlan, NOW.plusSeconds(3600));
        List<UUID> accounts = List.of(plusClient, freeClient, paidProfessional, freeProfessional, both, earlyPaidPlan);

        assertThat(ours(listAll(""), accounts)).containsExactlyInAnyOrderElementsOf(accounts);
        assertThat(ours(listAll("\"type\": \"CLIENT\""), accounts))
                .containsExactlyInAnyOrder(plusClient, freeClient, both, earlyPaidPlan);
        assertThat(ours(listAll("\"type\": \"PROFESSIONAL\""), accounts))
                .containsExactlyInAnyOrder(paidProfessional, freeProfessional, both);
        assertThat(ours(listAll("\"plan\": \"PLUS\""), accounts)).containsExactly(plusClient);
        assertThat(ours(listAll("\"plan\": \"PAID\""), accounts)).containsExactlyInAnyOrder(paidProfessional, both);
        // Com o tipo, o plano daquele lado: a conta é cliente no grátis.
        assertThat(ours(listAll("\"type\": \"CLIENT\", \"plan\": \"FREE\""), accounts))
                .containsExactlyInAnyOrder(freeClient, both, earlyPaidPlan);
        // Sem o tipo, grátis é a conta sem o Plus e sem o plano pago.
        assertThat(ours(listAll("\"plan\": \"FREE\""), accounts))
                .containsExactlyInAnyOrder(freeClient, freeProfessional, earlyPaidPlan);
        assertThat(ours(listAll("\"type\": \"PROFESSIONAL\", \"plan\": \"PLUS\""), accounts))
                .isEmpty();
    }

    // --- ativo ---

    @Test
    void anActiveAccountAccessedTodayOrInThePrevious29Days() throws Exception {
        UUID firstDay = client("FirstDay", "2026-10-01T12:00:00Z");
        clientLastAccess(firstDay, ACTIVE_SINCE);
        UUID dayBefore = client("DayBefore", "2026-10-01T12:00:00Z");
        clientLastAccess(dayBefore, ACTIVE_SINCE.minusDays(1));
        UUID never = client("Never", "2026-10-01T12:00:00Z");
        UUID professional = professional("Professional", "NUTRITIONIST", "2026-09-01T12:00:00Z");
        professionalLastAccess(professional, TODAY);
        // A conta que é as duas coisas é ativa pelo acesso mais recente, de qualquer lado.
        UUID both = professional("Both", "PERSONAL_TRAINER", "2026-09-01T12:00:00Z");
        client(both, "Both", "2026-10-01T12:00:00Z");
        clientLastAccess(both, ACTIVE_SINCE.minusDays(10));
        professionalLastAccess(both, TODAY.minusDays(1));
        List<UUID> accounts = List.of(firstDay, dayBefore, never, professional, both);

        Map<String, Map<String, Object>> active = listAll("\"active\": true");

        assertThat(ours(active, accounts)).containsExactlyInAnyOrder(firstDay, professional, both);
        assertThat(ours(listAll("\"active\": false"), accounts)).containsExactlyInAnyOrder(dayBefore, never);
        assertThat(active.get(firstDay.toString())).containsEntry("lastAccessOn", ACTIVE_SINCE.toString());
        assertThat(active.get(both.toString()))
                .containsEntry("lastAccessOn", TODAY.minusDays(1).toString());
        assertThat(listAll("\"active\": false").get(never.toString())).doesNotContainKey("lastAccessOn");
        assertThat(ours(listAll("\"type\": \"CLIENT\", \"active\": true"), accounts))
                .containsExactlyInAnyOrder(firstDay, both);
    }

    // --- ordem ---

    @Test
    void theListIsSortedByCreationLastAccessOrPaidUntil() throws Exception {
        UUID first = client("First", "2026-11-01T12:00:00Z");
        clientLastAccess(first, LocalDate.of(2026, 11, 20));
        paidPlus(first, Instant.parse("2026-12-10T03:00:00Z"));
        UUID second = client("Second", "2026-11-02T12:00:00Z");
        // A conta que é as duas coisas: criada no lado mais antigo, acessada no mais recente, cobrada no mais próximo.
        UUID both = professional("Both", "PERSONAL_TRAINER", "2026-10-31T12:00:00Z");
        client(both, "Both", "2026-11-03T12:00:00Z");
        clientLastAccess(both, LocalDate.of(2026, 11, 10));
        professionalLastAccess(both, LocalDate.of(2026, 11, 22));
        paidPlus(both, Instant.parse("2027-01-01T03:00:00Z"));
        paidPlan(both, Instant.parse("2026-12-05T03:00:00Z"));
        List<UUID> accounts = List.of(first, second, both);

        assertThat(ours(listAll("\"sort\": \"CREATED_AT\""), accounts)).containsExactly(second, first, both);
        // Sem a ordem, vale a da criação.
        assertThat(ours(listAll(""), accounts)).containsExactly(second, first, both);
        assertThat(ours(listAll("\"sort\": \"LAST_ACCESS\""), accounts)).containsExactly(both, first, second);
        assertThat(ours(listAll("\"sort\": \"PAID_UNTIL\""), accounts)).containsExactly(both, first, second);
        assertThat(listAll("").get(both.toString())).containsEntry("createdAt", "2026-10-31T12:00:00Z");
    }

    // --- páginas ---

    @Test
    void thePagesHaveAtMostFiftyAccountsAndCoverEachAccountOnce() throws Exception {
        List<UUID> accounts = new ArrayList<>();
        for (int index = 0; index < 51; index++) {
            accounts.add(client("Page" + index, "2026-10-01T12:00:00Z"));
        }

        Map<String, Object> firstPage = JsonPath.read(page("", 0), "$");
        assertThat(firstPage).containsOnlyKeys("accounts", "page", "pageSize", "hasNext");
        assertThat(firstPage)
                .containsEntry("page", 0)
                .containsEntry("pageSize", 50)
                .containsEntry("hasNext", true);
        assertThat((List<Object>) firstPage.get("accounts")).hasSize(50);

        List<String> seen = new ArrayList<>();
        boolean hasNext = true;
        for (int number = 0; hasNext; number++) {
            String json = page("", number);
            List<Map<String, Object>> pageAccounts = JsonPath.read(json, "$.accounts");
            hasNext = JsonPath.read(json, "$.hasNext");
            assertThat((Integer) JsonPath.read(json, "$.page")).isEqualTo(number);
            assertThat(pageAccounts).hasSizeLessThanOrEqualTo(50);
            if (hasNext) {
                assertThat(pageAccounts).hasSize(50);
            }
            pageAccounts.forEach(account -> seen.add((String) account.get("id")));
            // Uma página repetida pararia aqui, em vez de andar para sempre.
            assertThat(seen).doesNotHaveDuplicates();
        }
        assertThat(seen).doesNotHaveDuplicates();
        assertThat(seen).containsAll(accounts.stream().map(UUID::toString).toList());
    }

    @Test
    void withoutThePageTheFirstPageIsListed() throws Exception {
        listing("{}").andExpect(status().isOk()).andExpect(jsonPath("$.page").value(0));
    }

    @Test
    void aNegativePageOrAnUnknownFilterIsRefused() throws Exception {
        listing("{\"page\": -1}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("page"))
                .andExpect(jsonPath("$.errors[0].message").value("A página começa em 0."));
        listing("{\"plan\": \"GOLD\"}").andExpect(status().isBadRequest());

        assertThat(listings(admin)).isEmpty();
    }

    // --- formato e auditoria ---

    @Test
    void eachListedAccountHasOnlyTheContractKeysWithoutHealthData() throws Exception {
        UUID both = professional("Contract", "NUTRITIONIST", "2026-09-01T12:00:00Z");
        client(both, "Contract", "2026-10-01T12:00:00Z");
        email(both, "contract." + both + "@teste.fithub");
        clientLastAccess(both, TODAY);
        // O perfil de saúde existe, mas nada dele sai na lista.
        jdbc.sql("insert into client_health (account_id, conditions, notes, created_at, updated_at)"
                        + " values (?, ?, 'Nota de saúde', now(), now())")
                .params(both.toString(), new String[] {"DIABETES"})
                .update();

        // Outra conta, sem e-mail guardado: o e-mail de uma conta não vai para a outra.
        UUID withoutEmail = client("WithoutEmail", "2026-10-01T12:00:00Z");

        Map<String, Map<String, Object>> listed = listAll("");
        Map<String, Object> account = listed.get(both.toString());

        assertThat(listed.get(withoutEmail.toString())).doesNotContainKey("email");

        assertThat(account)
                .containsOnlyKeys("id", "name", "email", "createdAt", "lastAccessOn", "client", "professional")
                .containsEntry("name", "Contract " + both)
                .containsEntry("email", "contract." + both + "@teste.fithub")
                .containsEntry("createdAt", "2026-09-01T12:00:00Z")
                .containsEntry("lastAccessOn", TODAY.toString())
                .containsEntry("client", Map.of("plan", "FREE"))
                .containsEntry("professional", Map.of("type", "NUTRITIONIST", "paid", false));
    }

    @Test
    void eachPageIsAuditedWithTheFiltersAndEachAccountShown() throws Exception {
        UUID account = client("Audited", "2026-10-01T12:00:00Z");
        // Uma página além do fim: auditada com os filtros, sem conta mostrada.
        page("\"type\": \"CLIENT\", \"plan\": \"PLUS\", \"active\": true, \"sort\": \"LAST_ACCESS\"", 100000);

        Map<String, Map<String, Object>> listed = listAll("");

        // O id da auditoria é UUIDv7 com o relógio fixo dos testes: a ordem entre as linhas do mesmo instante não vale.
        List<List<Object>> pages = listings(admin);
        List<String> expected =
                new ArrayList<>(List.of("type=CLIENT;plan=PLUS;active=true;sort=LAST_ACCESS;page=100000"));
        IntStream.range(0, pages.size() - 1)
                .mapToObj(number -> "type=null;plan=null;active=null;sort=CREATED_AT;page=" + number)
                .forEach(expected::add);
        assertThat(pages)
                .hasSizeGreaterThan(1)
                .allSatisfy(
                        page -> assertThat(page.subList(0, 2)).isEqualTo(List.of("ACCOUNTS_LISTED", NOW.toString())));
        assertThat(pages).extracting(page -> page.get(2)).containsExactlyInAnyOrderElementsOf(expected);
        // Cada conta mostrada, uma vez, com o admin e o instante; o nome e o e-mail não vão para a auditoria.
        List<String> shown = jdbc.sql("""
                        select target_id, acted_at, previous_value, new_value from admin_action_log
                         where admin_id = :admin and action = 'ACCOUNT_LISTED'
                        """)
                .param("admin", admin)
                .query((row, index) -> {
                    assertThat(row.getTimestamp("acted_at").toInstant()).isEqualTo(NOW);
                    assertThat(row.getString("previous_value")).isNull();
                    assertThat(row.getString("new_value")).isNull();
                    return row.getString("target_id");
                })
                .list();
        assertThat(shown).containsExactlyInAnyOrderElementsOf(listed.keySet()).contains(account.toString());
    }

    // --- apoio ---

    private ResultActions listing(String content) throws Exception {
        return mvc.perform(post("/admin/accounts/list")
                .header("Authorization", "Bearer admin-" + admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(content));
    }

    /** Uma página com os filtros dados ({@code "type": "CLIENT", ...}, sem as chaves). */
    private String page(String filters, int number) throws Exception {
        String content = "{" + filters + (filters.isEmpty() ? "" : ", ") + "\"page\": " + number + "}";
        return listing(content)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    /** Todas as páginas, na ordem da lista, pelo id. */
    private Map<String, Map<String, Object>> listAll(String filters) throws Exception {
        Map<String, Map<String, Object>> accounts = new LinkedHashMap<>();
        boolean hasNext = true;
        for (int number = 0; hasNext; number++) {
            String json = page(filters, number);
            List<Map<String, Object>> found = JsonPath.read(json, "$.accounts");
            for (Map<String, Object> account : found) {
                // Conta repetida entre as páginas falha na hora, em vez de andar para sempre.
                assertThat(accounts.put((String) account.get("id"), account)).isNull();
            }
            hasNext = JsonPath.read(json, "$.hasNext");
        }
        return accounts;
    }

    /** As contas do próprio teste que aparecem na lista, na ordem dela. */
    private static List<UUID> ours(Map<String, Map<String, Object>> listed, List<UUID> accounts) {
        Set<String> mine = new HashSet<>(accounts.stream().map(UUID::toString).toList());
        return listed.keySet().stream()
                .filter(mine::contains)
                .map(UUID::fromString)
                .toList();
    }

    private String detail(UUID account) throws Exception {
        return mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    /** As páginas da lista auditadas para o admin: ação, instante e o valor novo, sem alvo nem valor anterior. */
    private List<List<Object>> listings(String adminId) {
        return jdbc.sql("""
                        select action, acted_at, target_id, previous_value, new_value from admin_action_log
                         where admin_id = :admin and action = 'ACCOUNTS_LISTED'
                        """)
                .param("admin", adminId)
                .query((row, index) -> {
                    assertThat(row.getString("target_id")).isNull();
                    assertThat(row.getString("previous_value")).isNull();
                    return List.<Object>of(
                            row.getString("action"),
                            row.getTimestamp("acted_at").toInstant().toString(),
                            row.getString("new_value"));
                })
                .list();
    }

    private UUID client(String name, String createdAt) {
        return client(UUID.randomUUID(), name, createdAt);
    }

    private UUID client(UUID account, String name, String createdAt) {
        jdbc.sql("""
                        insert into client_profile (account_id, name, birth_date, gender, height_cm, goal, created_at,
                            updated_at)
                        values (:account, :name, date '1990-11-24', 'FEMALE', 165, 'HEALTH', :at, :at)
                        """)
                .param("account", account.toString())
                .param("name", name + " " + account)
                .param("at", Timestamp.from(Instant.parse(createdAt)))
                .update();
        return account;
    }

    private UUID professional(String name, String type, String registeredAt) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into professional (id, professional_type, name, invite_code, registered_at, updated_at)"
                        + " values (?, ?, ?, ?, ?, now())")
                .params(id, type, name + " " + id, inviteCode(), Timestamp.from(Instant.parse(registeredAt)))
                .update();
        return id;
    }

    private void email(UUID account, String email) {
        jdbc.sql("insert into account_email (account_id, email, updated_at) values (?, ?, now())")
                .params(account, email)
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

    private void paidPlus(UUID client, Instant paidUntil) {
        jdbc.sql("insert into client_paid_plus (client_id, paid_until, occurred_at) values (?, ?, ?)")
                .params(client, Timestamp.from(paidUntil), Timestamp.from(NOW))
                .update();
    }

    private void courtesy(UUID client, LocalDate untilOn, Instant endedAt) {
        jdbc.sql("insert into client_plus_courtesy (client_id, until_on, reason, granted_at, ended_at, end_reason)"
                        + " values (?, ?, 'Cortesia', ?, ?, ?)")
                .params(
                        client,
                        untilOn,
                        Timestamp.from(NOW.minusSeconds(86_400)),
                        endedAt == null ? null : Timestamp.from(endedAt),
                        endedAt == null ? null : "Encerrada")
                .update();
    }

    private void paidPlan(UUID professional, Instant paidUntil) {
        jdbc.sql("insert into professional_paid_plan (professional_id, paid_until, occurred_at) values (?, ?, ?)")
                .params(professional, paidUntil == null ? null : Timestamp.from(paidUntil), Timestamp.from(NOW))
                .update();
    }

    /** Um vínculo com um profissional novo: ativo, ou encerrado em {@code endedAt}. */
    private void link(UUID client, LocalDate followUpUntil, Instant endedAt) {
        UUID professional = professional("LinkedTo", "PERSONAL_TRAINER", "2026-08-01T12:00:00Z");
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " ended_at, ended_by, follow_up_until, shares_training_history)"
                        + " values (?, ?, ?, 'PERSONAL_TRAINER', ?, ?, ?, ?, ?, false)")
                .params(
                        UUID.randomUUID(),
                        client,
                        professional,
                        endedAt == null ? "ACTIVE" : "ENDED",
                        Timestamp.from(Instant.parse("2026-08-02T12:00:00Z")),
                        endedAt == null ? null : Timestamp.from(endedAt),
                        endedAt == null ? null : "CLIENT",
                        followUpUntil)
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

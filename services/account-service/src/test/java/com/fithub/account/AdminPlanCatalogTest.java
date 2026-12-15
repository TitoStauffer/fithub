package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.application.EditPlanCatalog;
import com.fithub.account.application.RepublishPlanLimits;
import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionOperations;

/**
 * O catálogo dos planos editável pelo admin (DEV-0331, FR-77): só o admin lê e troca; a troca vale sem reiniciar, para
 * as regras do account-service e para os outros serviços, pelo {@code AssinaturaAlterada} republicado; um catálogo
 * incoerente é recusado com o campo e a mensagem do {@code PlanCatalog}; e cada troca fica auditada, com o valor de
 * antes e o novo. O catálogo é do banco dividido com as outras classes: cada teste devolve o de antes no fim.
 */
// O mesmo contexto do AdminMetricsTest (relógio e tokens), para não abrir outro pool de conexões no banco de teste
// (aprendizado pool-de-conexoes-por-contexto).
@ContextConfiguration(classes = {AccountServiceApplication.class, AdminMetricsTest.Fakes.class})
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class AdminPlanCatalogTest extends ServiceIntegrationTest {

    /** O relógio do AdminMetricsTest.Fakes. */
    private static final Instant NOW = Instant.parse("2026-12-01T02:00:00Z");

    /** O catálogo da configuração de teste, a mesma da produção. */
    private static final String CONFIGURED = "START=0.00/3;PROFESSIONAL=49.90/15;UNLIMITED=99.90/unlimited;";

    private static final String CONFIGURED_JSON = """
            {"start": {"price": 0, "maxActiveClients": 3},
             "professional": {"price": 49.90, "maxActiveClients": 15},
             "unlimited": {"price": 99.90, "maxActiveClients": null}}
            """;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    PlanCatalogRepository catalogs;

    @Autowired
    RepublishPlanLimits republishPlanLimits;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    AdminAudit audit;

    @Autowired
    SubscriptionRepository subscriptions;

    @Autowired
    Clock clock;

    private PlanCatalog before;

    @BeforeEach
    void rememberTheCatalog() {
        before = catalogs.current();
    }

    @AfterEach
    void restoreTheCatalog() {
        transaction.executeWithoutResult(status -> catalogs.replace(before));
        republishPlanLimits.republishIfChanged();
    }

    private ResultActions change(String admin, String json) throws Exception {
        return mvc.perform(put("/admin/plan-catalog")
                .header("Authorization", "Bearer admin-" + admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private List<Map<String, Object>> audits(String admin) {
        return jdbc.sql("""
                        select action, target_id, previous_value, new_value, acted_at from admin_action_log
                         where admin_id = :admin order by id
                        """).param("admin", admin).query().listOfRows();
    }

    private List<String> subscriptionEvents(UUID professional) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = :id
                         order by sequence
                        """)
                .param("id", professional.toString())
                .query(String.class)
                .list();
    }

    /** Um profissional no Profissional pago até depois do relógio, sem o registro conferido. */
    private UUID paidProfessional() {
        UUID id = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        Timestamp created = Timestamp.from(NOW.minusSeconds(86_400));
        jdbc.sql("insert into organization (id, owner_account_id, created_at) values (?, ?, ?)")
                .params(organization, id.toString(), created)
                .update();
        jdbc.sql("insert into professional (id, account_id, type, council, registration_number, registration_category,"
                        + " registration_state, situation, organization_id, role_status, created_at, name)"
                        + " values (?, ?, 'PERSONAL', 'CREF', '123', 'G', 'SP', 'DECLARED', ?, 'ASSIGNED', ?,"
                        + " 'Profissional de teste')")
                .params(id, id.toString(), organization, created)
                .update();
        jdbc.sql("insert into subscription (professional_id, plan, paid_until, created_at)"
                        + " values (?, 'PROFESSIONAL', ?, ?)")
                .params(id, Timestamp.from(NOW.plusSeconds(20 * 86_400)), created)
                .update();
        return id;
    }

    @Test
    void onlyTheAdminReadsAndChangesTheCatalog() throws Exception {
        String account = UUID.randomUUID().toString();

        mvc.perform(get("/admin/plan-catalog")).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/plan-catalog").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isForbidden());
        mvc.perform(put("/admin/plan-catalog")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(CONFIGURED_JSON.replace("49.90", "59.90")))
                .andExpect(status().isForbidden());

        assertThat(catalogs.current().describe()).isEqualTo(CONFIGURED);
        assertThat(audits(account)).isEmpty();
    }

    // Na primeira subida, o catálogo veio da configuração; a resposta só tem números, o aviso do preço e o histórico.
    @Test
    void theCatalogStartsFromTheConfigurationAndTheResponseCarriesOnlyNumbers() throws Exception {
        String json = mvc.perform(
                        get("/admin/plan-catalog").header("Authorization", "Bearer admin-" + UUID.randomUUID()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plans.start.price").value(0))
                .andExpect(jsonPath("$.plans.start.maxActiveClients").value(3))
                .andExpect(jsonPath("$.plans.professional.price").value(49.90))
                .andExpect(jsonPath("$.plans.professional.maxActiveClients").value(15))
                .andExpect(jsonPath("$.plans.unlimited.price").value(99.90))
                .andExpect(jsonPath("$.plans.unlimited.maxActiveClients").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.priceChange").value("NEXT_CHARGE"))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat((Map<String, Object>) JsonPath.read(json, "$")).containsOnlyKeys("plans", "priceChange", "changes");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.plans"))
                .containsOnlyKeys("start", "professional", "unlimited");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.plans.unlimited"))
                .containsOnlyKeys("price", "maxActiveClients");
    }

    @Test
    void theFirstReadOfAnEmptyCatalogSeedsItWithTheConfiguration() {
        transaction.executeWithoutResult(status -> {
            jdbc.sql("delete from plan_catalog").update();

            assertThat(catalogs.current().describe()).isEqualTo(CONFIGURED);
            assertThat(jdbc.sql("select count(*) from plan_catalog")
                            .query(Integer.class)
                            .single())
                    .isEqualTo(3);
            // Nada sai desta transação: o catálogo das outras classes fica como estava.
            status.setRollbackOnly();
        });
    }

    // A troca vale na hora para as regras do account-service e chega aos outros serviços pelo evento de sempre.
    @Test
    void aChangeTakesEffectWithoutRestartIsAuditedAndRepublishesTheLimits() throws Exception {
        UUID professional = paidProfessional();
        String admin = UUID.randomUUID().toString();
        int eventsBefore = subscriptionEvents(professional).size();

        // Limites iguais entre planos vizinhos são aceitos.
        change(admin, """
                        {"start": {"price": 0, "maxActiveClients": 5},
                         "professional": {"price": 59.9, "maxActiveClients": 20},
                         "unlimited": {"price": 109.90, "maxActiveClients": 20}}
                        """)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plans.start.maxActiveClients").value(5))
                .andExpect(jsonPath("$.plans.professional.price").value(59.90))
                .andExpect(jsonPath("$.plans.unlimited.maxActiveClients").value(20))
                .andExpect(jsonPath("$.priceChange").value("NEXT_CHARGE"));

        String changed = "START=0.00/5;PROFESSIONAL=59.90/20;UNLIMITED=109.90/20;";
        assertThat(catalogs.current().describe()).isEqualTo(changed);
        // A regra do account-service lê o catálogo novo: a assinatura do profissional já mostra os números novos.
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + professional))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.maxActiveClients").value(20))
                .andExpect(jsonPath("$.plans[1].price").value(59.90))
                .andExpect(jsonPath("$.plans[2].maxActiveClients").value(20));

        List<String> events = subscriptionEvents(professional);
        assertThat(events).hasSize(eventsBefore + 1);
        String republished = events.getLast();
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, republished))
                .isEmpty();
        assertThat((Integer) JsonPath.read(republished, "$.maxActiveClients")).isEqualTo(20);
        assertThat(jdbc.sql("select fingerprint from plan_catalog_state")
                        .query(String.class)
                        .single())
                .isEqualTo("START=5;PROFESSIONAL=20;UNLIMITED=20;");

        List<Map<String, Object>> audits = audits(admin);
        assertThat(audits).hasSize(1);
        assertThat(audits.getFirst())
                .containsEntry("action", "PLAN_CATALOG_CHANGED")
                .containsEntry("target_id", null)
                .containsEntry("previous_value", CONFIGURED)
                .containsEntry("new_value", changed)
                .containsEntry("acted_at", Timestamp.from(NOW));

        // O histórico mostra a troca: quem, quando, de → para; outra ação do mesmo admin não entra nele.
        jdbc.sql("insert into admin_action_log (id, admin_id, action, target_id, acted_at)"
                        + " values (?, ?, 'ACCOUNT_VIEWED', ?, ?)")
                .params(UUID.randomUUID(), admin, professional, Timestamp.from(NOW))
                .update();
        String json = mvc.perform(get("/admin/plan-catalog").header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        List<Map<String, Object>> mine = JsonPath.read(json, "$.changes[?(@.adminId == '" + admin + "')]");
        assertThat(mine).hasSize(1);
        assertThat(JsonPath.<Object>read(mine.getFirst(), "$.changedAt")).isEqualTo("2026-12-01T02:00:00Z");
        assertThat(JsonPath.<Integer>read(mine.getFirst(), "$.previous.start.maxActiveClients"))
                .isEqualTo(3);
        assertThat(JsonPath.<Object>read(mine.getFirst(), "$.previous.unlimited.maxActiveClients"))
                .isNull();
        assertThat(JsonPath.<Integer>read(mine.getFirst(), "$.current.unlimited.maxActiveClients"))
                .isEqualTo(20);
        assertThat(JsonPath.<Double>read(mine.getFirst(), "$.current.professional.price"))
                .isEqualTo(59.90);
    }

    // Só o preço mudou: a troca fica auditada, e nada é republicado, porque o evento não leva preço.
    @Test
    void aPriceOnlyChangeIsAuditedButRepublishesNothing() throws Exception {
        UUID professional = paidProfessional();
        String admin = UUID.randomUUID().toString();
        int eventsBefore = subscriptionEvents(professional).size();

        change(admin, CONFIGURED_JSON.replace("99.90", "89.90")).andExpect(status().isOk());

        assertThat(subscriptionEvents(professional)).hasSize(eventsBefore);
        assertThat(audits(admin)).hasSize(1);
    }

    // Repetir o catálogo em vigor, mesmo com o preço escrito de outro jeito, não muda nada nem audita.
    @Test
    void repeatingTheCatalogInForceChangesNothing() throws Exception {
        String admin = UUID.randomUUID().toString();

        change(admin, CONFIGURED_JSON.replace("49.90", "49.9")).andExpect(status().isOk());

        assertThat(audits(admin)).isEmpty();
    }

    @Test
    void anIncoherentCatalogIsRefusedWithTheFieldAndTheMessageOfTheCatalogRules() throws Exception {
        String admin = UUID.randomUUID().toString();
        Map<String, List<String>> cases = Map.of(
                CONFIGURED_JSON.replace("\"price\": 0,", "\"price\": 9.90,"),
                List.of("start.price", "O plano Início é grátis: o preço dele precisa ser zero."),
                CONFIGURED_JSON.replace("49.90", "0"),
                List.of("professional.price", "O preço do plano Profissional precisa ser maior que zero."),
                CONFIGURED_JSON.replace("99.90", "0"),
                List.of("unlimited.price", "O preço do plano Ilimitado precisa ser maior que zero."),
                CONFIGURED_JSON.replace("49.90", "-1"),
                List.of("professional.price", "O preço de um plano não pode ser negativo."),
                CONFIGURED_JSON.replace("\"maxActiveClients\": 3", "\"maxActiveClients\": -1"),
                List.of("start.maxActiveClients", "O limite de alunos ou pacientes ativos não pode ser negativo."),
                CONFIGURED_JSON.replace("\"maxActiveClients\": 15", "\"maxActiveClients\": 2"),
                List.of(
                        "professional.maxActiveClients",
                        "O plano Profissional não pode permitir menos alunos ou pacientes ativos que o plano Início."),
                CONFIGURED_JSON.replace("\"maxActiveClients\": 3", "\"maxActiveClients\": null"),
                List.of(
                        "professional.maxActiveClients",
                        "O plano Profissional não pode permitir menos alunos ou pacientes ativos que o plano Início."),
                CONFIGURED_JSON.replace("\"maxActiveClients\": null", "\"maxActiveClients\": 10"),
                List.of(
                        "unlimited.maxActiveClients",
                        "O plano Ilimitado não pode permitir menos alunos ou pacientes ativos que o plano Profissional."));

        for (Map.Entry<String, List<String>> refused : cases.entrySet()) {
            change(admin, refused.getKey())
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.detail").value(refused.getValue().get(1)))
                    .andExpect(jsonPath("$.errors[0].field")
                            .value(refused.getValue().get(0)))
                    .andExpect(jsonPath("$.errors[0].message")
                            .value(refused.getValue().get(1)))
                    .andExpect(jsonPath("$.reason").doesNotExist());
        }
        // Centavo a mais e plano faltando são recusados antes da regra do catálogo.
        change(admin, CONFIGURED_JSON.replace("49.90", "49.999"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("professional.price"));
        change(admin, """
                        {"professional": {"price": 49.90, "maxActiveClients": 15},
                         "unlimited": {"price": 99.90, "maxActiveClients": null}}
                        """)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("start"));

        assertThat(catalogs.current().describe()).isEqualTo(CONFIGURED);
        assertThat(audits(admin)).isEmpty();
    }

    // Duas trocas ao mesmo tempo: a segunda espera a primeira e audita o valor que ela gravou, não o que leu antes.
    @Test
    void aChangeWaitsForAnotherInProgressAndAuditsTheValueItReplaced() throws Exception {
        String admin = UUID.randomUUID().toString();
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> transaction.executeWithoutResult(status -> {
                PlanCatalog current = catalogs.lockCurrent();
                catalogs.replace(new PlanCatalog(Map.of(
                        Subscription.Plan.START, current.of(Subscription.Plan.START),
                        Subscription.Plan.PROFESSIONAL,
                                new PlanCatalog.Terms(
                                        new BigDecimal("55.00"),
                                        current.of(Subscription.Plan.PROFESSIONAL)
                                                .maxActiveClients()),
                        Subscription.Plan.UNLIMITED, current.of(Subscription.Plan.UNLIMITED))));
                locked.countDown();
                await(release);
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> second = pool.submit(() -> {
                change(admin, CONFIGURED_JSON.replace("99.90", "89.90")).andExpect(status().isOk());
                return null;
            });
            // A segunda troca fica parada no catálogo travado pela primeira.
            Thread.sleep(500);
            assertThat(second.isDone()).isFalse();

            release.countDown();
            first.get(10, TimeUnit.SECONDS);
            second.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }

        assertThat(audits(admin))
                .singleElement()
                .satisfies(audit -> assertThat(audit)
                        .containsEntry(
                                "previous_value", "START=0.00/3;PROFESSIONAL=55.00/15;UNLIMITED=99.90/unlimited;")
                        .containsEntry("new_value", "START=0.00/3;PROFESSIONAL=49.90/15;UNLIMITED=89.90/unlimited;"));
    }

    // Falha no meio da troca, ao gravar o evento no outbox: nada fica, nem o catálogo, nem a auditoria, nem os limites.
    @Test
    void aFailureWhileRepublishingLeavesNoChangeBehind() {
        paidProfessional();
        String admin = UUID.randomUUID().toString();
        String fingerprint = jdbc.sql("select fingerprint from plan_catalog_state")
                .query(String.class)
                .single();
        SubscriptionEvents failing = (subscription, now) -> {
            throw new IllegalStateException("outbox fora do ar");
        };
        EditPlanCatalog edit = new EditPlanCatalog(
                catalogs,
                audit,
                new RepublishPlanLimits(catalogs, subscriptions, failing, transaction, clock),
                transaction,
                clock);
        Map<Subscription.Plan, EditPlanCatalog.Proposal> proposals = Map.of(
                Subscription.Plan.START, new EditPlanCatalog.Proposal(BigDecimal.ZERO, 4),
                Subscription.Plan.PROFESSIONAL, new EditPlanCatalog.Proposal(new BigDecimal("49.90"), 15),
                Subscription.Plan.UNLIMITED, new EditPlanCatalog.Proposal(new BigDecimal("99.90"), null));

        assertThatThrownBy(() -> edit.change(proposals, admin)).hasMessage("outbox fora do ar");

        assertThat(catalogs.current().describe()).isEqualTo(CONFIGURED);
        assertThat(audits(admin)).isEmpty();
        assertThat(jdbc.sql("select fingerprint from plan_catalog_state")
                        .query(String.class)
                        .single())
                .isEqualTo(fingerprint);
    }

    // O banco também recusa uma linha fora da regra de um plano, por escrita direta.
    @Test
    void theDatabaseRefusesAnInvalidPlanRow() {
        assertThatThrownBy(() -> jdbc.sql("update plan_catalog set price = -1 where plan = 'PROFESSIONAL'")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_plan_catalog_price");
        assertThatThrownBy(() -> jdbc.sql("update plan_catalog set max_active_clients = -1 where plan = 'START'")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_plan_catalog_max_active_clients");
        assertThatThrownBy(() -> jdbc.sql("insert into plan_catalog (plan, price) values ('GOLD', 1)")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_plan_catalog_plan");
        assertThatThrownBy(() -> jdbc.sql("update plan_catalog set price = null where plan = 'START'")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("price");
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("O teste não liberou a transação.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}

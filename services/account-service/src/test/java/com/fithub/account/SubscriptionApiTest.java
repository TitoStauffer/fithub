package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.application.EditPlanCatalog;
import com.fithub.account.application.RepublishPlanLimits;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRoles;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.EnumMap;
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
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionOperations;

/**
 * A assinatura do profissional ponta a ponta (DEV-0099, DEV-0230): nasce no Início no cadastro, o plano em vigor sai das
 * datas, e o evento leva os limites do catálogo. Aqui o Início permite zero clientes, para provar que zero é aceito e
 * chega ao evento como zero, não como "sem limite". O catálogo fica no banco, dividido com as outras classes (DEV-0331):
 * cada teste troca o limite do Início e devolve o de antes no fim.
 */
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class SubscriptionApiTest extends ServiceIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @TestConfiguration
    static class Fakes {

        /** Token de teste: {@code Bearer conta-<uuid>} vira um JWT com esse {@code sub}; o resto é recusado. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                if (!token.startsWith("conta-")) {
                    throw new BadJwtException("token inválido");
                }
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(token.substring("conta-".length()))
                        .claim("given_name", "Ana")
                        .claim("family_name", "Profissional")
                        .claim("realm_access", Map.of("roles", List.of("client")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }

        /** Keycloak falso: a atribuição do papel não importa aqui. */
        @Bean
        @Primary
        ProfessionalRoles fakeRoles() {
            return (String accountId, Professional.Type type) -> {};
        }
    }

    private String registered() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(post("/professionals/me")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"type": "NUTRITIONIST", "registrationNumber": "1234", "registrationState": "SP"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    @Autowired
    RepublishPlanLimits republishPlanLimits;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    EditPlanCatalog editPlanCatalog;

    @Autowired
    PlanCatalogRepository catalogs;

    @Autowired
    SubscriptionRepository subscriptions;

    @Autowired
    SubscriptionEvents subscriptionEventsPort;

    private Integer startLimitBefore;

    @BeforeEach
    void startPlanWithoutClients() {
        startLimitBefore = jdbc.sql("select max_active_clients from plan_catalog where plan = 'START'")
                .query(Integer.class)
                .single();
        setStartLimit(0);
    }

    @AfterEach
    void restoreTheStartPlan() {
        setStartLimit(startLimitBefore);
    }

    /** Troca o limite do Início e já publica, como a troca pelo admin: o teste começa sem limite por publicar. */
    private void setStartLimit(Integer limit) {
        jdbc.sql("update plan_catalog set max_active_clients = :limit where plan = 'START'")
                .param("limit", limit)
                .update();
        republishPlanLimits.republishIfChanged();
    }

    private void setPaid(String account, String plan, Instant paidUntil) {
        jdbc.sql("update subscription set plan = :plan, paid_until = :paid where professional_id = :id")
                .param("plan", plan)
                .param("paid", paidUntil == null ? null : OffsetDateTime.ofInstant(paidUntil, ZoneOffset.UTC))
                .param("id", UUID.fromString(account))
                .update();
    }

    private List<String> subscriptionEvents(String account) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = :id
                         order by sequence
                        """).param("id", account).query(String.class).list();
    }

    @Test
    void aNewProfessionalStartsOnTheStartPlanWithoutATrial() throws Exception {
        String account = registered();

        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("START"))
                .andExpect(jsonPath("$.status").value("FREE"))
                .andExpect(jsonPath("$.maxActiveClients").value(0))
                // Nulo, não ausente: o campo vem no corpo (Code Review do PR #285).
                .andExpect(jsonPath("$.paidUntil").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.trialEndsAt").doesNotExist())
                .andExpect(jsonPath("$.validUntil").doesNotExist())
                // A oferta obsoleta é a do checkout sem plano, o Ilimitado, sem preço de lançamento (DEV-0232).
                .andExpect(jsonPath("$.offer.value").value(99.90))
                .andExpect(jsonPath("$.offer.launchPrice").value(false))
                .andExpect(jsonPath("$.offer.launchMonths").value(0))
                .andExpect(jsonPath("$.offer.regularValue").value(99.90));
    }

    @Test
    void registeringWritesTheSubscriptionChangedWithTheStartLimitByTheContract() throws Exception {
        String account = registered();

        List<String> payloads = subscriptionEvents(account);
        assertThat(payloads).hasSize(1);
        String payload = payloads.getFirst();
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, payload))
                .isEmpty();
        // Sem validUntil, o consumidor anterior à DEV-0246 segue o active e não bloqueia.
        assertThat(payload).contains("\"active\": true");
        assertThat(payload).doesNotContain("validUntil", "paidUntil", "\"maxActiveClients\"");
        assertThat((Integer) JsonPath.read(payload, "$.freeMaxActiveClients")).isZero();
    }

    @Test
    void thePlanInForceFollowsThePaidPeriod() throws Exception {
        String account = registered();
        Instant now = Instant.now();

        setPaid(account, "PROFESSIONAL", now.plus(Duration.ofDays(20)));
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.maxActiveClients").value(15));

        setPaid(account, "UNLIMITED", now.plus(Duration.ofDays(20)));
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.maxActiveClients").value(Matchers.nullValue()));

        // O período pago acabou: vale o Início, sem mudar a linha.
        setPaid(account, "UNLIMITED", now.minus(Duration.ofHours(1)));
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("START"))
                .andExpect(jsonPath("$.status").value("FREE"))
                .andExpect(jsonPath("$.maxActiveClients").value(0));
    }

    // Limites diferentes dos publicados republicam o evento de todos, uma vez; a impressão digital guardada é a do
    // catálogo.
    @Test
    void aChangeInThePlanLimitsRepublishesTheEventOnce() throws Exception {
        String account = registered();
        setPaid(account, "PROFESSIONAL", Instant.now().plus(Duration.ofDays(20)));
        // A subida já registrou os limites: sem mudança, nada é republicado.
        assertThat(republishPlanLimits.republishIfChanged()).isZero();
        jdbc.sql("update plan_catalog_state set fingerprint = 'limites antigos'")
                .update();

        assertThat(republishPlanLimits.republishIfChanged()).isPositive();
        assertThat(republishPlanLimits.republishIfChanged()).isZero();

        List<String> payloads = subscriptionEvents(account);
        assertThat(payloads).hasSize(2);
        String republished = payloads.getLast();
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, republished))
                .isEmpty();
        assertThat((Integer) JsonPath.read(republished, "$.maxActiveClients")).isEqualTo(15);
        assertThat((Integer) JsonPath.read(republished, "$.freeMaxActiveClients"))
                .isZero();
        assertThat((String) JsonPath.read(republished, "$.paidUntil")).isNotNull();
        assertThat(jdbc.sql("select fingerprint from plan_catalog_state")
                        .query(String.class)
                        .single())
                .isEqualTo("START=0;PROFESSIONAL=15;UNLIMITED=unlimited;");
    }

    // Pago e vencido: o evento é o do Início, sem o paidUntil nem o limite do plano pago.
    @Test
    void anExpiredPaidPeriodIsSentAsTheStartPlan() throws Exception {
        String account = registered();
        setPaid(account, "UNLIMITED", Instant.now().minus(Duration.ofDays(1)));
        jdbc.sql("update plan_catalog_state set fingerprint = 'limites antigos'")
                .update();

        assertThat(republishPlanLimits.republishIfChanged()).isPositive();

        String republished = subscriptionEvents(account).getLast();
        assertThat(EventContracts.validate(EventContract.SUBSCRIPTION_CHANGED_V1, republished))
                .isEmpty();
        assertThat(republished).doesNotContain("paidUntil", "\"maxActiveClients\"");
        assertThat((Integer) JsonPath.read(republished, "$.freeMaxActiveClients"))
                .isZero();
    }

    // Uma linha só, sempre com a impressão digital e a data: escrita direta fora disso é recusada.
    @Test
    void theDatabaseKeepsASingleCompletePlanCatalogState() {
        assertThatThrownBy(() -> jdbc.sql(
                                "insert into plan_catalog_state (id, fingerprint, published_at) values (2, 'x', now())")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_plan_catalog_state_single");
        assertThatThrownBy(() -> jdbc.sql(
                                "insert into plan_catalog_state (id, fingerprint, published_at) values (1, 'x', now())")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("plan_catalog_state_pkey");
        assertThatThrownBy(() -> jdbc.sql("update plan_catalog_state set fingerprint = null")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fingerprint");
        assertThatThrownBy(() -> jdbc.sql("update plan_catalog_state set published_at = null")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("published_at");
    }

    // DEV-0247: um pagamento que travou a linha antes termina primeiro, e a republicação lê o estado dele.
    @Test
    void theRepublicationWaitsForAPaymentInProgressAndPublishesItsState() throws Exception {
        String account = registered();
        UUID professional = UUID.fromString(account);
        jdbc.sql("update plan_catalog_state set fingerprint = 'limites antigos'")
                .update();
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> payment = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("update subscription set plan = 'PROFESSIONAL', paid_until = now() + interval '30 days'"
                                + " where professional_id = :id")
                        .param("id", professional)
                        .update();
                locked.countDown();
                await(release);
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<Integer> republication = pool.submit(() -> republishPlanLimits.republishIfChanged());
            // A republicação fica parada na linha travada pelo pagamento.
            Thread.sleep(500);
            assertThat(republication.isDone()).isFalse();

            release.countDown();
            payment.get(10, TimeUnit.SECONDS);
            assertThat(republication.get(10, TimeUnit.SECONDS)).isPositive();
        } finally {
            release.countDown();
            pool.shutdownNow();
        }

        String republished = subscriptionEvents(account).getLast();
        assertThat((Integer) JsonPath.read(republished, "$.maxActiveClients")).isEqualTo(15);
        assertThat((String) JsonPath.read(republished, "$.paidUntil")).isNotNull();
    }

    // Code Review do PR #701: a troca pelo admin chega com um pagamento em andamento, que travou a linha e grava o
    // evento
    // com os limites de antes da troca (ela ainda não fez commit). O evento da republicação sai depois e mais novo, com
    // o
    // limite novo: os consumidores, em que vale o evento mais novo, ficam com ele.
    @Test
    void anAdminChangeDuringAPaymentInProgressPublishesTheNewLimitAsTheNewestEvent() throws Exception {
        String account = registered();
        UUID professional = UUID.fromString(account);
        Integer professionalLimitBefore = jdbc.sql(
                        "select max_active_clients from plan_catalog where plan = 'PROFESSIONAL'")
                .query(Integer.class)
                .single();
        Map<Subscription.Plan, EditPlanCatalog.Proposal> proposals = new EnumMap<>(Subscription.Plan.class);
        catalogs.current()
                .terms()
                .forEach((plan, terms) -> proposals.put(
                        plan,
                        new EditPlanCatalog.Proposal(
                                terms.price(),
                                terms.maxActiveClients().isPresent()
                                        ? terms.maxActiveClients().getAsInt()
                                        : null)));
        proposals.put(
                Subscription.Plan.PROFESSIONAL,
                new EditPlanCatalog.Proposal(new BigDecimal("49.90"), professionalLimitBefore + 1));
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> payment = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("update subscription set plan = 'PROFESSIONAL', paid_until = now() + interval '30 days'"
                                + " where professional_id = :id")
                        .param("id", professional)
                        .update();
                locked.countDown();
                await(release);
                // Como o webhook: o evento do pagamento, com o instante de depois do update e o catálogo que ele lê.
                subscriptionEventsPort.changed(
                        subscriptions.findByProfessional(professional).orElseThrow(), Instant.now());
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> change = pool.submit(() -> editPlanCatalog.change(proposals, "admin-" + UUID.randomUUID()));
            // A troca fica parada na linha travada pelo pagamento.
            Thread.sleep(500);
            assertThat(change.isDone()).isFalse();

            release.countDown();
            payment.get(10, TimeUnit.SECONDS);
            change.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
            jdbc.sql("update plan_catalog set max_active_clients = :limit where plan = 'PROFESSIONAL'")
                    .param("limit", professionalLimitBefore)
                    .update();
        }

        String newest = jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = :id
                         order by (payload ->> 'occurredAt')::timestamptz desc, sequence desc
                         limit 1
                        """).param("id", account).query(String.class).single();
        assertThat((Integer) JsonPath.read(newest, "$.maxActiveClients")).isEqualTo(professionalLimitBefore + 1);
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

    @Test
    void theDatabaseRefusesAPlanOutsideTheListEvenByADirectWrite() throws Exception {
        UUID professional = UUID.fromString(registered());
        jdbc.sql("delete from subscription where professional_id = :id")
                .param("id", professional)
                .update();
        String insert = """
                insert into subscription (professional_id, plan, paid_until, created_at)
                values (:id, :plan, null, now())
                """;
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", professional)
                        .param("plan", "PROFESSIONAL_MONTHLY")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_subscription_plan");
        jdbc.sql(insert).param("id", professional).param("plan", "START").update();
    }

    @Test
    void withoutProfessionalRegistrationReturns404AndWithoutTokenReturns401() throws Exception {
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + UUID.randomUUID()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Esta conta ainda não tem cadastro de profissional."));
        mvc.perform(get("/professionals/me/subscription")).andExpect(status().isUnauthorized());
    }
}

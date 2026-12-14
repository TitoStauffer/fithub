package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.application.ReviewRegistration;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRoles;
import com.fithub.account.domain.subscription.Subscription;
import com.fithub.account.domain.subscription.SubscriptionEvents;
import com.fithub.account.domain.subscription.SubscriptionRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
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
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Conferência do registro pelo admin (DEV-0231, FR-60): só o papel admin lista e marca; sem o registro conferido, o
 * Início não libera clientes, e a conferência republica o limite e grava o {@code RegistroConferido}.
 */
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class RegistrationReviewTest extends ServiceIntegrationTest {

    private static final String ADMIN = UUID.randomUUID().toString();

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    SubscriptionRepository subscriptions;

    @Autowired
    SubscriptionEvents subscriptionEvents;

    @Autowired
    ReviewRegistration reviewRegistration;

    @Autowired
    Clock clock;

    @TestConfiguration
    static class Fakes {

        /** {@code Bearer conta-<uuid>} é uma conta comum; {@code Bearer admin-<uuid>}, uma conta com o papel admin. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                boolean admin = token.startsWith("admin-");
                if (!admin && !token.startsWith("conta-")) {
                    throw new BadJwtException("token inválido");
                }
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(token.substring(token.indexOf('-') + 1))
                        .claim("given_name", "Ana")
                        .claim("family_name", "Profissional")
                        .claim("realm_access", Map.of("roles", admin ? List.of("client", "admin") : List.of("client")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }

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
                                {"type": "PERSONAL", "registrationNumber": "123456", "registrationCategory": "G",
                                 "registrationState": "SP"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    private ResultActions review(String token, String professional, String situation) throws Exception {
        return mvc.perform(post("/admin/professionals/" + professional + "/registration")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"situation\": " + (situation == null ? "null" : "\"" + situation + "\"") + "}"));
    }

    private List<String> events(String routingKey, String professional) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = :key and payload ->> 'professionalId' = :id
                         order by sequence
                        """)
                .param("key", routingKey)
                .param("id", professional)
                .query(String.class)
                .list();
    }

    @Test
    void anAccountWithoutTheAdminRoleCannotListNorReview() throws Exception {
        String professional = registered();

        mvc.perform(get("/admin/professionals").header("Authorization", "Bearer conta-" + professional))
                .andExpect(status().isForbidden());
        // A recusa por papel não é bloqueio de regra: fica sem reason (DEV-0341).
        review("conta-" + professional, professional, "VERIFIED")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.reason").doesNotExist());
        mvc.perform(get("/admin/professionals")).andExpect(status().isUnauthorized());
    }

    // FR-60: sem o registro conferido, o Início não libera clientes, já no evento do cadastro e na tela de assinatura.
    @Test
    void withoutTheVerifiedRegistrationTheStartPlanAllowsNoClients() throws Exception {
        String professional = registered();

        String registeredEvent =
                events("account.subscription-changed.v1", professional).getLast();
        assertThat((Integer) JsonPath.read(registeredEvent, "$.freeMaxActiveClients"))
                .isZero();
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + professional))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.registration").value("DECLARED"))
                .andExpect(jsonPath("$.maxActiveClients").value(0));
    }

    @Test
    void theAdminListsTheRegistrationsToReviewAndVerifiesOne() throws Exception {
        String professional = registered();

        String list = mvc.perform(get("/admin/professionals").header("Authorization", "Bearer admin-" + ADMIN))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        List<Map<String, Object>> found = JsonPath.read(list, "$[?(@.id == '" + professional + "')]");
        assertThat(found).hasSize(1);
        assertThat(found.getFirst())
                .containsEntry("situation", "DECLARED")
                .containsEntry("type", "PERSONAL")
                .doesNotContainKey("email");
        assertThat(JsonPath.<List<String>>read(list, "$[?(@.id == '" + professional + "')].registration.display"))
                .singleElement()
                .asString()
                .contains("CREF");

        review("admin-" + ADMIN, professional, "VERIFIED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.situation").value("VERIFIED"));

        // O RegistroConferido sai pelo contrato, e o limite do Início é republicado já liberado.
        List<String> reviewed = events("account.professional-registration-reviewed.v1", professional);
        assertThat(reviewed).hasSize(1);
        assertThat(EventContracts.validate(EventContract.PROFESSIONAL_REGISTRATION_REVIEWED_V1, reviewed.getFirst()))
                .isEmpty();
        assertThat((String) JsonPath.read(reviewed.getFirst(), "$.situation")).isEqualTo("VERIFIED");
        List<String> subscription = events("account.subscription-changed.v1", professional);
        assertThat(subscription).hasSize(2);
        assertThat((Integer) JsonPath.read(subscription.getLast(), "$.freeMaxActiveClients"))
                .isEqualTo(3);
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + professional))
                .andExpect(jsonPath("$.registration").value("VERIFIED"))
                .andExpect(jsonPath("$.maxActiveClients").value(3));
        assertThat(jdbc.sql("select registration_reviewed_by from professional where id = :id")
                        .param("id", UUID.fromString(professional))
                        .query(String.class)
                        .single())
                .isEqualTo(ADMIN);
        // Saiu da fila dos não conferidos.
        String pending = mvc.perform(get("/admin/professionals").header("Authorization", "Bearer admin-" + ADMIN))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(JsonPath.<List<Object>>read(pending, "$[?(@.id == '" + professional + "')]"))
                .isEmpty();
    }

    // Repetir não publica de novo; corrigir para "não confere" volta o Início a zero.
    @Test
    void repeatingTheResultChangesNothingAndACorrectionRepublishes() throws Exception {
        String professional = registered();
        review("admin-" + ADMIN, professional, "VERIFIED").andExpect(status().isOk());

        review("admin-" + ADMIN, professional, "VERIFIED").andExpect(status().isOk());
        assertThat(events("account.professional-registration-reviewed.v1", professional))
                .hasSize(1);
        assertThat(events("account.subscription-changed.v1", professional)).hasSize(2);

        review("admin-" + ADMIN, professional, "REJECTED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.situation").value("REJECTED"));
        assertThat(events("account.professional-registration-reviewed.v1", professional))
                .hasSize(2);
        String last = events("account.subscription-changed.v1", professional).getLast();
        assertThat((Integer) JsonPath.read(last, "$.freeMaxActiveClients")).isZero();
    }

    // DEV-0245, ADR-021: cada conferência que muda a situação fica na auditoria do admin, com quem, quando, o alvo e a
    // situação anterior e a nova. Repetir o resultado ou ser recusado não grava nada.
    @Test
    void everyReviewThatChangesTheSituationIsAuditedWithThePreviousAndTheNewValue() throws Exception {
        String professional = registered();

        review("conta-" + professional, professional, "VERIFIED").andExpect(status().isForbidden());
        review("admin-" + ADMIN, professional, "VERIFIED").andExpect(status().isOk());
        review("admin-" + ADMIN, professional, "VERIFIED").andExpect(status().isOk());
        review("admin-" + ADMIN, professional, "REJECTED").andExpect(status().isOk());

        List<Map<String, Object>> audit =
                jdbc.sql("""
                        select admin_id, action, previous_value, new_value, acted_at from admin_action_log
                         where target_id = :id order by acted_at, id
                        """).param("id", UUID.fromString(professional)).query().listOfRows();
        assertThat(audit)
                .extracting(row -> List.of(
                        row.get("admin_id"), row.get("action"), row.get("previous_value"), row.get("new_value")))
                .containsExactly(
                        List.of(ADMIN, "REGISTRATION_REVIEWED", "DECLARED", "VERIFIED"),
                        List.of(ADMIN, "REGISTRATION_REVIEWED", "VERIFIED", "REJECTED"));
        assertThat(audit).extracting(row -> row.get("acted_at")).doesNotContainNull();
    }

    @Test
    void anInvalidResultOrAnUnknownProfessionalIsRefused() throws Exception {
        String professional = registered();

        review("admin-" + ADMIN, professional, "DECLARED").andExpect(status().isBadRequest());
        review("admin-" + ADMIN, professional, null).andExpect(status().isBadRequest());
        review("admin-" + ADMIN, UUID.randomUUID().toString(), "VERIFIED").andExpect(status().isNotFound());
        assertThat(events("account.professional-registration-reviewed.v1", professional))
                .isEmpty();
    }

    // Code Review do PR #487: quem é admin e também profissional não confere o próprio registro.
    @Test
    void anAdminCannotReviewTheirOwnRegistration() throws Exception {
        String professional = registered();

        review("admin-" + professional, professional, "VERIFIED")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Autoconferência"))
                .andExpect(jsonPath("$.reason").value("SELF_REVIEW"));
        assertThat(events("account.professional-registration-reviewed.v1", professional))
                .isEmpty();
        assertThat(jdbc.sql("select count(*) from admin_action_log where target_id = :id")
                        .param("id", UUID.fromString(professional))
                        .query(Long.class)
                        .single())
                .isZero();
    }

    // O banco exige quem e quando em toda conferência, e nenhum dos dois no registro só declarado.
    @Test
    void theDatabaseKeepsTheReviewerAndTheDateConsistentWithTheSituation() throws Exception {
        UUID professional = UUID.fromString(registered());
        String update = "update professional set situation = :situation, registration_reviewed_by = :by,"
                + " registration_reviewed_at = :at where id = :id";

        assertThatThrownBy(() -> jdbc.sql(update)
                        .param("situation", "VERIFIED")
                        .param("by", null)
                        .param("at", null)
                        .param("id", professional)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_review");
        assertThatThrownBy(() -> jdbc.sql(update)
                        .param("situation", "DECLARED")
                        .param("by", ADMIN)
                        .param("at", java.sql.Timestamp.from(Instant.now()))
                        .param("id", professional)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_review");
        assertThatThrownBy(() -> jdbc.sql(update)
                        .param("situation", "VERIFIED")
                        .param("by", null)
                        .param("at", java.sql.Timestamp.from(Instant.now()))
                        .param("id", professional)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_review");
        assertThatThrownBy(() -> jdbc.sql(update)
                        .param("situation", "UNKNOWN")
                        .param("by", ADMIN)
                        .param("at", java.sql.Timestamp.from(Instant.now()))
                        .param("id", professional)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_situation");
    }

    // --- DEV-0270: a conferência trava a assinatura, como a republicação dos limites (DEV-0247) ---

    /** O que o pagamento faz na transação dele: estende o período e grava o evento com o instante de depois do update. */
    private void payment(UUID professional, CountDownLatch updated, CountDownLatch proceed) {
        transaction.executeWithoutResult(status -> {
            Subscription changed = subscriptions
                    .extendPaidUntil(professional, Instant.now().plusSeconds(86_400), Subscription.Plan.UNLIMITED)
                    .orElseThrow();
            updated.countDown();
            await(proceed);
            subscriptionEvents.changed(changed, clock.instant());
        });
    }

    private static void await(CountDownLatch latch) {
        try {
            assertThat(latch.await(10, TimeUnit.SECONDS)).isTrue();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    // O pagamento em andamento leu o registro antigo: a conferência espera o commit dele, e o evento dela sai depois,
    // com o limite do registro conferido. Sem a trava, o evento do pagamento, mais novo, voltaria o limite para zero.
    @Test
    void aReviewWaitsForAPaymentInProgressAndPublishesAfterIt() throws Exception {
        String professional = registered();
        CountDownLatch updated = new CountDownLatch(1);
        CountDownLatch proceed = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> payment = pool.submit(() -> payment(UUID.fromString(professional), updated, proceed));
            await(updated);
            Future<?> review = pool.submit(() -> {
                review("admin-" + ADMIN, professional, "VERIFIED").andExpect(status().isOk());
                return null;
            });
            Thread.sleep(500);
            assertThat(review.isDone()).as("a conferência esperou o pagamento").isFalse();
            proceed.countDown();
            payment.get(10, TimeUnit.SECONDS);
            review.get(10, TimeUnit.SECONDS);
        } finally {
            proceed.countDown();
            pool.shutdownNow();
        }

        List<String> changed = events("account.subscription-changed.v1", professional);
        String paid = changed.get(changed.size() - 2);
        String reviewed = changed.getLast();
        assertThat((Integer) JsonPath.read(paid, "$.freeMaxActiveClients")).isZero();
        assertThat((Integer) JsonPath.read(reviewed, "$.freeMaxActiveClients")).isEqualTo(3);
        assertThat(Instant.parse(JsonPath.read(reviewed, "$.occurredAt")))
                .isAfterOrEqualTo(Instant.parse(JsonPath.read(paid, "$.occurredAt")));
    }

    // O contrário: com a conferência em andamento, o pagamento espera o commit dela e já lê o registro conferido.
    @Test
    void aPaymentWaitsForAReviewInProgressAndReadsTheVerifiedRegistration() throws Exception {
        String professional = registered();
        CountDownLatch reviewed = new CountDownLatch(1);
        CountDownLatch commit = new CountDownLatch(1);
        CountDownLatch updated = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> review = pool.submit(() -> transaction.executeWithoutResult(status -> {
                reviewRegistration.review(UUID.fromString(professional), Professional.ReviewResult.VERIFIED, ADMIN);
                reviewed.countDown();
                await(commit);
            }));
            await(reviewed);
            Future<?> payment =
                    pool.submit(() -> payment(UUID.fromString(professional), updated, new CountDownLatch(0)));
            Thread.sleep(500);
            assertThat(payment.isDone()).as("o pagamento esperou a conferência").isFalse();
            commit.countDown();
            review.get(10, TimeUnit.SECONDS);
            payment.get(10, TimeUnit.SECONDS);
        } finally {
            commit.countDown();
            pool.shutdownNow();
        }

        String paid = events("account.subscription-changed.v1", professional).getLast();
        assertThat((Integer) JsonPath.read(paid, "$.freeMaxActiveClients")).isEqualTo(3);
    }
}

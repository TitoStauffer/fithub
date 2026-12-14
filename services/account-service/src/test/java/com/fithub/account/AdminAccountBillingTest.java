package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * A parte do account-service no detalhe da conta do admin (DEV-0330, ADR-021): só o admin lê; a resposta traz o
 * cadastro de profissional com o plano em vigor, o Plus pago e as últimas cobranças da própria conta, só com as chaves do
 * contrato (nenhum dado de saúde); e cada leitura fica na auditoria do admin.
 */
// O mesmo contexto do AdminMetricsTest (relógio e tokens), para não abrir outro pool de conexões no banco de teste
// (aprendizado pool-de-conexoes-por-contexto).
@ContextConfiguration(classes = {AccountServiceApplication.class, AdminMetricsTest.Fakes.class})
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class AdminAccountBillingTest extends ServiceIntegrationTest {

    /** O relógio do AdminMetricsTest.Fakes. */
    private static final Instant NOW = Instant.parse("2026-12-01T02:00:00Z");

    private static final String ADMIN = UUID.randomUUID().toString();

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    private String billing(UUID account) throws Exception {
        return mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + ADMIN))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    @Test
    void onlyTheAdminReadsTheBillingAndTheRefusalIsNotAudited() throws Exception {
        UUID account = UUID.randomUUID();

        mvc.perform(get("/admin/accounts/" + account)).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isForbidden());

        assertThat(audits(account)).isEmpty();
    }

    @Test
    void aProfessionalOnAPaidPlanShowsThePlanTheLiveSubscriptionAndOnlyTheirOwnPayments() throws Exception {
        UUID professional = professional("2026-10-05T15:00:00Z", "PROFESSIONAL", "2026-12-20T00:00:00Z");
        String subscription = subscription(professional, "PROFESSIONAL", null);
        payment(subscription, professional, "49.90", "2026-10-05T15:00:00Z", null);
        payment(subscription, professional, "49.90", "2026-11-05T15:00:00Z", "2026-11-06T10:00:00Z");
        // A cobrança de outro profissional não aparece.
        UUID other = professional("2026-10-05T15:00:00Z", "UNLIMITED", "2026-12-20T00:00:00Z");
        payment(subscription(other, "UNLIMITED", null), other, "99.90", "2026-11-20T15:00:00Z", null);

        String json = billing(professional);

        assertThat((Map<String, Object>) JsonPath.read(json, "$")).containsOnlyKeys("professional", "payments");
        Map<String, Object> plan = JsonPath.read(json, "$.professional");
        assertThat(plan)
                .containsOnlyKeys("type", "registration", "createdAt", "plan", "status", "paidUntil", "billingPlan")
                .containsEntry("type", "PERSONAL")
                .containsEntry("registration", "DECLARED")
                .containsEntry("createdAt", "2026-10-05T15:00:00Z")
                .containsEntry("plan", "PROFESSIONAL")
                .containsEntry("status", "ACTIVE")
                .containsEntry("paidUntil", "2026-12-20T00:00:00Z")
                .containsEntry("billingPlan", "PROFESSIONAL");
        List<Map<String, Object>> payments = JsonPath.read(json, "$.payments");
        assertThat(payments)
                .allSatisfy(payment ->
                        assertThat(payment).containsOnlyKeys("product", "value", "dueDate", "confirmedAt", "status"));
        assertThat(payments)
                .extracting(payment -> List.of(
                        payment.get("product"),
                        new BigDecimal(payment.get("value").toString()).stripTrailingZeros(),
                        payment.get("confirmedAt"),
                        payment.get("status")))
                .containsExactly(
                        List.of("PROFESSIONAL_PLAN", new BigDecimal("49.9"), "2026-11-05T15:00:00Z", "REFUNDED"),
                        List.of("PROFESSIONAL_PLAN", new BigDecimal("49.9"), "2026-10-05T15:00:00Z", "CONFIRMED"));
        assertThat(payments.getFirst()).containsEntry("dueDate", "2026-11-05");
    }

    @Test
    void anExpiredPaidPeriodFallsBackToStartAndAnEndedSubscriptionIsNotBilling() throws Exception {
        UUID professional = professional("2026-08-01T12:00:00Z", "UNLIMITED", "2026-12-01T01:59:59Z");
        subscription(professional, "UNLIMITED", "2026-11-01T12:00:00Z");

        Map<String, Object> plan = JsonPath.read(billing(professional), "$.professional");

        assertThat(plan)
                .containsEntry("plan", "START")
                .containsEntry("status", "FREE")
                .containsEntry("paidUntil", "2026-12-01T01:59:59Z")
                .doesNotContainKey("billingPlan");
    }

    @Test
    void aProfessionalWithoutSubscriptionIsOnStartWithoutPaidPeriod() throws Exception {
        UUID professional = professionalWithoutSubscription("2026-08-01T12:00:00Z");

        Map<String, Object> plan = JsonPath.read(billing(professional), "$.professional");

        assertThat(plan)
                .containsOnlyKeys("type", "registration", "createdAt", "plan", "status")
                .containsEntry("plan", "START")
                .containsEntry("status", "FREE");
    }

    @Test
    void aClientWithThePaidPlusShowsItAndOnlyTheirOwnPlusPayments() throws Exception {
        UUID client = UUID.randomUUID();
        clientPlus(client, "2027-01-10T00:00:00Z");
        String subscription = plusSubscription(client, "YEARLY", null);
        plusPayment(subscription, "149.90", "2026-01-10T12:00:00Z", null);
        // O Plus de outro cliente não aparece.
        UUID other = UUID.randomUUID();
        plusPayment(plusSubscription(other, "MONTHLY", null), "14.90", "2026-11-30T12:00:00Z", null);

        String json = billing(client);

        assertThat((Map<String, Object>) JsonPath.read(json, "$")).containsOnlyKeys("plus", "payments");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.plus"))
                .containsOnlyKeys("active", "paidUntil", "renewingCycle")
                .containsEntry("active", true)
                .containsEntry("paidUntil", "2027-01-10T00:00:00Z")
                .containsEntry("renewingCycle", "YEARLY");
        List<Map<String, Object>> payments = JsonPath.read(json, "$.payments");
        assertThat(payments)
                .extracting(payment -> List.of(payment.get("product"), payment.get("confirmedAt")))
                .containsExactly(List.of("PLUS", "2026-01-10T12:00:00Z"));
    }

    @Test
    void aPlusPaidUntilNowIsNoLongerActiveAndACancelledSubscriptionDoesNotRenew() throws Exception {
        UUID client = UUID.randomUUID();
        clientPlus(client, NOW.toString());
        plusSubscription(client, "MONTHLY", "2026-11-15T12:00:00Z");

        assertThat((Map<String, Object>) JsonPath.read(billing(client), "$.plus"))
                .containsOnlyKeys("active", "paidUntil")
                .containsEntry("active", false);
    }

    @Test
    void aLiveSubscriptionWithoutAPaymentYetStillShowsThePlus() throws Exception {
        UUID client = UUID.randomUUID();
        plusSubscription(client, "MONTHLY", null);

        assertThat((Map<String, Object>) JsonPath.read(billing(client), "$.plus"))
                .containsOnlyKeys("active", "renewingCycle")
                .containsEntry("active", false)
                .containsEntry("renewingCycle", "MONTHLY");
    }

    @Test
    void anAccountWithNothingHereAnswersOnlyAnEmptyPaymentList() throws Exception {
        String json = billing(UUID.randomUUID());

        assertThat((Map<String, Object>) JsonPath.read(json, "$")).containsOnlyKeys("payments");
        assertThat((List<Object>) JsonPath.read(json, "$.payments")).isEmpty();
    }

    @Test
    void theDetailShowsTheTenNewestPayments() throws Exception {
        UUID professional = professional("2025-01-01T12:00:00Z", "PROFESSIONAL", "2026-12-20T00:00:00Z");
        String subscription = subscription(professional, "PROFESSIONAL", null);
        for (int month = 1; month <= 11; month++) {
            payment(subscription, professional, "49.90", "2026-%02d-05T12:00:00Z".formatted(month), null);
        }

        List<String> confirmed = JsonPath.read(billing(professional), "$.payments[*].confirmedAt");

        assertThat(confirmed).hasSize(10).startsWith("2026-11-05T12:00:00Z").endsWith("2026-02-05T12:00:00Z");
    }

    @Test
    void everyReadIsAuditedWithTheAdminTheAccountAndTheMoment() throws Exception {
        UUID account = UUID.randomUUID();

        billing(account);
        billing(account);

        assertThat(audits(account))
                .containsExactly(
                        List.of(ADMIN, "ACCOUNT_VIEWED", NOW.toString()),
                        List.of(ADMIN, "ACCOUNT_VIEWED", NOW.toString()));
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

    private UUID professional(String createdAt, String plan, String paidUntil) {
        UUID id = professionalWithoutSubscription(createdAt);
        jdbc.sql("insert into subscription (professional_id, plan, paid_until, created_at) values (?, ?, ?, ?)")
                .params(id, plan, at(paidUntil), at(createdAt))
                .update();
        return id;
    }

    private UUID professionalWithoutSubscription(String createdAt) {
        UUID id = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        jdbc.sql("insert into organization (id, owner_account_id, created_at) values (?, ?, ?)")
                .params(organization, id.toString(), at(createdAt))
                .update();
        jdbc.sql("insert into professional (id, account_id, type, council, registration_number, registration_category,"
                        + " registration_state, situation, organization_id, role_status, created_at, name)"
                        + " values (?, ?, 'PERSONAL', 'CREF', '123', 'G', 'SP', 'DECLARED', ?, 'ASSIGNED', ?,"
                        + " 'Profissional de teste')")
                .params(id, id.toString(), organization, at(createdAt))
                .update();
        return id;
    }

    private String subscription(UUID professional, String plan, String endedAt) {
        String checkout = "chk_" + UUID.randomUUID();
        String subscription = "sub_" + UUID.randomUUID();
        jdbc.sql("insert into payment_checkout (id, link, professional_id, plan, value, created_at)"
                        + " values (?, 'https://sandbox.asaas.com/teste', ?, ?, 49.90, ?)")
                .params(checkout, professional, plan, Timestamp.from(NOW))
                .update();
        jdbc.sql("insert into payment_subscription (id, checkout_id, professional_id, plan, created_at, ended_at)"
                        + " values (?, ?, ?, ?, ?, ?)")
                .params(subscription, checkout, professional, plan, Timestamp.from(NOW), at(endedAt))
                .update();
        return subscription;
    }

    private void payment(String subscription, UUID professional, String value, String confirmedAt, String refundedAt) {
        jdbc.sql("insert into subscription_payment (payment_id, subscription_id, professional_id, value, due_date,"
                        + " confirmed_at, refunded_at) values (?, ?, ?, ?, ?, ?, ?)")
                .params(
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        professional,
                        new BigDecimal(value),
                        Instant.parse(confirmedAt).atZone(ZoneOffset.UTC).toLocalDate(),
                        at(confirmedAt),
                        at(refundedAt))
                .update();
    }

    private String plusSubscription(UUID client, String cycle, String endedAt) {
        String checkout = "chk_" + UUID.randomUUID();
        String subscription = "sub_" + UUID.randomUUID();
        jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values (?, 'https://sandbox.asaas.com/teste', ?, ?, 14.90, ?)")
                .params(checkout, client, cycle, Timestamp.from(NOW))
                .update();
        jdbc.sql("insert into plus_subscription (id, checkout_id, client_id, linked_at, ended_at)"
                        + " values (?, ?, ?, ?, ?)")
                .params(subscription, checkout, client, Timestamp.from(NOW), at(endedAt))
                .update();
        return subscription;
    }

    private void plusPayment(String subscription, String value, String confirmedAt, String refundedAt) {
        jdbc.sql("insert into plus_payment (payment_id, subscription_id, paid_value, due_date, confirmed_at,"
                        + " refunded_at) values (?, ?, ?, ?, ?, ?)")
                .params(
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        new BigDecimal(value),
                        Instant.parse(confirmedAt).atZone(ZoneOffset.UTC).toLocalDate(),
                        at(confirmedAt),
                        at(refundedAt))
                .update();
    }

    private void clientPlus(UUID client, String paidUntil) {
        jdbc.sql("insert into client_plus (client_id, paid_until, updated_at) values (?, ?, ?)")
                .params(client, at(paidUntil), Timestamp.from(NOW))
                .update();
    }

    private static Timestamp at(String instant) {
        return instant == null ? null : Timestamp.from(Instant.parse(instant));
    }
}

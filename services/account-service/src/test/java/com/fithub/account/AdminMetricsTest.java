package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Números do negócio do account-service (DEV-0329, ADR-021): só o admin lê, a resposta só tem contagens e somas, e cada
 * número bate com o que foi gravado no banco, com as regras de contagem do ADR-021 (mês de São Paulo, plano em vigor,
 * receita sem estorno, conversão pela primeira cobrança e cancelamento pelo fim da assinatura). O banco é compartilhado
 * com as outras classes de teste: confere o acréscimo.
 */
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class AdminMetricsTest extends ServiceIntegrationTest {

    /** Agora é 01/12/2026 02:00 UTC, que em São Paulo ainda é 30/11/2026: o mês atual é novembro. */
    private static final Instant NOW = Instant.parse("2026-12-01T02:00:00Z");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @TestConfiguration
    static class Fakes {

        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(NOW, ZoneOffset.UTC);
        }

        /** O Keycloak falso do bloqueio da conta (DEV-0334), no mesmo contexto, para não abrir outro pool de conexões. */
        @Bean
        @Primary
        AdminAccountBlockTest.FakeLoginAccess fakeLoginAccess() {
            return new AdminAccountBlockTest.FakeLoginAccess();
        }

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
                        .claim("realm_access", Map.of("roles", admin ? List.of("client", "admin") : List.of("client")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }
    }

    private String metrics() throws Exception {
        return mvc.perform(get("/admin/metrics").header("Authorization", "Bearer admin-" + UUID.randomUUID()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    /** Os números da resposta, achatados: {@code professionals}, {@code subscriptions.start}, {@code 2026-11.revenue}. */
    private static Map<String, BigDecimal> flatten(String json) {
        Map<String, BigDecimal> values = new HashMap<>();
        values.put("professionals", number(JsonPath.read(json, "$.professionals")));
        Map<String, Object> subscriptions = JsonPath.read(json, "$.subscriptions");
        subscriptions.forEach((key, value) -> values.put("subscriptions." + key, number(value)));
        List<Map<String, Object>> months = JsonPath.read(json, "$.months");
        for (Map<String, Object> month : months) {
            month.forEach((key, value) -> {
                if (!key.equals("month")) {
                    values.put(month.get("month") + "." + key, number(value));
                }
            });
        }
        return values;
    }

    private static BigDecimal number(Object value) {
        return new BigDecimal(value.toString());
    }

    private static Map<String, BigDecimal> delta(Map<String, BigDecimal> before, Map<String, BigDecimal> after) {
        Map<String, BigDecimal> changed = new HashMap<>();
        after.forEach((key, value) -> {
            BigDecimal difference = value.subtract(before.getOrDefault(key, BigDecimal.ZERO));
            if (difference.signum() != 0) {
                changed.put(key, difference.stripTrailingZeros());
            }
        });
        return changed;
    }

    @Test
    void onlyTheAdminReadsTheMetrics() throws Exception {
        mvc.perform(get("/admin/metrics")).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/metrics").header("Authorization", "Bearer conta-" + UUID.randomUUID()))
                .andExpect(status().isForbidden());
    }

    /** A resposta só tem os números: nenhum id, nome ou e-mail, e um mês por item, sem pessoa. */
    @Test
    void theResponseCarriesOnlyCountsAndSumsForTheLastTwelveMonths() throws Exception {
        String json = metrics();

        assertThat((Map<String, Object>) JsonPath.read(json, "$"))
                .containsOnlyKeys("professionals", "subscriptions", "months");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.subscriptions"))
                .containsOnlyKeys("start", "professional", "unlimited", "plus");
        List<Map<String, Object>> months = JsonPath.read(json, "$.months");
        assertThat(months)
                .allSatisfy(month -> assertThat(month)
                        .containsOnlyKeys(
                                "month",
                                "newProfessionals",
                                "newSubscriptions",
                                "revenue",
                                "professionalConversions",
                                "plusConversions",
                                "cancellations"));
        // Os 12 meses terminam no mês atual de São Paulo (novembro), não no de UTC (dezembro).
        assertThat(months)
                .extracting(month -> month.get("month"))
                .containsExactly(
                        "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07",
                        "2026-08", "2026-09", "2026-10", "2026-11");
    }

    @Test
    void theNumbersMatchTheDatabaseWithTheCountingRules() throws Exception {
        Map<String, BigDecimal> before = flatten(metrics());

        // Cadastrada às 01:00 UTC de 01/11, ainda 31/10 em São Paulo: conta em outubro. Paga o Profissional até 2027.
        UUID ana = professional("2026-11-01T01:00:00Z", "PROFESSIONAL", "2027-01-01T00:00:00Z");
        // Assinatura que nasceu em outubro e terminou às 01:00 UTC de 01/12, ainda 30/11 em São Paulo: cancelada em
        // novembro. O período pago continua valendo até o fim.
        String anaSubscription = subscription(ana, "2026-10-31T12:00:00Z", "2026-12-01T01:00:00Z");
        // A primeira cobrança é a conversão (outubro); a segunda só soma receita; a estornada não soma nem converte.
        payment(anaSubscription, ana, "49.90", "2026-10-31T12:00:00Z", null);
        payment(anaSubscription, ana, "49.90", "2026-11-30T12:00:00Z", null);
        payment(anaSubscription, ana, "99.90", "2026-11-20T12:00:00Z", "2026-11-21T12:00:00Z");

        // Cadastrada em novembro; pagou o Ilimitado até 30/11 12:00 UTC, já vencido agora: está no Início.
        professional("2026-11-15T12:00:00Z", "UNLIMITED", "2026-11-30T12:00:00Z");
        // Cadastrada antes da janela de 12 meses: conta só no total e no Início.
        professional("2025-11-30T12:00:00Z", "START", null);
        // Pagou o Profissional até exatamente agora: o período acabou, está no Início (planAt usa "antes do fim").
        professional("2025-06-01T12:00:00Z", "PROFESSIONAL", "2026-12-01T02:00:00Z");
        // Paga o Ilimitado até 2027, com a assinatura do Asaas ainda viva (sem fim): conta no Ilimitado, não cancela.
        UUID caue = professional("2025-06-01T12:00:00Z", "UNLIMITED", "2027-01-01T00:00:00Z");
        subscription(caue, "2025-06-01T12:00:00Z", null);
        // Sem a linha da assinatura (o cadastro sempre a grava, mas a contagem não depende disso): total e Início.
        professionalWithoutSubscription("2025-06-01T12:00:00Z");

        // Cliente que assinou o Plus em setembro (conversão de setembro) e cancelou em novembro; pago até dezembro.
        UUID bia = UUID.randomUUID();
        String biaSubscription = plusSubscription(bia, "2026-09-10T12:00:00Z", "2026-11-05T12:00:00Z");
        plusPayment(biaSubscription, "14.90", "2026-09-10T12:00:00Z", null);
        plusPayment(biaSubscription, "14.90", "2026-10-10T12:00:00Z", null);
        clientPlus(bia, "2026-12-10T12:00:00Z");
        // Assinou de novo em novembro: assinatura nova, mas não é conversão (já tinha pago o Plus).
        String biaAgain = plusSubscription(bia, "2026-11-06T12:00:00Z", null);
        plusPayment(biaAgain, "14.90", "2026-11-06T12:00:00Z", null);
        // Cobrança do Plus estornada: não soma na receita.
        plusPayment(biaAgain, "149.90", "2026-11-07T12:00:00Z", "2026-11-08T12:00:00Z");
        // Outro cliente assina o Plus em novembro: a conversão dele é de novembro, não a da primeira cobrança de outra
        // pessoa.
        String caioSubscription = plusSubscription(UUID.randomUUID(), "2026-11-02T12:00:00Z", null);
        plusPayment(caioSubscription, "14.90", "2026-11-02T12:00:00Z", null);
        // Plus vencido 1 segundo antes de agora: não conta.
        clientPlus(UUID.randomUUID(), "2026-12-01T01:59:59Z");

        Map<String, BigDecimal> changed = delta(before, flatten(metrics()));

        assertThat(changed)
                .containsOnly(
                        Map.entry("professionals", new BigDecimal("6")),
                        Map.entry("subscriptions.start", new BigDecimal("4")),
                        Map.entry("subscriptions.professional", new BigDecimal("1")),
                        Map.entry("subscriptions.unlimited", new BigDecimal("1")),
                        Map.entry("subscriptions.plus", new BigDecimal("1")),
                        Map.entry("2026-09.newSubscriptions", new BigDecimal("1")),
                        Map.entry("2026-09.revenue", new BigDecimal("14.9")),
                        Map.entry("2026-09.plusConversions", new BigDecimal("1")),
                        Map.entry("2026-10.newProfessionals", new BigDecimal("1")),
                        Map.entry("2026-10.newSubscriptions", new BigDecimal("1")),
                        Map.entry("2026-10.revenue", new BigDecimal("64.8")),
                        Map.entry("2026-10.professionalConversions", new BigDecimal("1")),
                        Map.entry("2026-11.newProfessionals", new BigDecimal("1")),
                        Map.entry("2026-11.newSubscriptions", new BigDecimal("2")),
                        Map.entry("2026-11.revenue", new BigDecimal("79.7")),
                        Map.entry("2026-11.plusConversions", new BigDecimal("1")),
                        Map.entry("2026-11.cancellations", new BigDecimal("2")));
    }

    private UUID professional(String createdAt, String plan, String paidUntil) {
        UUID id = professionalWithoutSubscription(createdAt);
        jdbc.sql("insert into subscription (professional_id, plan, paid_until, created_at) values (?, ?, ?, ?)")
                .params(id, plan, at(paidUntil), Timestamp.from(Instant.parse(createdAt)))
                .update();
        return id;
    }

    private UUID professionalWithoutSubscription(String createdAt) {
        UUID id = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        Timestamp created = Timestamp.from(Instant.parse(createdAt));
        jdbc.sql("insert into organization (id, owner_account_id, created_at) values (?, ?, ?)")
                .params(organization, id.toString(), created)
                .update();
        jdbc.sql("insert into professional (id, account_id, type, council, registration_number, registration_category,"
                        + " registration_state, situation, organization_id, role_status, created_at, name)"
                        + " values (?, ?, 'PERSONAL', 'CREF', '123', 'G', 'SP', 'DECLARED', ?, 'ASSIGNED', ?,"
                        + " 'Profissional de teste')")
                .params(id, id.toString(), organization, created)
                .update();
        return id;
    }

    private String subscription(UUID professional, String createdAt, String endedAt) {
        String checkout = "chk_" + UUID.randomUUID();
        String subscription = "sub_" + UUID.randomUUID();
        jdbc.sql("insert into payment_checkout (id, link, professional_id, plan, value, created_at)"
                        + " values (?, 'https://sandbox.asaas.com/teste', ?, 'PROFESSIONAL', 49.90, ?)")
                .params(checkout, professional, Timestamp.from(Instant.parse(createdAt)))
                .update();
        jdbc.sql("insert into payment_subscription (id, checkout_id, professional_id, plan, created_at, ended_at)"
                        + " values (?, ?, ?, 'PROFESSIONAL', ?, ?)")
                .params(subscription, checkout, professional, Timestamp.from(Instant.parse(createdAt)), at(endedAt))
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
                        Timestamp.from(Instant.parse(confirmedAt)),
                        at(refundedAt))
                .update();
    }

    private String plusSubscription(UUID client, String linkedAt, String endedAt) {
        String checkout = "chk_" + UUID.randomUUID();
        String subscription = "sub_" + UUID.randomUUID();
        jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values (?, 'https://sandbox.asaas.com/teste', ?, 'MONTHLY', 14.90, ?)")
                .params(checkout, client, Timestamp.from(Instant.parse(linkedAt)))
                .update();
        jdbc.sql("insert into plus_subscription (id, checkout_id, client_id, linked_at, ended_at)"
                        + " values (?, ?, ?, ?, ?)")
                .params(subscription, checkout, client, Timestamp.from(Instant.parse(linkedAt)), at(endedAt))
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
                        Timestamp.from(Instant.parse(confirmedAt)),
                        at(refundedAt))
                .update();
    }

    private void clientPlus(UUID client, String paidUntil) {
        jdbc.sql("insert into client_plus (client_id, paid_until, updated_at) values (?, ?, ?)")
                .params(client, Timestamp.from(Instant.parse(paidUntil)), Timestamp.from(NOW))
                .update();
    }

    private static Timestamp at(String instant) {
        return instant == null ? null : Timestamp.from(Instant.parse(instant));
    }
}

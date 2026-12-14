package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.professional.Professional;
import com.fithub.account.domain.professional.ProfessionalRoles;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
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
 * Pagamento da assinatura pelo checkout do Asaas (DEV-0100), ponta a ponta com o Asaas simulado: o checkout do plano
 * escolhido com o preço do catálogo (DEV-0232), o webhook autenticado e idempotente e o período pago estendido como o
 * plano da assinatura.
 */
@TestPropertySource(
        properties = {
            "fithub.professional.role-retry.enabled=false",
            "fithub.payment.asaas.webhook-token=" + SubscriptionPaymentTest.TOKEN
        })
class SubscriptionPaymentTest extends ServiceIntegrationTest {

    static final String TOKEN = "token-de-teste-do-webhook-com-mais-de-32-caracteres";
    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    FakeAsaas asaas;

    @Autowired
    TransactionOperations transaction;

    @TestConfiguration
    static class Fakes {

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
                        // A conta "sem-papel-" não tem o papel client, para os testes do Plus (DEV-0302).
                        .claim(
                                "realm_access",
                                Map.of("roles", token.startsWith("conta-sem-papel-") ? List.of() : List.of("client")))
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

        @Bean
        @Primary
        FakeAsaas fakeAsaas() {
            return new FakeAsaas();
        }
    }

    /** Asaas simulado: guarda os checkouts e as trocas de valor, e responde o checkoutSession das assinaturas. */
    static class FakeAsaas implements PaymentGateway {
        final List<Map<String, Object>> checkouts = new CopyOnWriteArrayList<>();
        final List<Map<String, Object>> plusCheckouts = new CopyOnWriteArrayList<>();
        final List<Map<String, Object>> valueChanges = new CopyOnWriteArrayList<>();
        final List<String> cancels = new CopyOnWriteArrayList<>();
        final Map<String, String> checkoutOfSubscription = new ConcurrentHashMap<>();
        volatile Duration createDelay = Duration.ZERO;

        private static void sleep(Duration delay) {
            try {
                Thread.sleep(delay);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }

        @Override
        public Checkout createCheckout(UUID professionalId, BigDecimal value, LocalDate firstDueDate) {
            // Demora como a API real, para dois pedidos simultâneos se cruzarem antes de gravar o checkout.
            sleep(createDelay);
            String id = "chk_" + UUID.randomUUID();
            checkouts.add(Map.of("id", id, "professional", professionalId, "value", value, "due", firstDueDate));
            return new Checkout(id, "https://sandbox.asaas.com/checkoutSession/show?id=" + id);
        }

        @Override
        public Checkout createPlusCheckout(
                UUID clientId, PlusPlan.Cycle cycle, BigDecimal value, LocalDate firstDueDate) {
            sleep(createDelay);
            String id = "chk_plus_" + UUID.randomUUID();
            plusCheckouts.add(
                    Map.of("id", id, "client", clientId, "cycle", cycle, "value", value, "due", firstDueDate));
            return new Checkout(id, "https://sandbox.asaas.com/checkoutSession/show?id=" + id);
        }

        @Override
        public Optional<String> checkoutOf(String subscriptionId) {
            return Optional.ofNullable(checkoutOfSubscription.get(subscriptionId));
        }

        @Override
        public void changeValue(String subscriptionId, BigDecimal value) {
            valueChanges.add(Map.of("subscription", subscriptionId, "value", value));
        }

        @Override
        public void cancel(String subscriptionId) {
            cancels.add(subscriptionId);
        }
    }

    @BeforeEach
    void reset() {
        asaas.checkouts.clear();
        asaas.plusCheckouts.clear();
        asaas.valueChanges.clear();
        asaas.cancels.clear();
        asaas.createDelay = Duration.ZERO;
    }

    // --- Checkout ---

    @Test
    void checkoutChargesThePriceOfTheChosenPlanWithTheFirstChargeToday() throws Exception {
        String account = registered();

        checkout(account, "PROFESSIONAL")
                .andExpect(status().isCreated())
                .andExpect(
                        jsonPath("$.checkoutUrl").value(org.hamcrest.Matchers.startsWith("https://sandbox.asaas.com/")))
                .andExpect(jsonPath("$.value").value(49.9))
                .andExpect(jsonPath("$.plan").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.launchPrice").value(false));

        Map<String, Object> created = asaas.checkouts.getFirst();
        assertThat(created.get("professional")).isEqualTo(UUID.fromString(account));
        assertThat((BigDecimal) created.get("value")).isEqualByComparingTo("49.90");
        // Sem teste grátis (DEV-0230), a primeira cobrança vence hoje.
        assertThat(created.get("due")).isEqualTo(LocalDate.now(ZONE));
        assertThat(checkoutPlan((String) created.get("id"))).isEqualTo("PROFESSIONAL");
    }

    @Test
    void theUnlimitedCheckoutChargesTheUnlimitedPrice() throws Exception {
        String account = registered();

        checkout(account, "UNLIMITED")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.value").value(99.9))
                .andExpect(jsonPath("$.plan").value("UNLIMITED"));

        assertThat((BigDecimal) asaas.checkouts.getFirst().get("value")).isEqualByComparingTo("99.90");
        assertThat(checkoutPlan((String) asaas.checkouts.getFirst().get("id"))).isEqualTo("UNLIMITED");
    }

    // A tela atual ainda não escolhe o plano (DEV-0301): sem corpo, ou sem plano, o checkout é o do Ilimitado.
    @Test
    void aCheckoutWithoutPlanSellsTheUnlimited() throws Exception {
        checkout(registered())
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.value").value(99.9));
        checkoutWithBody(registered(), "{}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.plan").value("UNLIMITED"));
    }

    @Test
    void theFreePlanAndAnUnknownPlanAreBadRequestsWithoutCheckout() throws Exception {
        String account = registered();

        checkout(account, "START")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Plano sem checkout"));
        checkout(account, "GOLD").andExpect(status().isBadRequest());

        assertThat(asaas.checkouts).isEmpty();
    }

    // Trocar de plano com um checkout aberto não cria outro: o link aberto continua pagável, e dois gerariam duas
    // assinaturas. A resposta diz o plano do checkout reaproveitado.
    @Test
    void anOpenCheckoutIsReusedWithItsOwnPlan() throws Exception {
        String account = registered();
        checkout(account, "PROFESSIONAL").andExpect(status().isCreated());

        checkout(account, "UNLIMITED")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.plan").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.value").value(49.9));

        assertThat(asaas.checkouts).hasSize(1);
    }

    @Test
    void aConfirmedPaymentCountsAsThePlanOfTheSubscription() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account, "PROFESSIONAL");

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        LocalDate.now(ZONE).plusDays(10).toString()))
                .andExpect(status().isOk());

        assertThat(jdbc.sql("select plan from subscription where professional_id = ?")
                        .param(UUID.fromString(account))
                        .query(String.class)
                        .single())
                .isEqualTo("PROFESSIONAL");
        // O AssinaturaAlterada e o GET levam o limite do Profissional.
        assertThat(jdbc.sql("select payload ->> 'maxActiveClients' from fithub_outbox_event"
                                + " where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = ?"
                                + " order by sequence desc limit 1")
                        .param(account)
                        .query(String.class)
                        .single())
                .isEqualTo("15");
        mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.status").value("ACTIVE"))
                .andExpect(jsonPath("$.maxActiveClients").value(15));
    }

    @Test
    void anActiveSubscriptionDoesNotGetANewCheckout() throws Exception {
        String account = registered();
        jdbc.sql("update subscription set paid_until = now() + interval '10 days' where professional_id = ?")
                .param(UUID.fromString(account))
                .update();

        checkout(account)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Assinatura ativa"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_ACTIVE"));

        assertThat(asaas.checkouts).isEmpty();
    }

    @Test
    void anAccountWithoutProfessionalRegistrationGets404() throws Exception {
        checkout(UUID.randomUUID().toString()).andExpect(status().isNotFound());

        assertThat(asaas.checkouts).isEmpty();
    }

    // --- Webhook ---

    @Test
    void theWebhookWithoutTheRightTokenIsRefusedWithoutEffect() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String event = "evt_" + UUID.randomUUID();
        String body = paymentEvent(event, "PAYMENT_CONFIRMED", "pay_x", subscription, "2026-12-10");

        mvc.perform(post("/webhooks/asaas")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/webhooks/asaas")
                        .header("asaas-access-token", TOKEN + "x")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());

        assertThat(paidUntil(account)).isNull();
        // O banco é compartilhado com as outras classes de teste: confere só esta cobrança.
        assertThat(jdbc.sql("select count(*) from subscription_payment where payment_id = 'pay_x'")
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    @Test
    void aConfirmedPaymentExtendsThePaidPeriodToTheNextDueDateOnceEvenIfDeliveredAgain() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String event = "evt_" + UUID.randomUUID();
        String body = paymentEvent(event, "PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), subscription, "2026-12-10");
        long eventsBefore = subscriptionEvents(account);

        webhook(body).andExpect(status().isOk());
        webhook(body).andExpect(status().isOk());

        // Paga o ciclo de 10/12 até o vencimento seguinte, 10/01, com 1 dia de folga para a próxima cobrança.
        Instant expected = LocalDate.of(2027, 1, 11).atStartOfDay(ZONE).toInstant();
        assertThat(paidUntil(account)).isEqualTo(expected);
        // O checkout sem plano vende o Ilimitado (DEV-0232).
        assertThat(jdbc.sql("select plan from subscription where professional_id = ?")
                        .param(UUID.fromString(account))
                        .query(String.class)
                        .single())
                .isEqualTo("UNLIMITED");
        assertThat(subscriptionEvents(account) - eventsBefore).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from subscription_payment where subscription_id = ?")
                        .param(subscription)
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
    }

    @Test
    void aReceivedPaymentWithoutTheConfirmedEventAlsoExtendsThePaidPeriod() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_RECEIVED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        "2026-12-10"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account))
                .isEqualTo(LocalDate.of(2027, 1, 11).atStartOfDay(ZONE).toInstant());
    }

    @Test
    void theReceivedEventOfAnAlreadyConfirmedPaymentChangesNothing() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String payment = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, "2026-12-10"));
        long eventsBefore = subscriptionEvents(account);

        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_RECEIVED", payment, subscription, "2026-12-10"))
                .andExpect(status().isOk());

        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);
    }

    @Test
    void anOlderPaymentArrivingLaterNeverShortensThePaidPeriod() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        webhook(paymentEvent(
                "evt_" + UUID.randomUUID(),
                "PAYMENT_CONFIRMED",
                "pay_" + UUID.randomUUID(),
                subscription,
                "2027-01-10"));

        webhook(paymentEvent(
                "evt_" + UUID.randomUUID(),
                "PAYMENT_CONFIRMED",
                "pay_" + UUID.randomUUID(),
                subscription,
                "2026-12-10"));

        assertThat(paidUntil(account))
                .isEqualTo(LocalDate.of(2027, 2, 11).atStartOfDay(ZONE).toInstant());
    }

    @Test
    void aPaymentOfASubscriptionWithoutAFithubCheckoutIsIgnored() throws Exception {
        String account = registered();

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        "sub_" + UUID.randomUUID(),
                        "2026-12-10"))
                .andExpect(status().isOk());
        // Cobrança avulsa, sem assinatura.
        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        null,
                        "2026-12-10"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isNull();
    }

    @Test
    void anEventWithoutTypeIsABadRequest() throws Exception {
        webhook("{\"payment\": {\"id\": \"pay_y\"}}").andExpect(status().isBadRequest());
    }

    @Test
    void otherEventsAreAcceptedAndChangeNothing() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_OVERDUE",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        "2026-12-10"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isNull();
    }

    // --- Estorno e chargeback (DEV-0182): o período pago termina no momento do evento ---
    // O estorno compara com o relógio de verdade, então os vencimentos são relativos a hoje: com uma data fixa, o
    // período pago já teria terminado um dia, e o estorno não teria o que encerrar (Code Review do PR #360).

    // DEV-0247: com a linha travada por outra transação (como a republicação dos limites), o pagamento e o estorno
    // esperam, e o evento deles sai com o instante de depois da espera: mais novo que o da republicação.
    // "Igual ou depois" da soltura da trava: no Windows, o relógio da JVM tem resolução grossa, e o instante do evento
    // pode cair no mesmo tique (DEV-0293). A republicação gravou antes da soltura, então isso já prova que é mais novo.
    @Test
    void aPaymentAndARefundThatWaitForTheRowWriteANewerEvent() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String payment = "pay_" + UUID.randomUUID();
        String due = LocalDate.now(ZONE).plusDays(10).toString();

        Instant afterConfirmedWait = afterWaitingForTheRow(
                account, paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, due));
        assertThat(lastEventAt(account)).isAfterOrEqualTo(afterConfirmedWait);

        Instant afterRefundWait = afterWaitingForTheRow(
                account, paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_REFUNDED", payment, subscription, due));
        assertThat(lastEventAt(account)).isAfterOrEqualTo(afterRefundWait);
    }

    /** Trava a linha da assinatura, manda o webhook, espera, e devolve o instante em que a trava saiu. */
    private Instant afterWaitingForTheRow(String account, String body) throws Exception {
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> lock = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("select 1 from subscription where professional_id = ? for update")
                        .param(UUID.fromString(account))
                        .query(Integer.class)
                        .single();
                locked.countDown();
                try {
                    release.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> webhook = pool.submit(() -> {
                webhook(body).andExpect(status().isOk());
                return null;
            });
            Thread.sleep(500);
            assertThat(webhook.isDone()).isFalse();
            Instant released = Instant.now();
            release.countDown();
            lock.get(10, TimeUnit.SECONDS);
            webhook.get(10, TimeUnit.SECONDS);
            return released;
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    private Instant lastEventAt(String account) {
        return Instant.parse(jdbc.sql("select payload ->> 'occurredAt' from fithub_outbox_event"
                        + " where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = ?"
                        + " order by sequence desc limit 1")
                .param(account)
                .query(String.class)
                .single());
    }

    @Test
    void aRefundEndsThePaidPeriodNowOnlyOnceEvenWithAChargebackOfTheSamePaymentAfterIt() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String payment = "pay_" + UUID.randomUUID();
        LocalDate due = LocalDate.now(ZONE).plusDays(10);
        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, due.toString()));
        assertThat(paidUntil(account)).isEqualTo(paidThrough(due));
        long eventsBefore = subscriptionEvents(account);
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_REFUNDED", payment, subscription, due.toString()))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isBetween(before, Instant.now());
        assertThat(subscriptionEvents(account) - eventsBefore).isEqualTo(1);
        assertThat(jdbc.sql(
                                "select count(*) from subscription_payment where payment_id = ? and refunded_at is not null")
                        .param(payment)
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);

        // A pessoa assina de novo e paga outra cobrança. O estorno repetido e o chargeback da cobrança antiga, que o
        // Asaas pode entregar depois, não encerram o período novo.
        LocalDate renewal = due.plusMonths(1);
        webhook(paymentEvent(
                "evt_" + UUID.randomUUID(),
                "PAYMENT_CONFIRMED",
                "pay_" + UUID.randomUUID(),
                subscription,
                renewal.toString()));
        assertThat(paidUntil(account)).isEqualTo(paidThrough(renewal));
        long eventsAfterRenewal = subscriptionEvents(account);
        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_REFUNDED", payment, subscription, due.toString()))
                .andExpect(status().isOk());
        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CHARGEBACK_REQUESTED",
                        payment,
                        subscription,
                        due.toString()))
                .andExpect(status().isOk());
        assertThat(paidUntil(account)).isEqualTo(paidThrough(renewal));
        assertThat(subscriptionEvents(account)).isEqualTo(eventsAfterRenewal);
    }

    @Test
    void bothChargebackEventsAlsoEndThePaidPeriod() throws Exception {
        for (String type : List.of("PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE")) {
            String account = registered();
            String subscription = paidCheckout(account);
            String payment = "pay_" + UUID.randomUUID();
            String due = LocalDate.now(ZONE).plusDays(10).toString();
            webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, due));
            Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

            webhook(paymentEvent("evt_" + UUID.randomUUID(), type, payment, subscription, due))
                    .andExpect(status().isOk());

            assertThat(paidUntil(account)).as(type).isBetween(before, Instant.now());
        }
    }

    @Test
    void theConfirmationDeliveredAgainAfterTheRefundDoesNotReopenThePaidPeriod() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String payment = "pay_" + UUID.randomUUID();
        String due = LocalDate.now(ZONE).plusDays(10).toString();
        String confirmed = paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, due);
        webhook(confirmed);
        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_REFUNDED", payment, subscription, due));
        Instant ended = paidUntil(account);
        assertThat(ended).isBefore(Instant.now().plusSeconds(1));

        webhook(confirmed).andExpect(status().isOk());

        assertThat(paidUntil(account)).isEqualTo(ended);
    }

    @Test
    void theRefundOfAPaymentThatWasNeverRecordedChangesNothing() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        LocalDate due = LocalDate.now(ZONE).plusDays(10);
        webhook(paymentEvent(
                "evt_" + UUID.randomUUID(),
                "PAYMENT_CONFIRMED",
                "pay_" + UUID.randomUUID(),
                subscription,
                due.toString()));
        long eventsBefore = subscriptionEvents(account);

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_REFUNDED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        due.toString()))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isEqualTo(paidThrough(due));
        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);
    }

    @Test
    void theRefundOfAPeriodThatAlreadyEndedNeverMovesItForward() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        String payment = "pay_" + UUID.randomUUID();
        // Ciclo de 10/01/2026: o período pago terminou em 11/02/2026, antes do estorno.
        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", payment, subscription, "2026-01-10"));
        long eventsBefore = subscriptionEvents(account);

        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_REFUNDED", payment, subscription, "2026-01-10"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account))
                .isEqualTo(LocalDate.of(2026, 2, 11).atStartOfDay(ZONE).toInstant());
        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);
    }

    /** O fim do período pago por uma cobrança: o vencimento seguinte, com 1 dia de folga. */
    private static Instant paidThrough(LocalDate due) {
        return due.plusMonths(1).plusDays(1).atStartOfDay(ZONE).toInstant();
    }

    // --- Troca de plano (DEV-0300, decisão do Tito em 07/12/2026) ---

    @Test
    void goingUpTakesEffectNowAndChangesTheAsaasValueOnlyOnce() throws Exception {
        String account = registered();
        String subscription = activeSubscription(account, "PROFESSIONAL");
        Instant paidUntil = paidUntil(account);
        long eventsBefore = subscriptionEvents(account);
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        Instant effectiveAt = effectiveAt(changePlan(account, "UNLIMITED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.changed").value(true))
                .andExpect(jsonPath("$.maxActiveClients").doesNotExist()));

        // Subir vale agora, não no fim do período pago.
        assertThat(effectiveAt).isBetween(before, Instant.now());

        assertThat(asaas.valueChanges).hasSize(1);
        assertThat(asaas.valueChanges.getFirst().get("subscription")).isEqualTo(subscription);
        assertThat((BigDecimal) asaas.valueChanges.getFirst().get("value")).isEqualByComparingTo("99.90");
        assertThat(subscriptionPlan(account)).isEqualTo("UNLIMITED");
        assertThat(paidUntil(account)).isEqualTo(paidUntil);
        // O limite maior vale agora: o evento novo sai sem limite (Ilimitado).
        assertThat(subscriptionEvents(account) - eventsBefore).isEqualTo(1);
        assertThat(lastEventLimit(account)).isNull();
        assertThat(lastEventAt(account)).isAfterOrEqualTo(before);

        // A troca pedida de novo não muda nada, nem no Asaas.
        changePlan(account, "UNLIMITED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(false));
        assertThat(asaas.valueChanges).hasSize(1);
        assertThat(subscriptionEvents(account) - eventsBefore).isEqualTo(1);
    }

    @Test
    void goingDownKeepsThePlanUntilTheEndOfThePaidPeriod() throws Exception {
        String account = registered();
        String subscription = activeSubscription(account, "UNLIMITED");
        Instant paidUntil = paidUntil(account);
        long eventsBefore = subscriptionEvents(account);

        changePlan(account, "PROFESSIONAL")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.effectiveAt").value(paidUntil.toString()))
                .andExpect(jsonPath("$.maxActiveClients").value(15))
                .andExpect(jsonPath("$.changed").value(true));

        assertThat((BigDecimal) asaas.valueChanges.getFirst().get("value")).isEqualByComparingTo("49.90");
        assertThat(subscriptionPlan(account)).isEqualTo("UNLIMITED");
        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);
        changePlan(account, "PROFESSIONAL").andExpect(jsonPath("$.changed").value(false));
        assertThat(asaas.valueChanges).hasSize(1);

        // A cobrança do período seguinte, já no valor menor, estende o período no plano novo.
        LocalDate next = LocalDate.now(ZONE).plusDays(10).plusMonths(1);
        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        next.toString()))
                .andExpect(status().isOk());
        assertThat(subscriptionPlan(account)).isEqualTo("PROFESSIONAL");
        assertThat(lastEventLimit(account)).isEqualTo("15");
    }

    // DEV-0301: o GET traz o preço e o limite de cada plano e o plano que a assinatura do Asaas cobra, para a tela.
    @Test
    void theSubscriptionShowsThePlansAndThePlanTheAsaasCharges() throws Exception {
        String account = registered();
        mySubscription(account)
                .andExpect(jsonPath("$.billingPlan").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.plans[0].plan").value("START"))
                .andExpect(jsonPath("$.plans[0].price").value(0.0))
                // O registro ainda não foi conferido: o Início não libera clientes (FR-60).
                .andExpect(jsonPath("$.plans[0].maxActiveClients").value(0))
                .andExpect(jsonPath("$.plans[1].plan").value("PROFESSIONAL"))
                .andExpect(jsonPath("$.plans[1].price").value(49.9))
                .andExpect(jsonPath("$.plans[1].maxActiveClients").value(15))
                .andExpect(jsonPath("$.plans[2].plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.plans[2].price").value(99.9))
                .andExpect(jsonPath("$.plans[2].maxActiveClients").value(org.hamcrest.Matchers.nullValue()));
        activeSubscription(account, "UNLIMITED");

        changePlan(account, "PROFESSIONAL").andExpect(status().isOk());
        // Descida agendada: vale o Ilimitado, e o Asaas já cobra o Profissional.
        mySubscription(account)
                .andExpect(jsonPath("$.plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.billingPlan").value("PROFESSIONAL"));

        changePlan(account, "START").andExpect(status().isOk());
        mySubscription(account)
                .andExpect(jsonPath("$.plan").value("UNLIMITED"))
                .andExpect(jsonPath("$.billingPlan").value(org.hamcrest.Matchers.nullValue()));
    }

    private ResultActions mySubscription(String account) throws Exception {
        return mvc.perform(get("/professionals/me/subscription").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isOk());
    }

    // A troca de uma conta não mexe em outra: a assinatura da outra conta, gravada no próprio teste, fica como estava.
    @Test
    void aPlanChangeOnlyTouchesTheOwnSubscriptions() throws Exception {
        String other = registered();
        String otherSubscription = activeSubscription(other, "PROFESSIONAL");
        String account = registered();
        activeSubscription(account, "PROFESSIONAL");

        changePlan(account, "UNLIMITED").andExpect(status().isOk());

        assertThat(subscriptionPlan(account)).isEqualTo("UNLIMITED");
        assertThat(subscriptionPlan(other)).isEqualTo("PROFESSIONAL");
        assertThat(jdbc.sql("select plan from payment_subscription where id = ?")
                        .param(otherSubscription)
                        .query(String.class)
                        .single())
                .isEqualTo("PROFESSIONAL");
    }

    // Desistir da descida antes do fim do período volta o valor, sem evento: o plano em vigor não mudou.
    @Test
    void goingBackUpBeforeTheEndOfThePeriodUndoesTheDowngrade() throws Exception {
        String account = registered();
        activeSubscription(account, "UNLIMITED");
        changePlan(account, "PROFESSIONAL").andExpect(status().isOk());
        long eventsBefore = subscriptionEvents(account);

        changePlan(account, "UNLIMITED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(true));

        assertThat(asaas.valueChanges).hasSize(2);
        assertThat((BigDecimal) asaas.valueChanges.getLast().get("value")).isEqualByComparingTo("99.90");
        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);
    }

    @Test
    void backToStartCancelsInTheAsaasAndTheCheckoutReopensAfterThePeriod() throws Exception {
        String account = registered();
        String subscription = activeSubscription(account, "PROFESSIONAL");
        Instant paidUntil = paidUntil(account);

        changePlan(account, "START")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.effectiveAt").value(paidUntil.toString()))
                .andExpect(jsonPath("$.changed").value(true));

        assertThat(asaas.cancels).containsExactly(subscription);
        assertThat(paidUntil(account)).isEqualTo(paidUntil);
        assertThat(subscriptionPlan(account)).isEqualTo("PROFESSIONAL");
        Timestamp endedAt = subscriptionEndedAt(subscription);
        assertThat(endedAt).isNotNull();
        // O SUBSCRIPTION_DELETED que o Asaas manda depois não muda o fim gravado na volta ao Início (DEV-0357).
        webhook(subscriptionEvent("SUBSCRIPTION_DELETED", subscription)).andExpect(status().isOk());
        assertThat(subscriptionEndedAt(subscription)).isEqualTo(endedAt);
        changePlan(account, "START")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(false));
        assertThat(asaas.cancels).hasSize(1);
        // O plano pago vale até o fim do período; depois, o checkout abre de novo.
        checkout(account).andExpect(status().isConflict());
        jdbc.sql("update subscription set paid_until = now() - interval '1 minute' where professional_id = ?")
                .param(UUID.fromString(account))
                .update();
        checkout(account, "PROFESSIONAL").andExpect(status().isCreated());
    }

    // Com a cobrança atrasada (sem período valendo), subir só troca o valor: o plano em vigor é o Início, sem evento.
    @Test
    void goingUpWithoutAPaidPeriodOnlyChangesTheAsaasValue() throws Exception {
        String account = registered();
        activeSubscription(account, "PROFESSIONAL");
        jdbc.sql("update subscription set paid_until = now() - interval '1 minute' where professional_id = ?")
                .param(UUID.fromString(account))
                .update();
        long eventsBefore = subscriptionEvents(account);

        changePlan(account, "UNLIMITED")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(true));

        assertThat(asaas.valueChanges).hasSize(1);
        assertThat(subscriptionPlan(account)).isEqualTo("PROFESSIONAL");
        assertThat(subscriptionEvents(account)).isEqualTo(eventsBefore);

        // Sem período valendo, voltar ao Início vale agora, não no fim do período que já passou.
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        assertThat(effectiveAt(changePlan(account, "START").andExpect(status().isOk())))
                .isBetween(before, Instant.now());
    }

    private static Instant effectiveAt(ResultActions result) throws Exception {
        return Instant.parse(com.jayway.jsonpath.JsonPath.read(
                result.andReturn().getResponse().getContentAsString(), "$.effectiveAt"));
    }

    @Test
    void aPaidPlanWithoutAsaasSubscriptionGoesThroughTheCheckout() throws Exception {
        // A assinatura viva de outra conta, gravada aqui, não serve a esta.
        activeSubscription(registered(), "PROFESSIONAL");
        String account = registered();

        changePlan(account, "UNLIMITED")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Sem assinatura"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_NOT_FOUND"));
        // Sem assinatura, voltar ao Início não tem o que cancelar.
        changePlan(account, "START")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.changed").value(false));

        assertThat(asaas.valueChanges).isEmpty();
        assertThat(asaas.cancels).isEmpty();
    }

    @Test
    void aPlanChangeWithoutPlanOrWithoutRegistrationIsRefused() throws Exception {
        String account = registered();

        changePlanWithBody(account, "{}").andExpect(status().isBadRequest());
        changePlan(account, "GOLD").andExpect(status().isBadRequest());
        changePlan(UUID.randomUUID().toString(), "UNLIMITED").andExpect(status().isNotFound());
    }

    /** Assina o plano e confirma a primeira cobrança, com vencimento daqui a 10 dias. */
    private String activeSubscription(String account, String plan) throws Exception {
        String subscription = paidCheckout(account, plan);
        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        LocalDate.now(ZONE).plusDays(10).toString()))
                .andExpect(status().isOk());
        assertThat(subscriptionPlan(account)).isEqualTo(plan);
        return subscription;
    }

    private ResultActions changePlan(String account, String plan) throws Exception {
        return changePlanWithBody(account, "{\"plan\": \"" + plan + "\"}");
    }

    private ResultActions changePlanWithBody(String account, String body) throws Exception {
        return mvc.perform(put("/professionals/me/subscription/plan")
                .header("Authorization", "Bearer conta-" + account)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private String subscriptionPlan(String account) {
        return jdbc.sql("select plan from subscription where professional_id = ?")
                .param(UUID.fromString(account))
                .query(String.class)
                .single();
    }

    private String lastEventLimit(String account) {
        return jdbc.sql("select payload ->> 'maxActiveClients' from fithub_outbox_event"
                        + " where routing_key = 'account.subscription-changed.v1' and payload ->> 'professionalId' = ?"
                        + " order by sequence desc limit 1")
                .param(account)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    // --- Um checkout por vez (Code Review do PR #328) ---

    @Test
    void aSecondCheckoutReusesTheOpenOne() throws Exception {
        String account = registered();

        String first = checkoutUrl(account);
        String second = checkoutUrl(account);

        assertThat(second).isEqualTo(first);
        assertThat(asaas.checkouts).hasSize(1);
    }

    @Test
    void anOpenCheckoutOlderThanTheReuseWindowIsReplaced() throws Exception {
        String account = registered();
        String first = checkoutUrl(account);
        jdbc.sql(
                        "update payment_checkout set created_at = now() - interval '23 hours 1 minute' where professional_id = ?")
                .param(UUID.fromString(account))
                .update();

        String second = checkoutUrl(account);

        assertThat(second).isNotEqualTo(first);
        assertThat(asaas.checkouts).hasSize(2);
    }

    @Test
    void anOpenCheckoutInsideTheReuseWindowIsReused() throws Exception {
        String account = registered();
        String first = checkoutUrl(account);
        jdbc.sql(
                        "update payment_checkout set created_at = now() - interval '22 hours 59 minutes' where professional_id = ?")
                .param(UUID.fromString(account))
                .update();

        assertThat(checkoutUrl(account)).isEqualTo(first);
    }

    @Test
    void twoSimultaneousCheckoutsOfTheSameProfessionalCreateOnlyOne() throws Exception {
        String account = registered();
        asaas.createDelay = Duration.ofMillis(300);

        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> checkoutUrl(account));
            var second = pool.submit(() -> checkoutUrl(account));

            assertThat(first.get()).isEqualTo(second.get());
        }
        assertThat(asaas.checkouts).hasSize(1);
    }

    // Grava direto no banco: a aplicação nunca cria checkout de valor zero, a guarda é a CHECK da V7.
    @Test
    void theDatabaseRefusesACheckoutWithoutValue() throws Exception {
        String account = registered();
        checkout(account).andExpect(status().isCreated());
        Object professional = asaas.checkouts.getLast().get("professional");

        assertThatThrownBy(() -> jdbc.sql(
                                "insert into payment_checkout (id, link, professional_id, plan, value, created_at)"
                                        + " values (?, 'https://asaas.test/c', ?, 'UNLIMITED', 0, now())")
                        .params("chk_" + UUID.randomUUID(), professional)
                        .update())
                .hasMessageContaining("ck_payment_checkout_value");
    }

    @Test
    void anotherProfessionalsOpenCheckoutIsNotReused() throws Exception {
        String one = registered();
        String other = registered();

        assertThat(checkoutUrl(other)).isNotEqualTo(checkoutUrl(one));
    }

    @Test
    void whileTheAsaasSubscriptionLivesThereIsNoNewCheckout() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);

        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription)).andExpect(status().isOk());
        checkout(account)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Assinatura em andamento"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_IN_PROGRESS"));

        assertThat(asaas.checkouts).hasSize(1);
        // A assinatura viva é só da conta dela.
        checkout(registered()).andExpect(status().isCreated());
    }

    @Test
    void afterTheAsaasSubscriptionIsDeletedANewCheckoutIsAllowed() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription));

        webhook(subscriptionEvent("SUBSCRIPTION_DELETED", subscription)).andExpect(status().isOk());

        checkout(account).andExpect(status().isCreated());
        assertThat(asaas.checkouts).hasSize(2);
    }

    @Test
    void afterTheAsaasSubscriptionIsInactivatedANewCheckoutIsAllowed() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription));

        webhook(subscriptionEvent("SUBSCRIPTION_INACTIVATED", subscription)).andExpect(status().isOk());

        checkout(account).andExpect(status().isCreated());
    }

    @Test
    void aSubscriptionCreatedWithoutAFithubCheckoutIsIgnored() throws Exception {
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", "sub_" + UUID.randomUUID()))
                .andExpect(status().isOk());
    }

    // --- Evento incompleto não vira erro (Code Review do PR #328) ---

    @Test
    void aSubscriptionEventWithoutTheSubscriptionIsIgnored() throws Exception {
        webhook("""
                        {"id": "evt_%s", "event": "SUBSCRIPTION_CREATED"}
                        """.formatted(UUID.randomUUID())).andExpect(status().isOk());
    }

    @Test
    void aConfirmedPaymentEventWithoutThePaymentIsIgnored() throws Exception {
        webhook("""
                        {"id": "evt_%s", "event": "PAYMENT_CONFIRMED"}
                        """.formatted(UUID.randomUUID())).andExpect(status().isOk());
    }

    // DEV-0182, QA do PR #360: sem o objeto da cobrança, o estorno não derruba o webhook (um 500 faria o Asaas
    // reentregar sem fim).
    @Test
    void aRefundEventWithoutThePaymentIsIgnored() throws Exception {
        for (String type : List.of("PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CHARGEBACK_DISPUTE")) {
            webhook("""
                            {"id": "evt_%s", "event": "%s"}
                            """.formatted(UUID.randomUUID(), type)).andExpect(status().isOk());
        }
    }

    @Test
    void aConfirmedPaymentWithoutIdOrDueDateIsIgnored() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);

        webhook(paymentEvent("evt_" + UUID.randomUUID(), "PAYMENT_CONFIRMED", null, subscription, "2026-12-10"))
                .andExpect(status().isOk());
        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        subscription,
                        null))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isNull();
    }

    @Test
    void aConfirmedPaymentWithoutValueIsIgnored() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);

        webhook(paymentEvent(
                                "evt_" + UUID.randomUUID(),
                                "PAYMENT_CONFIRMED",
                                "pay_" + UUID.randomUUID(),
                                subscription,
                                "2026-12-10")
                        .replace("\"value\": 150.00", "\"value\": null"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isNull();
    }

    // Grava direto no banco: as chaves da V7 recusam linha duplicada ou órfã, que a aplicação nunca grava.
    @Test
    void theDatabaseRefusesDuplicateOrOrphanPaymentRows() throws Exception {
        String account = registered();
        checkout(account).andExpect(status().isCreated());
        String checkoutId = (String) asaas.checkouts.getLast().get("id");
        UUID professional = (UUID) asaas.checkouts.getLast().get("professional");
        UUID stranger = UUID.randomUUID();
        String subscription = "sub_" + UUID.randomUUID();
        insertSubscription(subscription, checkoutId, professional);
        String other = "chk_" + UUID.randomUUID();
        insertCheckout(other, professional);

        assertRefusedBy("payment_checkout_pkey", () -> insertCheckout(checkoutId, professional));
        assertRefusedBy(
                "payment_checkout_professional_id_fkey", () -> insertCheckout("chk_" + UUID.randomUUID(), stranger));
        assertRefusedBy("payment_subscription_pkey", () -> insertSubscription(subscription, other, professional));
        assertRefusedBy(
                "payment_subscription_checkout_id_fkey",
                () -> insertSubscription("sub_" + UUID.randomUUID(), "chk_" + UUID.randomUUID(), professional));
        assertRefusedBy(
                "payment_subscription_professional_id_fkey",
                () -> insertSubscription("sub_" + UUID.randomUUID(), other, stranger));
        assertRefusedBy(
                "subscription_payment_subscription_id_fkey",
                () -> insertPayment("pay_" + UUID.randomUUID(), "sub_" + UUID.randomUUID(), professional));
        assertRefusedBy(
                "subscription_payment_professional_id_fkey",
                () -> insertPayment("pay_" + UUID.randomUUID(), subscription, stranger));
    }

    private void insertCheckout(String id, UUID professional) {
        jdbc.sql("insert into payment_checkout (id, link, professional_id, plan, value, created_at)"
                        + " values (?, 'https://asaas.test/c', ?, 'UNLIMITED', 150, now())")
                .params(id, professional)
                .update();
    }

    private void insertSubscription(String id, String checkoutId, UUID professional) {
        jdbc.sql("insert into payment_subscription (id, checkout_id, professional_id, plan, created_at)"
                        + " values (?, ?, ?, 'UNLIMITED', now())")
                .params(id, checkoutId, professional)
                .update();
    }

    private void insertPayment(String id, String subscription, UUID professional) {
        jdbc.sql("insert into subscription_payment (payment_id, subscription_id, professional_id, value, due_date,"
                        + " confirmed_at) values (?, ?, ?, 150, current_date, now())")
                .params(id, subscription, professional)
                .update();
    }

    private static void assertRefusedBy(String constraint, Runnable write) {
        assertThatThrownBy(write::run).as(constraint).hasMessageContaining(constraint);
    }

    @Test
    void anotherSubscriptionForAnAlreadyLinkedCheckoutIsIgnored() throws Exception {
        String account = registered();
        String subscription = paidCheckout(account);
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription));
        String other = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(other, asaas.checkoutOfSubscription.get(subscription));

        webhook(paymentEvent(
                        "evt_" + UUID.randomUUID(),
                        "PAYMENT_CONFIRMED",
                        "pay_" + UUID.randomUUID(),
                        other,
                        "2026-12-10"))
                .andExpect(status().isOk());

        assertThat(paidUntil(account)).isNull();
    }

    // --- Apoio ---

    private String checkoutUrl(String account) throws Exception {
        String body = checkout(account)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return com.jayway.jsonpath.JsonPath.read(body, "$.checkoutUrl");
    }

    private Timestamp subscriptionEndedAt(String subscription) {
        return jdbc.sql("select ended_at from payment_subscription where id = ?")
                .param(subscription)
                .query(Timestamp.class)
                .single();
    }

    private static String subscriptionEvent(String type, String subscription) {
        return """
                {"id": "evt_%s", "event": "%s",
                 "subscription": {"object": "subscription", "id": "%s", "customer": "cus_000", "value": 150.00,
                                  "cycle": "MONTHLY", "billingType": "CREDIT_CARD", "status": "ACTIVE"}}
                """.formatted(UUID.randomUUID(), type, subscription);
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

    private ResultActions checkout(String account) throws Exception {
        return mvc.perform(
                post("/professionals/me/subscription/checkout").header("Authorization", "Bearer conta-" + account));
    }

    private ResultActions checkout(String account, String plan) throws Exception {
        return checkoutWithBody(account, "{\"plan\": \"" + plan + "\"}");
    }

    private ResultActions checkoutWithBody(String account, String body) throws Exception {
        return mvc.perform(post("/professionals/me/subscription/checkout")
                .header("Authorization", "Bearer conta-" + account)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private String checkoutPlan(String checkoutId) {
        return jdbc.sql("select plan from payment_checkout where id = ?")
                .param(checkoutId)
                .query(String.class)
                .single();
    }

    /** Cria o checkout e simula que o Asaas criou a assinatura dele: devolve o id da assinatura. */
    private String paidCheckout(String account) throws Exception {
        return paidCheckout(account, "UNLIMITED");
    }

    private String paidCheckout(String account, String plan) throws Exception {
        checkout(account, plan).andExpect(status().isCreated());
        String checkout = (String) asaas.checkouts.getLast().get("id");
        String subscription = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(subscription, checkout);
        return subscription;
    }

    private ResultActions webhook(String body) throws Exception {
        return mvc.perform(post("/webhooks/asaas")
                .header("asaas-access-token", TOKEN)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private static String paymentEvent(String id, String type, String payment, String subscription, String due) {
        return """
                {"id": "%s", "event": "%s", "dateCreated": "2026-12-10 10:00:00",
                 "payment": {"object": "payment", "id": %s, "customer": "cus_000", "subscription": %s,
                             "value": 150.00, "netValue": 145.00, "billingType": "CREDIT_CARD", "status": "CONFIRMED",
                             "dueDate": %s, "description": "FitHub mensal"}}
                """.formatted(id, type, json(payment), json(subscription), json(due));
    }

    /** O texto entre aspas no JSON, ou {@code null} sem aspas. */
    private static String json(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    private Instant paidUntil(String account) {
        // O paid_until é nulo enquanto nada foi pago, e o single() do JdbcClient não aceita valor nulo.
        Timestamp paid = jdbc.sql("select paid_until from subscription where professional_id = ?")
                .param(UUID.fromString(account))
                .query((row, index) -> row.getTimestamp("paid_until"))
                .list()
                .getFirst();
        return paid == null ? null : paid.toInstant().truncatedTo(ChronoUnit.SECONDS);
    }

    private long subscriptionEvents(String account) {
        return jdbc.sql("select count(*) from fithub_outbox_event where routing_key = 'account.subscription-changed.v1'"
                        + " and payload ->> 'professionalId' = ?")
                .param(account)
                .query(Long.class)
                .single();
    }
}

package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.account.application.RemoveDeletedLogin;
import com.fithub.account.domain.login.LoginAccounts;
import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Plus do cliente pelo checkout do Asaas (DEV-0302), ponta a ponta com o Asaas simulado do teste do profissional: o
 * checkout mensal ou anual com o preço da configuração, o webhook que estende e encerra o Plus pago, o cancelamento que
 * mantém o período e o {@code PlusDoClienteAlterado} no outbox.
 */
@Import({SubscriptionPaymentTest.Fakes.class, ClientPlusTest.DeletionFakes.class})
@TestPropertySource(
        properties = {
            "fithub.professional.role-retry.enabled=false",
            "fithub.payment.asaas.webhook-token=" + SubscriptionPaymentTest.TOKEN
        })
class ClientPlusTest extends ServiceIntegrationTest {

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    SubscriptionPaymentTest.FakeAsaas asaas;

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    RemoveDeletedLogin removeDeletedLogin;

    /** O Keycloak da exclusão da conta é um falso que registra os logins apagados. */
    @TestConfiguration
    static class DeletionFakes {

        @Bean
        @Primary
        LoginAccounts fakeLogins() {
            List<UUID> deleted = Collections.synchronizedList(new ArrayList<>());
            return deleted::add;
        }
    }

    @BeforeEach
    void reset() {
        asaas.plusCheckouts.clear();
        asaas.cancels.clear();
        asaas.createDelay = Duration.ZERO;
    }

    // --- Estado ---

    @Test
    void withoutPaymentThePlusIsNotPaidAndShowsBothPrices() throws Exception {
        plus(UUID.randomUUID().toString())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidUntil").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.renewingCycle").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.prices[0].cycle").value("MONTHLY"))
                .andExpect(jsonPath("$.prices[0].price").value(14.9))
                .andExpect(jsonPath("$.prices[1].cycle").value("YEARLY"))
                .andExpect(jsonPath("$.prices[1].price").value(119.9));
    }

    // Toda conta nova tem o papel client; sem ele, nada do Plus.
    @Test
    void anAccountWithoutTheClientRoleIsForbidden() throws Exception {
        mvc.perform(get("/clients/me/plus").header("Authorization", "Bearer conta-sem-papel-" + UUID.randomUUID()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/clients/me/plus/checkout")
                        .header("Authorization", "Bearer conta-sem-papel-" + UUID.randomUUID())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"cycle\": \"MONTHLY\"}"))
                .andExpect(status().isForbidden());
        assertThat(asaas.plusCheckouts).isEmpty();
        // O 403 do contrato: Problem Details, como o resto da API.
        mvc.perform(delete("/clients/me/plus/subscription")
                        .header("Authorization", "Bearer conta-sem-papel-" + UUID.randomUUID()))
                .andExpect(status().isForbidden())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
        assertThat(asaas.cancels).isEmpty();
    }

    // --- Checkout ---

    @Test
    void theMonthlyAndYearlyCheckoutsChargeTheConfiguredPriceWithTheFirstChargeToday() throws Exception {
        String monthly = UUID.randomUUID().toString();
        checkout(monthly, "MONTHLY")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.checkoutUrl").value(Matchers.startsWith("https://sandbox.asaas.com/")))
                .andExpect(jsonPath("$.cycle").value("MONTHLY"))
                .andExpect(jsonPath("$.value").value(14.9));
        Map<String, Object> created = asaas.plusCheckouts.getFirst();
        assertThat(created.get("client")).isEqualTo(UUID.fromString(monthly));
        assertThat(created.get("cycle")).isEqualTo(PlusPlan.Cycle.MONTHLY);
        assertThat((BigDecimal) created.get("value")).isEqualByComparingTo("14.90");
        assertThat(created.get("due")).isEqualTo(LocalDate.now(ZONE));

        checkout(UUID.randomUUID().toString(), "YEARLY")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.cycle").value("YEARLY"))
                .andExpect(jsonPath("$.value").value(119.9));
        assertThat((BigDecimal) asaas.plusCheckouts.getLast().get("value")).isEqualByComparingTo("119.90");
    }

    @Test
    void aCheckoutWithoutAValidCycleIsABadRequest() throws Exception {
        String client = UUID.randomUUID().toString();
        mvc.perform(post("/clients/me/plus/checkout").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Ciclo obrigatório"));
        checkoutWithBody(client, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Ciclo obrigatório"));
        checkout(client, "WEEKLY").andExpect(status().isBadRequest());

        assertThat(asaas.plusCheckouts).isEmpty();
    }

    // Um segundo clique, mesmo com outro ciclo, reaproveita o checkout aberto: dois gerariam duas assinaturas.
    @Test
    void anOpenCheckoutIsReusedWithItsOwnCycle() throws Exception {
        String client = UUID.randomUUID().toString();
        checkout(client, "YEARLY").andExpect(status().isCreated());

        checkout(client, "MONTHLY")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.cycle").value("YEARLY"))
                .andExpect(jsonPath("$.value").value(119.9));

        assertThat(asaas.plusCheckouts).hasSize(1);
    }

    @Test
    void anotherClientsOpenCheckoutIsNotReused() throws Exception {
        checkout(UUID.randomUUID().toString(), "MONTHLY").andExpect(status().isCreated());

        checkout(UUID.randomUUID().toString(), "MONTHLY").andExpect(status().isCreated());

        assertThat(asaas.plusCheckouts).hasSize(2);
    }

    // O checkout do Asaas vale 1 dia: passado o prazo de reaproveitar, um novo é criado.
    @Test
    void anExpiredCheckoutIsNotReused() throws Exception {
        String client = UUID.randomUUID().toString();
        jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values (?, 'https://x', ?, 'MONTHLY', 14.90, ?)")
                .params(
                        "chk_velho_" + UUID.randomUUID(),
                        UUID.fromString(client),
                        Timestamp.from(Instant.now().minus(Duration.ofHours(24))))
                .update();

        checkout(client, "MONTHLY").andExpect(status().isCreated());

        assertThat(asaas.plusCheckouts).hasSize(1);
    }

    // Dois cliques ao mesmo tempo criam um checkout só: a criação é serializada por cliente.
    @Test
    void twoSimultaneousCheckoutsCreateASingleOne() throws Exception {
        String client = UUID.randomUUID().toString();
        asaas.createDelay = Duration.ofMillis(300);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<Integer>> results = List.of(
                    pool.submit(() -> {
                        start.await();
                        return checkout(client, "MONTHLY")
                                .andReturn()
                                .getResponse()
                                .getStatus();
                    }),
                    pool.submit(() -> {
                        start.await();
                        return checkout(client, "MONTHLY")
                                .andReturn()
                                .getResponse()
                                .getStatus();
                    }));
            start.countDown();
            for (Future<Integer> result : results) {
                assertThat(result.get(30, TimeUnit.SECONDS)).isEqualTo(201);
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(asaas.plusCheckouts).hasSize(1);
    }

    @Test
    void whileThePlusSubscriptionLivesThereIsNoNewCheckout() throws Exception {
        String client = UUID.randomUUID().toString();
        String subscription = subscribed(client, "MONTHLY");
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription)).andExpect(status().isOk());

        checkout(client, "YEARLY")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Assinatura em andamento"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_IN_PROGRESS"));
        assertThat(asaas.plusCheckouts).hasSize(1);
    }

    // A assinatura que terminou no Asaas antes de pagar libera um checkout novo, e o checkout dela não é reaproveitado.
    @Test
    void afterThePlusSubscriptionIsDeletedANewCheckoutIsCreated() throws Exception {
        String client = UUID.randomUUID().toString();
        String subscription = subscribed(client, "MONTHLY");
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", subscription)).andExpect(status().isOk());

        webhook(subscriptionEvent("SUBSCRIPTION_DELETED", subscription)).andExpect(status().isOk());

        checkout(client, "MONTHLY").andExpect(status().isCreated());
        assertThat(asaas.plusCheckouts).hasSize(2);
    }

    @Test
    void whileThePaidPlusIsValidThereIsNoNewCheckoutAndAnExpiredOneAllowsIt() throws Exception {
        String client = UUID.randomUUID().toString();
        paid(client, "MONTHLY", LocalDate.now(ZONE));
        cancel(client).andExpect(status().isOk());

        checkout(client, "YEARLY")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Plus ativo"))
                .andExpect(jsonPath("$.reason").value("PLUS_ACTIVE"));

        // Com o Plus pago já vencido, o checkout volta a abrir.
        jdbc.sql("update client_plus set paid_until = ? where client_id = ?")
                .params(Timestamp.from(Instant.now().minusSeconds(60)), UUID.fromString(client))
                .update();
        checkout(client, "YEARLY").andExpect(status().isCreated());
    }

    // --- Webhook ---

    @Test
    void aConfirmedChargeExtendsThePlusUntilTheNextDueDateAndPublishesTheEventOnce() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String subscription = subscribed(client, "MONTHLY");
        String payment = "pay_" + UUID.randomUUID();

        webhook(paymentEvent("PAYMENT_CONFIRMED", payment, subscription, due)).andExpect(status().isOk());
        // O RECEIVED da mesma cobrança chega depois e não conta de novo.
        webhook(paymentEvent("PAYMENT_RECEIVED", payment, subscription, due)).andExpect(status().isOk());

        Instant expected = due.plusMonths(1).plusDays(1).atStartOfDay(ZONE).toInstant();
        assertThat(paidUntil(client)).isEqualTo(expected);
        List<String> events = plusEvents(client);
        assertThat(events).hasSize(1);
        assertThat(EventContracts.validate(EventContract.CLIENT_PLUS_CHANGED_V1, events.getFirst()))
                .isEmpty();
        assertThat(events.getFirst()).contains("\"paidUntil\": \"" + expected + "\"");
        plus(client)
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.renewingCycle").value("MONTHLY"))
                .andExpect(jsonPath("$.paidUntil").value(expected.toString()));
    }

    @Test
    void aYearlyChargePaysAYear() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);

        paid(client, "YEARLY", due);

        assertThat(paidUntil(client))
                .isEqualTo(due.plusYears(1).plusDays(1).atStartOfDay(ZONE).toInstant());
    }

    // Uma cobrança de vencimento anterior (entregue fora de ordem) não encurta o Plus pago nem gera evento.
    @Test
    void anEarlierChargeNeverShortensThePlus() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE).plusDays(10);
        String subscription = paid(client, "MONTHLY", due);

        webhook(paymentEvent("PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), subscription, due.minusMonths(1)))
                .andExpect(status().isOk());

        assertThat(paidUntil(client))
                .isEqualTo(due.plusMonths(1).plusDays(1).atStartOfDay(ZONE).toInstant());
        assertThat(plusEvents(client)).hasSize(1);
    }

    // DEV-0182 no Plus: o estorno encerra o Plus pago no instante dele, uma vez só, e a cobrança estornada que chega de
    // novo (o RECEIVED do cartão vem cerca de 32 dias depois) não o reabre.
    @Test
    void aRefundEndsThePaidPlusOnceAndARedeliveredChargeDoesNotReopenIt() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String subscription = subscribed(client, "MONTHLY");
        String payment = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("PAYMENT_CONFIRMED", payment, subscription, due)).andExpect(status().isOk());
        Instant before = Instant.now().truncatedTo(ChronoUnit.SECONDS);

        webhook(paymentEvent("PAYMENT_REFUNDED", payment, subscription, due)).andExpect(status().isOk());
        Instant ended = paidUntil(client);
        Timestamp refundedAt = refundedAt(payment);
        webhook(paymentEvent("PAYMENT_CHARGEBACK_REQUESTED", payment, subscription, due))
                .andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_RECEIVED", payment, subscription, due)).andExpect(status().isOk());

        assertThat(ended).isBetween(before, Instant.now());
        assertThat(paidUntil(client)).isEqualTo(ended);
        assertThat(refundedAt(payment)).isEqualTo(refundedAt);
        List<String> events = plusEvents(client);
        assertThat(events).hasSize(2);
        assertThat(EventContracts.validate(EventContract.CLIENT_PLUS_CHANGED_V1, events.getLast()))
                .isEmpty();
        plus(client).andExpect(jsonPath("$.active").value(false));
    }

    // O segundo estorno, de outra cobrança, não adia o fim que o primeiro marcou.
    @Test
    void aSecondRefundDoesNotPostponeTheEnd() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String subscription = subscribed(client, "MONTHLY");
        String first = "pay_" + UUID.randomUUID();
        String second = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("PAYMENT_CONFIRMED", first, subscription, due)).andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_CONFIRMED", second, subscription, due.plusMonths(1)))
                .andExpect(status().isOk());

        webhook(paymentEvent("PAYMENT_REFUNDED", first, subscription, due)).andExpect(status().isOk());
        Instant ended = paidUntil(client);
        webhook(paymentEvent("PAYMENT_REFUNDED", second, subscription, due.plusMonths(1)))
                .andExpect(status().isOk());

        assertThat(paidUntil(client)).isEqualTo(ended);
        assertThat(plusEvents(client)).hasSize(3);
    }

    // --- Cancelamento ---

    @Test
    void cancellingDeletesTheAsaasSubscriptionAndKeepsThePaidPeriod() throws Exception {
        String client = UUID.randomUUID().toString();
        String subscription = paid(client, "YEARLY", LocalDate.now(ZONE));
        Instant paid = paidUntil(client);

        cancel(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.renewingCycle").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.paidUntil").value(paid.toString()));

        assertThat(asaas.cancels).containsExactly(subscription);
        assertThat(paidUntil(client)).isEqualTo(paid);
        // O período pago não mudou: nenhum evento além o da cobrança.
        assertThat(plusEvents(client)).hasSize(1);
        Timestamp endedAt = endedAt(subscription);
        // O SUBSCRIPTION_DELETED que o Asaas manda depois não muda o fim gravado no cancelamento.
        webhook(subscriptionEvent("SUBSCRIPTION_DELETED", subscription)).andExpect(status().isOk());
        assertThat(endedAt(subscription)).isEqualTo(endedAt);

        cancel(client)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Sem assinatura"))
                .andExpect(jsonPath("$.reason").value("SUBSCRIPTION_NOT_FOUND"));
        assertThat(asaas.cancels).hasSize(1);
    }

    // --- Dono ---

    // A assinatura, o Plus pago e o estorno de um cliente não mexem nos de outro: a linha da outra conta fica gravada
    // no próprio teste.
    @Test
    void oneClientsPlusDoesNotTouchAnothersPlus() throws Exception {
        String owner = UUID.randomUUID().toString();
        String other = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String ownerSubscription = subscribed(owner, "MONTHLY");
        String ownerPayment = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("PAYMENT_CONFIRMED", ownerPayment, ownerSubscription, due))
                .andExpect(status().isOk());

        // O Plus pago e a assinatura viva do dono não impedem o checkout do outro, nem o outro cancela a do dono.
        checkout(other, "MONTHLY").andExpect(status().isCreated());
        cancel(other).andExpect(status().isConflict());
        assertThat(asaas.cancels).isEmpty();

        String otherSubscription = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(
                otherSubscription, (String) asaas.plusCheckouts.getLast().get("id"));
        webhook(paymentEvent("PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), otherSubscription, due))
                .andExpect(status().isOk());
        Instant otherPaid = paidUntil(other);

        // O estorno do dono encerra só o Plus dele.
        webhook(paymentEvent("PAYMENT_REFUNDED", ownerPayment, ownerSubscription, due))
                .andExpect(status().isOk());

        assertThat(paidUntil(other)).isEqualTo(otherPaid);
        plus(other)
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.renewingCycle").value("MONTHLY"));
    }

    // --- Banco ---

    @Test
    void thePlusTablesRefuseIncompleteRows() {
        UUID client = UUID.randomUUID();
        String checkout = "chk_" + UUID.randomUUID();
        Timestamp now = Timestamp.from(Instant.now());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, client_id, cycle, value, created_at)"
                        + " values ('c1', ?, 'MONTHLY', 14.90, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, cycle, value, created_at)"
                        + " values ('c2', 'https://x', 'MONTHLY', 14.90, ?)")
                .params(now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, client_id, value, created_at)"
                        + " values ('c3', 'https://x', ?, 14.90, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, created_at)"
                        + " values ('c4', 'https://x', ?, 'MONTHLY', ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value)"
                        + " values ('c5', 'https://x', ?, 'MONTHLY', 14.90)")
                .params(client)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values ('c6', 'https://x', ?, 'WEEKLY', 14.90, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values ('c7', 'https://x', ?, 'MONTHLY', 0, ?)")
                .params(client, now)
                .update());

        jdbc.sql("insert into plus_checkout (id, link, client_id, cycle, value, created_at)"
                        + " values (?, 'https://x', ?, 'MONTHLY', 14.90, ?)")
                .params(checkout, client, now)
                .update();
        refuses(() -> jdbc.sql("insert into plus_subscription (id, client_id, linked_at) values ('s1', ?, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_subscription (id, checkout_id, linked_at) values ('s2', ?, ?)")
                .params(checkout, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_subscription (id, checkout_id, client_id) values ('s3', ?, ?)")
                .params(checkout, client)
                .update());
        jdbc.sql("insert into plus_subscription (id, checkout_id, client_id, linked_at) values (?, ?, ?, ?)")
                .params("sub_" + checkout, checkout, client, now)
                .update();
        // Um checkout gera uma assinatura só.
        refuses(() -> jdbc.sql("insert into plus_subscription (id, checkout_id, client_id, linked_at)"
                        + " values ('s4', ?, ?, ?)")
                .params(checkout, client, now)
                .update());

        refuses(() -> jdbc.sql("insert into plus_payment (payment_id, paid_value, due_date, confirmed_at)"
                        + " values ('p1', 14.90, current_date, ?)")
                .param(now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_payment (payment_id, subscription_id, due_date, confirmed_at)"
                        + " values ('p2', ?, current_date, ?)")
                .params("sub_" + checkout, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_payment (payment_id, subscription_id, paid_value, confirmed_at)"
                        + " values ('p3', ?, 14.90, ?)")
                .params("sub_" + checkout, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_payment (payment_id, subscription_id, paid_value, due_date)"
                        + " values ('p4', ?, 14.90, current_date)")
                .param("sub_" + checkout)
                .update());

        refuses(() -> jdbc.sql("insert into client_plus (client_id, updated_at) values (?, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into client_plus (client_id, paid_until) values (?, ?)")
                .params(client, now)
                .update());
        refuses(() -> jdbc.sql("insert into plus_deleted_checkout (checkout_id) values ('d1')")
                .update());
    }

    private static void refuses(Runnable write) {
        assertThatThrownBy(write::run).isInstanceOf(DataIntegrityViolationException.class);
    }

    // --- Exclusão da conta (ADR-012) ---

    @Test
    void deletingTheAccountCancelsThePlusInTheAsaasAndErasesItsRowsOnlyForThatClient() throws Exception {
        String owner = UUID.randomUUID().toString();
        String other = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String ownerSubscription = paid(owner, "MONTHLY", due);
        // Uma cobrança estornada e um checkout antigo também saem.
        String refunded = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("PAYMENT_CONFIRMED", refunded, ownerSubscription, due.plusMonths(1)))
                .andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_REFUNDED", refunded, ownerSubscription, due.plusMonths(1)))
                .andExpect(status().isOk());
        String otherSubscription = paid(other, "YEARLY", due);
        Instant otherPaid = paidUntil(other);

        String eventId = UUID.randomUUID().toString();
        publishAccountDeleted(eventId, owner);
        awaitProcessed(eventId);

        assertThat(asaas.cancels).containsExactly(ownerSubscription);
        assertThat(plusRows(owner)).containsOnly(0);
        plus(owner)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidUntil").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.renewingCycle").value(Matchers.nullValue()));

        // O Plus de outra conta continua inteiro.
        assertThat(plusRows(other)).doesNotContain(0);
        assertThat(paidUntil(other)).isEqualTo(otherPaid);
        assertThat(asaas.cancels).doesNotContain(otherSubscription);

        // A assinatura já cancelada na exclusão não é cancelada de novo por uma cobrança que o Asaas manda depois: o
        // checkout dela não fica entre os abertos da conta excluída.
        webhook(paymentEvent("PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), ownerSubscription, due.plusMonths(2)))
                .andExpect(status().isOk());
        assertThat(asaas.cancels).containsExactly(ownerSubscription);
    }

    @Test
    void anOpenCheckoutPaidAfterTheAccountDeletionHasItsSubscriptionCancelled() throws Exception {
        String client = UUID.randomUUID().toString();
        checkout(client, "MONTHLY").andExpect(status().isCreated());
        String open = (String) asaas.plusCheckouts.getLast().get("id");
        String other = UUID.randomUUID().toString();
        checkout(other, "YEARLY").andExpect(status().isCreated());
        String otherOpen = (String) asaas.plusCheckouts.getLast().get("id");

        String eventId = UUID.randomUUID().toString();
        publishAccountDeleted(eventId, client);
        awaitProcessed(eventId);
        assertThat(asaas.cancels).isEmpty();
        assertThat(deletedCheckout(open)).isOne();
        assertThat(deletedCheckout(otherOpen)).isZero();

        // O link ainda era pagável: a assinatura que ele gerou depois da exclusão não tem dono e é cancelada.
        String late = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(late, open);
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", late)).andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), late, LocalDate.now(ZONE)))
                .andExpect(status().isOk());
        assertThat(asaas.cancels).containsOnly(late);
        assertThat(plusRows(client)).containsOnly(0);
        // A assinatura de um checkout que o FitHub não conhece continua só ignorada.
        String stranger = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(stranger, "chk_" + UUID.randomUUID());
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", stranger)).andExpect(status().isOk());
        assertThat(asaas.cancels).containsOnly(late);

        // O checkout aberto de outra conta segue normal.
        String otherSubscription = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(otherSubscription, otherOpen);
        webhook(subscriptionEvent("SUBSCRIPTION_CREATED", otherSubscription)).andExpect(status().isOk());
        assertThat(asaas.cancels).doesNotContain(otherSubscription);
        plus(other).andExpect(jsonPath("$.renewingCycle").value("YEARLY"));
    }

    @Test
    void theOpenCheckoutsOfDeletedAccountsLeaveAfterTwoDays() throws Exception {
        String old = "chk_" + UUID.randomUUID();
        String recent = "chk_" + UUID.randomUUID();
        jdbc.sql("insert into plus_deleted_checkout (checkout_id, deleted_at) values (?, now() - interval '3 days'),"
                        + " (?, now() - interval '1 day')")
                .params(old, recent)
                .update();

        String eventId = UUID.randomUUID().toString();
        publishAccountDeleted(eventId, UUID.randomUUID().toString());
        awaitProcessed(eventId);

        assertThat(deletedCheckout(old)).isZero();
        assertThat(deletedCheckout(recent)).isOne();
    }

    // --- Exportação (NFR-01) ---

    @Test
    void theExportShowsEverythingTheFitHubKeepsAboutThePlusOfThatClientOnly() throws Exception {
        String client = UUID.randomUUID().toString();
        LocalDate due = LocalDate.now(ZONE);
        String subscription = subscribed(client, "MONTHLY");
        String checkoutId = (String) asaas.plusCheckouts.getLast().get("id");
        String first = "pay_" + UUID.randomUUID();
        String second = "pay_" + UUID.randomUUID();
        webhook(paymentEvent("PAYMENT_CONFIRMED", first, subscription, due)).andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_CONFIRMED", second, subscription, due.plusMonths(1)))
                .andExpect(status().isOk());
        webhook(paymentEvent("PAYMENT_REFUNDED", second, subscription, due.plusMonths(1)))
                .andExpect(status().isOk());
        cancel(client).andExpect(status().isOk());
        String other = UUID.randomUUID().toString();
        paid(other, "YEARLY", due);

        exportOf(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidUntil").value(paidUntil(client).toString()))
                .andExpect(jsonPath("$.updatedAt").isNotEmpty())
                .andExpect(jsonPath("$.checkouts.length()").value(1))
                .andExpect(jsonPath("$.checkouts[0].id").value(checkoutId))
                .andExpect(jsonPath("$.checkouts[0].cycle").value("MONTHLY"))
                .andExpect(jsonPath("$.checkouts[0].value").value(14.90))
                .andExpect(jsonPath("$.subscriptions.length()").value(1))
                .andExpect(jsonPath("$.subscriptions[0].id").value(subscription))
                .andExpect(jsonPath("$.subscriptions[0].cycle").value("MONTHLY"))
                .andExpect(jsonPath("$.subscriptions[0].endedAt").isNotEmpty())
                .andExpect(jsonPath("$.payments.length()").value(2))
                .andExpect(jsonPath("$.payments[?(@.id == '" + first + "')].dueDate")
                        .value(due.toString()))
                .andExpect(jsonPath("$.payments[?(@.id == '" + first + "')].refundedAt")
                        .value(Matchers.contains(Matchers.nullValue())))
                .andExpect(jsonPath("$.payments[?(@.id == '" + second + "')].refundedAt")
                        .value(Matchers.contains(Matchers.notNullValue())))
                .andExpect(
                        jsonPath("$.payments[*].subscriptionId").value(Matchers.everyItem(Matchers.is(subscription))));

        // Quem nunca assinou exporta um Plus vazio.
        exportOf(UUID.randomUUID().toString())
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paidUntil").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.checkouts").isEmpty())
                .andExpect(jsonPath("$.subscriptions").isEmpty())
                .andExpect(jsonPath("$.payments").isEmpty());
    }

    @Test
    void deletingAnAccountWithoutALiveSubscriptionCancelsNothingInTheAsaas() throws Exception {
        String client = UUID.randomUUID().toString();
        paid(client, "MONTHLY", LocalDate.now(ZONE));
        cancel(client).andExpect(status().isOk());
        asaas.cancels.clear();

        String eventId = UUID.randomUUID().toString();
        publishAccountDeleted(eventId, client);
        awaitProcessed(eventId);

        assertThat(asaas.cancels).isEmpty();
        assertThat(plusRows(client)).containsOnly(0);
    }

    @Test
    void aRestoredBackupHasThePlusOfTheDeletedAccountErasedAgainWithoutCancellingTwice() throws Exception {
        String client = UUID.randomUUID().toString();
        paid(client, "MONTHLY", LocalDate.now(ZONE));
        String eventId = UUID.randomUUID().toString();
        publishAccountDeleted(eventId, client);
        awaitProcessed(eventId);
        assertThat(asaas.cancels).hasSize(1);

        // O backup traz de volta as linhas do Plus, mas não a assinatura, que o Asaas já apagou.
        paid(client, "MONTHLY", LocalDate.now(ZONE));
        assertThat(plusRows(client)).doesNotContain(0);
        jdbc.sql("insert into restore_pending (restored_at) values (now())").update();

        removeDeletedLogin.reapplyDeletions();

        assertThat(plusRows(client)).containsOnly(0);
        assertThat(asaas.cancels).hasSize(1);
    }

    // --- Apoio ---

    private void publishAccountDeleted(String eventId, String client) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        String payload = """
                {"clientId": "%s", "occurredAt": "%s"}
                """.formatted(client, Instant.now().truncatedTo(ChronoUnit.MILLIS));
        rabbit.send(
                "fithub.client",
                "client.account-deleted.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private void awaitProcessed(String eventId) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Integer count = jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(? as uuid)")
                    .param(eventId)
                    .query(Integer.class)
                    .single();
            if (count > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O ContaExcluida não foi processado");
    }

    /** Quantas linhas do cliente há em cada tabela do Plus: checkouts, assinaturas, cobranças e o período pago. */
    private List<Integer> plusRows(String client) {
        UUID id = UUID.fromString(client);
        return List.of(
                count("select count(*) from plus_checkout where client_id = ?", id),
                count("select count(*) from plus_subscription where client_id = ?", id),
                count(
                        "select count(*) from plus_payment p join plus_subscription s on s.id = p.subscription_id"
                                + " where s.client_id = ?",
                        id),
                count("select count(*) from client_plus where client_id = ?", id));
    }

    private ResultActions exportOf(String client) throws Exception {
        return mvc.perform(get("/clients/me/plus/export").header("Authorization", "Bearer conta-" + client));
    }

    private int deletedCheckout(String checkoutId) {
        return jdbc.sql("select count(*) from plus_deleted_checkout where checkout_id = ?")
                .param(checkoutId)
                .query(Integer.class)
                .single();
    }

    private int count(String sql, UUID client) {
        return jdbc.sql(sql).param(client).query(Integer.class).single();
    }

    private ResultActions plus(String client) throws Exception {
        return mvc.perform(get("/clients/me/plus").header("Authorization", "Bearer conta-" + client));
    }

    private ResultActions checkout(String client, String cycle) throws Exception {
        return checkoutWithBody(client, "{\"cycle\": \"" + cycle + "\"}");
    }

    private ResultActions checkoutWithBody(String client, String body) throws Exception {
        return mvc.perform(post("/clients/me/plus/checkout")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions cancel(String client) throws Exception {
        return mvc.perform(delete("/clients/me/plus/subscription").header("Authorization", "Bearer conta-" + client));
    }

    /** Cria o checkout do Plus e simula que o Asaas criou a assinatura dele: devolve o id da assinatura. */
    private String subscribed(String client, String cycle) throws Exception {
        checkout(client, cycle).andExpect(status().isCreated());
        String subscription = "sub_" + UUID.randomUUID();
        asaas.checkoutOfSubscription.put(
                subscription, (String) asaas.plusCheckouts.getLast().get("id"));
        return subscription;
    }

    /** Assina e confirma a primeira cobrança, com vencimento em {@code due}. */
    private String paid(String client, String cycle, LocalDate due) throws Exception {
        String subscription = subscribed(client, cycle);
        webhook(paymentEvent("PAYMENT_CONFIRMED", "pay_" + UUID.randomUUID(), subscription, due))
                .andExpect(status().isOk());
        return subscription;
    }

    private ResultActions webhook(String body) throws Exception {
        return mvc.perform(post("/webhooks/asaas")
                .header("asaas-access-token", SubscriptionPaymentTest.TOKEN)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private static String paymentEvent(String type, String payment, String subscription, LocalDate due) {
        return """
                {"id": "evt_%s", "event": "%s",
                 "payment": {"object": "payment", "id": "%s", "customer": "cus_000", "subscription": "%s",
                             "value": 14.90, "billingType": "CREDIT_CARD", "dueDate": "%s"}}
                """.formatted(UUID.randomUUID(), type, payment, subscription, due);
    }

    private static String subscriptionEvent(String type, String subscription) {
        return """
                {"id": "evt_%s", "event": "%s",
                 "subscription": {"object": "subscription", "id": "%s", "cycle": "MONTHLY", "status": "ACTIVE"}}
                """.formatted(UUID.randomUUID(), type, subscription);
    }

    private Instant paidUntil(String client) {
        return jdbc.sql("select paid_until from client_plus where client_id = ?")
                .param(UUID.fromString(client))
                .query(Timestamp.class)
                .single()
                .toInstant();
    }

    private Timestamp refundedAt(String payment) {
        return jdbc.sql("select refunded_at from plus_payment where payment_id = ?")
                .param(payment)
                .query(Timestamp.class)
                .single();
    }

    private Timestamp endedAt(String subscription) {
        return jdbc.sql("select ended_at from plus_subscription where id = ?")
                .param(subscription)
                .query(Timestamp.class)
                .single();
    }

    private List<String> plusEvents(String client) {
        return jdbc.sql(
                        "select payload::text from fithub_outbox_event where routing_key = 'account.client-plus-changed.v1'"
                                + " and payload ->> 'clientId' = ? order by sequence")
                .param(client)
                .query(String.class)
                .list();
    }
}

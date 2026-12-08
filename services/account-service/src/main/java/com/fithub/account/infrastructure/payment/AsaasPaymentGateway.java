package com.fithub.account.infrastructure.payment;

import com.fithub.account.domain.payment.PaymentGateway;
import com.fithub.account.domain.plus.PlusPlan;
import java.math.BigDecimal;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * O Asaas pelo checkout hospedado (DEV-0100): só cartão de crédito, em assinatura mensal; o Plus do cliente, mensal ou
 * anual (DEV-0302). O checkout vai sem
 * {@code customerData}, então o pagador informa os dados (inclusive o CPF/CNPJ) na página do Asaas, e nada deles
 * passa pelo FitHub. A chave vai no header {@code access_token}.
 */
@Component
class AsaasPaymentGateway implements PaymentGateway {

    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    /**
     * Imagem do item na página do checkout, que o Asaas exige: um PNG de 1x1 transparente, sem marca de terceiro.
     */
    static final String ITEM_IMAGE =
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

    /** O checkout fica aberto por 1 dia, o máximo do Asaas. */
    static final int MINUTES_TO_EXPIRE = 1440;

    private final RestClient http;
    private final PaymentSettings.Asaas settings;

    // Montado aqui, como o cliente do Keycloak: o RestClient.Builder do Spring Boot 4 pede um módulo a mais.
    @Autowired
    AsaasPaymentGateway(PaymentSettings.Asaas settings) {
        this(
                RestClient.builder()
                        .requestFactory(timeouts())
                        .baseUrl(settings.baseUrl())
                        .defaultHeader("access_token", settings.apiKey())
                        .build(),
                settings);
    }

    /** Para os testes, com um {@link RestClient} já montado. */
    AsaasPaymentGateway(RestClient http, PaymentSettings.Asaas settings) {
        this.http = http;
        this.settings = settings;
    }

    private static JdkClientHttpRequestFactory timeouts() {
        var factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(TIMEOUT).build());
        factory.setReadTimeout(TIMEOUT);
        return factory;
    }

    record CheckoutResponse(String id, String link) {}

    record SubscriptionResponse(String id, String checkoutSession) {}

    @Override
    public Checkout createCheckout(UUID professionalId, BigDecimal value, LocalDate firstDueDate) {
        return checkout(
                professionalId.toString(),
                "FitHub mensal",
                "Assinatura mensal do FitHub para o profissional",
                value,
                "MONTHLY",
                firstDueDate,
                Map.of("successUrl", settings.successUrl(), "cancelUrl", settings.cancelUrl()));
    }

    @Override
    public Checkout createPlusCheckout(UUID clientId, PlusPlan.Cycle cycle, BigDecimal value, LocalDate firstDueDate) {
        boolean yearly = cycle == PlusPlan.Cycle.YEARLY;
        // O prefixo separa, no painel do Asaas, o Plus do cliente da assinatura do profissional.
        return checkout(
                "plus:" + clientId,
                yearly ? "FitHub Plus anual" : "FitHub Plus mensal",
                yearly ? "Assinatura anual do FitHub Plus" : "Assinatura mensal do FitHub Plus",
                value,
                cycle.name(),
                firstDueDate,
                Map.of("successUrl", settings.plusSuccessUrl(), "cancelUrl", settings.plusCancelUrl()));
    }

    private Checkout checkout(
            String reference,
            String name,
            String description,
            BigDecimal value,
            String cycle,
            LocalDate firstDueDate,
            Map<String, String> callback) {
        Map<String, Object> body = Map.of(
                "billingTypes", List.of("CREDIT_CARD"),
                "chargeTypes", List.of("RECURRENT"),
                "minutesToExpire", MINUTES_TO_EXPIRE,
                "externalReference", reference,
                "callback", callback,
                "items",
                        List.of(Map.of(
                                "name",
                                name,
                                "description",
                                description,
                                "quantity",
                                1,
                                "value",
                                value,
                                "imageBase64",
                                ITEM_IMAGE)),
                "subscription", Map.of("cycle", cycle, "nextDueDate", firstDueDate.toString()));
        CheckoutResponse response = http.post()
                .uri("/checkouts")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(CheckoutResponse.class);
        if (response == null || response.id() == null || response.link() == null) {
            throw new IllegalStateException("O Asaas não devolveu o checkout.");
        }
        return new Checkout(response.id(), response.link());
    }

    @Override
    public Optional<String> checkoutOf(String subscriptionId) {
        SubscriptionResponse response =
                http.get().uri("/subscriptions/{id}", subscriptionId).retrieve().body(SubscriptionResponse.class);
        return Optional.ofNullable(response).map(SubscriptionResponse::checkoutSession);
    }

    @Override
    public void changeValue(String subscriptionId, BigDecimal value) {
        http.put()
                .uri("/subscriptions/{id}", subscriptionId)
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("value", value, "updatePendingPayments", true))
                .retrieve()
                .toBodilessEntity();
    }

    @Override
    public void cancel(String subscriptionId) {
        // O DELETE do Asaas remove a assinatura e as cobranças pendentes dela; o webhook SUBSCRIPTION_DELETED vem
        // depois.
        // A assinatura que o Asaas não acha já foi apagada: repetir o cancelamento (reentrega do ContaExcluida) é
        // seguro.
        http.delete()
                .uri("/subscriptions/{id}", subscriptionId)
                .retrieve()
                .onStatus(status -> status.value() == 404, (request, response) -> {})
                .toBodilessEntity();
    }
}

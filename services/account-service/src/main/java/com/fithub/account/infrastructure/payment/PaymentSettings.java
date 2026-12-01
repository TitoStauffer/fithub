package com.fithub.account.infrastructure.payment;

import com.fithub.account.domain.payment.Pricing;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.Map;
import java.util.OptionalInt;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Configuração do pagamento (DEV-0100). O preço (DEV-0098) fica em {@code fithub.subscription.price.*}, para mudar
 * sem mudar código; o acesso ao Asaas, em {@code fithub.payment.asaas.*}, com a chave e o token do webhook só do
 * ambiente. Os números dos planos do profissional (DEV-0230) ficam em {@code fithub.plans.*}, cada um sobrescrito por
 * variável de ambiente; um catálogo incoerente impede o serviço de subir.
 */
@Configuration(proxyBeanMethods = false)
class PaymentSettings {

    /**
     * @param monthly      preço cheio do mês
     * @param launch       preço de lançamento
     * @param launchMonths meses pagos com o preço de lançamento
     * @param launchUntil  último dia (São Paulo) em que quem assina entra no preço de lançamento
     */
    @ConfigurationProperties("fithub.subscription.price")
    record Price(BigDecimal monthly, BigDecimal launch, Integer launchMonths, LocalDate launchUntil) {}

    /**
     * @param baseUrl      API do Asaas: {@code https://api-sandbox.asaas.com/v3} ou {@code https://api.asaas.com/v3}
     * @param apiKey       chave da API (header {@code access_token})
     * @param webhookToken token que o Asaas manda no header {@code asaas-access-token} do webhook
     * @param successUrl   para onde o Asaas leva o profissional depois de pagar (a tela de assinatura da web)
     * @param cancelUrl    para onde ele volta se desistir
     */
    @ConfigurationProperties("fithub.payment.asaas")
    record Asaas(String baseUrl, String apiKey, String webhookToken, String successUrl, String cancelUrl) {}

    /**
     * Os planos do profissional (DEV-0230, PRD seção 9.2).
     *
     * @param start        Início, grátis
     * @param professional Profissional
     * @param unlimited    Ilimitado
     */
    @ConfigurationProperties("fithub.plans")
    record Plans(PlanTerms start, PlanTerms professional, PlanTerms unlimited) {}

    /**
     * @param price            preço mensal
     * @param maxActiveClients limite de clientes ativos; vazio é sem limite
     */
    record PlanTerms(BigDecimal price, Integer maxActiveClients) {}

    @Bean
    PlanCatalog planCatalog(Plans plans) {
        Map<Subscription.Plan, PlanCatalog.Terms> terms = new EnumMap<>(Subscription.Plan.class);
        put(terms, Subscription.Plan.START, plans.start());
        put(terms, Subscription.Plan.PROFESSIONAL, plans.professional());
        put(terms, Subscription.Plan.UNLIMITED, plans.unlimited());
        return new PlanCatalog(terms);
    }

    private static void put(Map<Subscription.Plan, PlanCatalog.Terms> terms, Subscription.Plan plan, PlanTerms value) {
        if (value == null || value.price() == null) {
            throw new IllegalArgumentException("Falta o preço do plano " + plan + " em fithub.plans.");
        }
        Integer max = value.maxActiveClients();
        terms.put(plan, new PlanCatalog.Terms(value.price(), max == null ? OptionalInt.empty() : OptionalInt.of(max)));
    }

    @Bean
    Pricing pricing(Price price) {
        return new Pricing(price.monthly(), price.launch(), price.launchMonths(), price.launchUntil());
    }
}

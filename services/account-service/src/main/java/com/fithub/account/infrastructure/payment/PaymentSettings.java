package com.fithub.account.infrastructure.payment;

import com.fithub.account.domain.plus.PlusPlan;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.Map;
import java.util.OptionalInt;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Configuração do pagamento (DEV-0100). O acesso ao Asaas fica em {@code fithub.payment.asaas.*}, com a chave e o
 * token do webhook só do ambiente. Os números dos planos do profissional (DEV-0230), inclusive o preço que o checkout
 * cobra (DEV-0232), começam em {@code fithub.plans.*}, cada um sobrescrito por variável de ambiente, e daí em diante
 * ficam no banco (DEV-0331); um catálogo incoerente na configuração impede o serviço de subir.
 */
@Configuration(proxyBeanMethods = false)
class PaymentSettings {

    /**
     * @param baseUrl      API do Asaas: {@code https://api-sandbox.asaas.com/v3} ou {@code https://api.asaas.com/v3}
     * @param apiKey       chave da API (header {@code access_token})
     * @param webhookToken token que o Asaas manda no header {@code asaas-access-token} do webhook
     * @param successUrl   para onde o Asaas leva o profissional depois de pagar (a tela de assinatura da web)
     * @param cancelUrl    para onde ele volta se desistir
     * @param plusSuccessUrl para onde o Asaas leva o cliente depois de pagar o Plus (a página /plus da web, DEV-0302)
     * @param plusCancelUrl  para onde o cliente volta se desistir do Plus
     */
    @ConfigurationProperties("fithub.payment.asaas")
    record Asaas(
            String baseUrl,
            String apiKey,
            String webhookToken,
            String successUrl,
            String cancelUrl,
            String plusSuccessUrl,
            String plusCancelUrl) {}

    /**
     * Os preços do Plus do cliente (DEV-0302, PRD seção 9.2).
     *
     * @param monthly preço mensal
     * @param yearly  preço anual
     */
    @ConfigurationProperties("fithub.plus.price")
    record PlusPrices(BigDecimal monthly, BigDecimal yearly) {}

    @Bean
    PlusPlan plusPlan(PlusPrices prices) {
        if (prices.monthly() == null || prices.yearly() == null) {
            throw new IllegalArgumentException("Faltam os preços do Plus em fithub.plus.price.");
        }
        return new PlusPlan(prices.monthly(), prices.yearly());
    }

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

    /**
     * O catálogo da configuração só semeia o banco vazio, na primeira subida (DEV-0331); depois, quem muda os números é
     * o admin, e as regras leem do banco pelo {@link PlanCatalogRepository}. Incoerente, o serviço não sobe.
     */
    @Bean
    PlanCatalogRepository.Seed planCatalogSeed(Plans plans) {
        return new PlanCatalogRepository.Seed(planCatalog(plans));
    }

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
}

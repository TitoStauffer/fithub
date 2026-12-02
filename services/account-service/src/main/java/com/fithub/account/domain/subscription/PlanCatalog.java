package com.fithub.account.domain.subscription;

import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;
import java.util.OptionalInt;

/**
 * Os números dos planos do profissional (DEV-0230, PRD seção 9.2): preço mensal e limite de clientes ativos de cada
 * plano. Vêm da configuração, para mudar sem mudar código; as regras perguntam ao catálogo e nunca repetem um número.
 * Um catálogo incoerente não é criado, e o serviço não sobe com ele.
 */
public final class PlanCatalog {

    /**
     * Os termos de um plano.
     *
     * @param price preço mensal; zero só no Início
     * @param maxActiveClients quantos clientes ativos o plano permite; vazio é sem limite, e zero é aceito
     */
    public record Terms(BigDecimal price, OptionalInt maxActiveClients) {

        public Terms {
            Objects.requireNonNull(price, "price");
            Objects.requireNonNull(maxActiveClients, "maxActiveClients");
            if (price.signum() < 0) {
                throw new IllegalArgumentException("O preço de um plano não pode ser negativo.");
            }
            if (maxActiveClients.isPresent() && maxActiveClients.getAsInt() < 0) {
                throw new IllegalArgumentException("O limite de clientes ativos não pode ser negativo.");
            }
        }

        /** Se o plano permite {@code activeClients} clientes ativos. */
        public boolean allows(int activeClients) {
            return maxActiveClients.isEmpty() || activeClients <= maxActiveClients.getAsInt();
        }
    }

    private final Map<Subscription.Plan, Terms> terms;

    public PlanCatalog(Map<Subscription.Plan, Terms> terms) {
        Objects.requireNonNull(terms, "terms");
        EnumMap<Subscription.Plan, Terms> copy = new EnumMap<>(Subscription.Plan.class);
        for (Subscription.Plan plan : Subscription.Plan.values()) {
            Terms value = terms.get(plan);
            if (value == null) {
                throw new IllegalArgumentException("Faltam os termos do plano " + plan + ".");
            }
            copy.put(plan, value);
        }
        if (copy.get(Subscription.Plan.START).price().signum() != 0) {
            throw new IllegalArgumentException("O plano Início é grátis: o preço dele precisa ser zero.");
        }
        for (Subscription.Plan paid :
                new Subscription.Plan[] {Subscription.Plan.PROFESSIONAL, Subscription.Plan.UNLIMITED}) {
            if (copy.get(paid).price().signum() <= 0) {
                throw new IllegalArgumentException("O preço do plano " + paid + " precisa ser maior que zero.");
            }
        }
        // Cada plano permite ao menos tantos clientes quanto o anterior: pagar mais nunca limita mais.
        requireNotBelow(copy, Subscription.Plan.PROFESSIONAL, Subscription.Plan.START);
        requireNotBelow(copy, Subscription.Plan.UNLIMITED, Subscription.Plan.PROFESSIONAL);
        this.terms = copy;
    }

    private static void requireNotBelow(
            Map<Subscription.Plan, Terms> terms, Subscription.Plan higher, Subscription.Plan lower) {
        OptionalInt high = terms.get(higher).maxActiveClients();
        OptionalInt low = terms.get(lower).maxActiveClients();
        boolean below = high.isPresent() && (low.isEmpty() || high.getAsInt() < low.getAsInt());
        if (below) {
            throw new IllegalArgumentException(
                    "O plano " + higher + " não pode permitir menos clientes ativos que o plano " + lower + ".");
        }
    }

    public Terms of(Subscription.Plan plan) {
        return terms.get(Objects.requireNonNull(plan, "plan"));
    }

    /**
     * O limite de clientes ativos do plano para este profissional (FR-60, DEV-0231): o Início só libera com o registro
     * conferido por um admin; sem ele, o limite é zero. Os planos pagos não exigem a conferência.
     */
    public OptionalInt maxActiveClients(Subscription.Plan plan, boolean registrationVerified) {
        if (plan == Subscription.Plan.START && !registrationVerified) {
            return OptionalInt.of(0);
        }
        return of(plan).maxActiveClients();
    }

    /**
     * Impressão digital dos limites, o que os outros serviços recebem no evento. Preço não entra: mudar só o preço não
     * republica nada.
     */
    public String limitsFingerprint() {
        StringBuilder fingerprint = new StringBuilder();
        for (Map.Entry<Subscription.Plan, Terms> entry : terms.entrySet()) {
            OptionalInt max = entry.getValue().maxActiveClients();
            fingerprint
                    .append(entry.getKey().name())
                    .append('=')
                    .append(max.isPresent() ? Integer.toString(max.getAsInt()) : "unlimited")
                    .append(';');
        }
        return fingerprint.toString();
    }
}

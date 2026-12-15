package com.fithub.account.domain.subscription;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalInt;

/**
 * Os números dos planos do profissional (DEV-0230, PRD seção 9.2): preço mensal e limite de clientes ativos de cada
 * plano. Desde a DEV-0331 ficam no banco ({@link PlanCatalogRepository}), semeados pela configuração e trocados pelo
 * admin sem reiniciar; as regras perguntam ao catálogo e nunca repetem um número. Um catálogo incoerente não é criado:
 * a troca é recusada com a mensagem do {@link InvalidCatalogException}.
 */
public final class PlanCatalog {

    /**
     * Um número do catálogo fora da regra. A mensagem é para a pessoa, em português; o plano e o termo dizem onde está
     * o erro.
     */
    public static final class InvalidCatalogException extends IllegalArgumentException {

        /** O número do plano que a regra recusou. */
        public enum Term {
            PRICE,
            MAX_ACTIVE_CLIENTS
        }

        private final Subscription.Plan plan;
        private final Term term;

        public InvalidCatalogException(Subscription.Plan plan, Term term, String message) {
            super(message);
            this.plan = plan;
            this.term = Objects.requireNonNull(term, "term");
        }

        /** O plano do erro; vazio quando os termos ainda não estão ligados a um plano. */
        public Optional<Subscription.Plan> plan() {
            return Optional.ofNullable(plan);
        }

        public Term term() {
            return term;
        }

        /** O mesmo erro, ligado ao plano dos termos recusados. */
        public InvalidCatalogException of(Subscription.Plan owner) {
            return new InvalidCatalogException(owner, term, getMessage());
        }
    }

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
                throw new InvalidCatalogException(
                        null, InvalidCatalogException.Term.PRICE, "O preço de um plano não pode ser negativo.");
            }
            if (maxActiveClients.isPresent() && maxActiveClients.getAsInt() < 0) {
                throw new InvalidCatalogException(
                        null,
                        InvalidCatalogException.Term.MAX_ACTIVE_CLIENTS,
                        "O limite de alunos ou pacientes ativos não pode ser negativo.");
            }
        }

        /** Se o plano permite {@code activeClients} clientes ativos. */
        public boolean allows(int activeClients) {
            return maxActiveClients.isEmpty() || activeClients <= maxActiveClients.getAsInt();
        }
    }

    private static final String UNLIMITED = "unlimited";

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
            throw new InvalidCatalogException(
                    Subscription.Plan.START,
                    InvalidCatalogException.Term.PRICE,
                    "O plano Início é grátis: o preço dele precisa ser zero.");
        }
        for (Subscription.Plan paid :
                new Subscription.Plan[] {Subscription.Plan.PROFESSIONAL, Subscription.Plan.UNLIMITED}) {
            if (copy.get(paid).price().signum() <= 0) {
                throw new InvalidCatalogException(
                        paid,
                        InvalidCatalogException.Term.PRICE,
                        "O preço do plano " + label(paid) + " precisa ser maior que zero.");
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
            throw new InvalidCatalogException(
                    higher,
                    InvalidCatalogException.Term.MAX_ACTIVE_CLIENTS,
                    "O plano " + label(higher) + " não pode permitir menos alunos ou pacientes ativos que o plano "
                            + label(lower) + ".");
        }
    }

    /** O nome do plano como a pessoa lê, na mensagem que a tela do admin mostra no campo (DEV-0332). */
    private static String label(Subscription.Plan plan) {
        return switch (plan) {
            case START -> "Início";
            case PROFESSIONAL -> "Profissional";
            case UNLIMITED -> "Ilimitado";
        };
    }

    /** Os termos de cada plano, na ordem do enum. */
    public Map<Subscription.Plan, Terms> terms() {
        return Collections.unmodifiableMap(terms);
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
     * O catálogo em texto, como vai para a auditoria do admin (DEV-0331): {@code START=0.00/3;PROFESSIONAL=49.90/15;
     * UNLIMITED=99.90/unlimited;}. O {@link #parseDescription} lê de volta.
     */
    public String describe() {
        StringBuilder description = new StringBuilder();
        for (Map.Entry<Subscription.Plan, Terms> entry : terms.entrySet()) {
            OptionalInt max = entry.getValue().maxActiveClients();
            description
                    .append(entry.getKey().name())
                    .append('=')
                    .append(entry.getValue().price().toPlainString())
                    .append('/')
                    .append(max.isPresent() ? Integer.toString(max.getAsInt()) : UNLIMITED)
                    .append(';');
        }
        return description.toString();
    }

    /**
     * Os termos de um texto do {@link #describe}, sem conferir a coerência entre os planos: um catálogo antigo da
     * auditoria continua legível mesmo que a regra mude.
     */
    public static Map<Subscription.Plan, Terms> parseDescription(String description) {
        Map<Subscription.Plan, Terms> parsed = new EnumMap<>(Subscription.Plan.class);
        for (String part : description.split(";")) {
            if (part.isBlank()) {
                continue;
            }
            String[] planAndTerms = part.split("=", 2);
            String[] priceAndMax = planAndTerms[1].split("/", 2);
            parsed.put(
                    Subscription.Plan.valueOf(planAndTerms[0]),
                    new Terms(
                            new BigDecimal(priceAndMax[0]),
                            priceAndMax[1].equals(UNLIMITED)
                                    ? OptionalInt.empty()
                                    : OptionalInt.of(Integer.parseInt(priceAndMax[1]))));
        }
        return Collections.unmodifiableMap(parsed);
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
                    .append(max.isPresent() ? Integer.toString(max.getAsInt()) : UNLIMITED)
                    .append(';');
        }
        return fingerprint.toString();
    }
}

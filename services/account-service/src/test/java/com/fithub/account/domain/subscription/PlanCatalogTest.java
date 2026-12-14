package com.fithub.account.domain.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.EnumMap;
import java.util.Map;
import java.util.OptionalInt;
import org.junit.jupiter.api.Test;

/** O catálogo dos planos (DEV-0230): os números mudam pela configuração, e um catálogo incoerente não sobe. */
class PlanCatalogTest {

    private static PlanCatalog.Terms terms(String price, Integer max) {
        return new PlanCatalog.Terms(new BigDecimal(price), max == null ? OptionalInt.empty() : OptionalInt.of(max));
    }

    private static PlanCatalog catalog(PlanCatalog.Terms start, PlanCatalog.Terms pro, PlanCatalog.Terms unlimited) {
        Map<Subscription.Plan, PlanCatalog.Terms> map = new EnumMap<>(Subscription.Plan.class);
        map.put(Subscription.Plan.START, start);
        map.put(Subscription.Plan.PROFESSIONAL, pro);
        map.put(Subscription.Plan.UNLIMITED, unlimited);
        return new PlanCatalog(map);
    }

    @Test
    void thePrdCatalogIsAccepted() {
        PlanCatalog catalog = catalog(terms("0.00", 3), terms("49.90", 15), terms("99.90", null));

        assertThat(catalog.of(Subscription.Plan.PROFESSIONAL).price()).isEqualByComparingTo("49.90");
        assertThat(catalog.of(Subscription.Plan.START).allows(3)).isTrue();
        assertThat(catalog.of(Subscription.Plan.START).allows(4)).isFalse();
        assertThat(catalog.of(Subscription.Plan.UNLIMITED).allows(10_000)).isTrue();
        assertThat(catalog.limitsFingerprint()).isEqualTo("START=3;PROFESSIONAL=15;UNLIMITED=unlimited;");
    }

    // O Início pode ficar sem nenhum cliente (decisão do Tito em 01/12/2026), e o Ilimitado pode ganhar um teto.
    @Test
    void zeroClientsOnTheStartPlanAndACapOnTheUnlimitedPlanAreAccepted() {
        PlanCatalog catalog = catalog(terms("0", 0), terms("49.90", 15), terms("99.90", 200));

        assertThat(catalog.of(Subscription.Plan.START).allows(0)).isTrue();
        assertThat(catalog.of(Subscription.Plan.START).allows(1)).isFalse();
        assertThat(catalog.limitsFingerprint()).isEqualTo("START=0;PROFESSIONAL=15;UNLIMITED=200;");
    }

    // FR-60: o Início só libera com o registro conferido; os planos pagos não exigem a conferência.
    @Test
    void theStartPlanNeedsTheVerifiedRegistrationButThePaidPlansDoNot() {
        PlanCatalog catalog = catalog(terms("0.00", 3), terms("49.90", 15), terms("99.90", null));

        assertThat(catalog.maxActiveClients(Subscription.Plan.START, false)).hasValue(0);
        assertThat(catalog.maxActiveClients(Subscription.Plan.START, true)).hasValue(3);
        assertThat(catalog.maxActiveClients(Subscription.Plan.PROFESSIONAL, false))
                .hasValue(15);
        assertThat(catalog.maxActiveClients(Subscription.Plan.UNLIMITED, false)).isEmpty();
    }

    @Test
    void anIncoherentCatalogIsRefused() {
        assertThatThrownBy(() -> catalog(terms("9.90", 3), terms("49.90", 15), terms("99.90", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Início é grátis");
        assertThatThrownBy(() -> catalog(terms("0", 3), terms("0", 15), terms("99.90", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PROFESSIONAL precisa ser maior que zero");
        assertThatThrownBy(() -> catalog(terms("0", 3), terms("49.90", 15), terms("0", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("UNLIMITED precisa ser maior que zero");
        assertThatThrownBy(() -> catalog(terms("0", 3), terms("49.90", 2), terms("99.90", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PROFESSIONAL não pode permitir menos");
        assertThatThrownBy(() -> catalog(terms("0", null), terms("49.90", 15), terms("99.90", null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("PROFESSIONAL não pode permitir menos");
        assertThatThrownBy(() -> catalog(terms("0", 3), terms("49.90", 15), terms("99.90", 10)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("UNLIMITED não pode permitir menos");
        assertThatThrownBy(() -> terms("-1", 3)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> terms("0", -1)).isInstanceOf(IllegalArgumentException.class);
        Map<Subscription.Plan, PlanCatalog.Terms> missing = new EnumMap<>(Subscription.Plan.class);
        missing.put(Subscription.Plan.START, terms("0", 3));
        assertThatThrownBy(() -> new PlanCatalog(missing))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Faltam os termos do plano PROFESSIONAL");
        // Limites iguais entre planos vizinhos são aceitos.
        assertThatCode(() -> catalog(terms("0", 15), terms("49.90", 15), terms("99.90", 15)))
                .doesNotThrowAnyException();
    }

    // DEV-0331: a recusa diz o plano e o número, para a tela do admin mostrar o erro no campo.
    @Test
    void theRefusalNamesThePlanAndTheTerm() {
        assertThatThrownBy(() -> catalog(terms("0", 3), terms("49.90", 2), terms("99.90", null)))
                .isInstanceOfSatisfying(PlanCatalog.InvalidCatalogException.class, refused -> {
                    assertThat(refused.plan()).hasValue(Subscription.Plan.PROFESSIONAL);
                    assertThat(refused.term()).isEqualTo(PlanCatalog.InvalidCatalogException.Term.MAX_ACTIVE_CLIENTS);
                });
        assertThatThrownBy(() -> terms("-1", 3))
                .isInstanceOfSatisfying(PlanCatalog.InvalidCatalogException.class, refused -> {
                    assertThat(refused.plan()).isEmpty();
                    assertThat(refused.term()).isEqualTo(PlanCatalog.InvalidCatalogException.Term.PRICE);
                    assertThat(refused.of(Subscription.Plan.START).plan()).hasValue(Subscription.Plan.START);
                });
    }

    // DEV-0331: o texto da auditoria volta aos mesmos termos, com o "sem limite" e o zero.
    @Test
    void theDescriptionReadsBackToTheSameTerms() {
        PlanCatalog catalog = catalog(terms("0.00", 0), terms("49.90", 15), terms("99.90", null));

        assertThat(catalog.describe()).isEqualTo("START=0.00/0;PROFESSIONAL=49.90/15;UNLIMITED=99.90/unlimited;");
        assertThat(PlanCatalog.parseDescription(catalog.describe())).isEqualTo(catalog.terms());
    }
}

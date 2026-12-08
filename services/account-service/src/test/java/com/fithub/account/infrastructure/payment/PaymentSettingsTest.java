package com.fithub.account.infrastructure.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** O catálogo dos planos sai de {@code fithub.plans.*} (DEV-0230); um plano sem preço impede a subida. */
class PaymentSettingsTest {

    private static PaymentSettings.PlanTerms terms(String price, Integer max) {
        return new PaymentSettings.PlanTerms(price == null ? null : new BigDecimal(price), max);
    }

    @Test
    void anEmptyLimitIsUnlimitedAndZeroStaysZero() {
        var catalog = new PaymentSettings()
                .planCatalog(new PaymentSettings.Plans(terms("0", 0), terms("49.90", 15), terms("99.90", null)));

        assertThat(catalog.of(Subscription.Plan.START).maxActiveClients()).hasValue(0);
        assertThat(catalog.of(Subscription.Plan.UNLIMITED).maxActiveClients()).isEmpty();
    }

    @Test
    void aPlanWithoutPriceOrMissingFromTheConfigurationIsRefused() {
        assertThatThrownBy(() -> new PaymentSettings()
                        .planCatalog(new PaymentSettings.Plans(terms("0", 3), terms("49.90", 15), null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Falta o preço do plano UNLIMITED em fithub.plans.");
        assertThatThrownBy(() -> new PaymentSettings()
                        .planCatalog(new PaymentSettings.Plans(terms("0", 3), terms(null, 15), terms("99.90", null))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Falta o preço do plano PROFESSIONAL em fithub.plans.");
    }

    // DEV-0302: os preços do Plus saem de fithub.plus.price; sem um deles, o serviço não sobe.
    @Test
    void thePlusPricesComeFromTheConfigurationAndBothAreRequired() {
        var plan = new PaymentSettings()
                .plusPlan(new PaymentSettings.PlusPrices(new BigDecimal("14.90"), new BigDecimal("119.90")));
        assertThat(plan.yearly()).isEqualByComparingTo("119.90");

        assertThatThrownBy(() ->
                        new PaymentSettings().plusPlan(new PaymentSettings.PlusPrices(new BigDecimal("14.90"), null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Faltam os preços do Plus em fithub.plus.price.");
        assertThatThrownBy(() ->
                        new PaymentSettings().plusPlan(new PaymentSettings.PlusPrices(null, new BigDecimal("119.90"))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Faltam os preços do Plus em fithub.plus.price.");
    }
}

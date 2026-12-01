package com.fithub.client.domain.link;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Termo de consentimento do vínculo na v3 (DEV-0242): a versão vigente e o que o texto precisa dizer ao cliente. */
class ConsentTermsTest {

    @Test
    void onlyV3IsTheCurrentVersion() {
        assertThat(ConsentTerms.CURRENT_VERSION).isEqualTo("v3");
        assertThat(ConsentTerms.isCurrent("v3")).isTrue();
        assertThat(ConsentTerms.isCurrent("v2")).isFalse();
        assertThat(ConsentTerms.isCurrent(null)).isFalse();
    }

    @Test
    void theTextTellsTheFollowUpDateTheLossOfAccessAndTheRenewalWithoutANewAcceptance() {
        assertThat(ConsentTerms.CURRENT_TEXT)
                .contains("até a data do acompanhamento")
                .contains("Depois dela, o profissional perde o acesso")
                .contains("renovar a data por até 30 dias depois do vencimento, sem um novo aceite seu")
                .contains("só com um novo convite e um novo aceite")
                .contains("Você pode encerrar o vínculo a qualquer momento");
    }
}

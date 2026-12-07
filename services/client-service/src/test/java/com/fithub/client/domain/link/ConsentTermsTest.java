package com.fithub.client.domain.link;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

/** Termo de consentimento do vínculo na v3 (DEV-0242): a versão vigente e o que o texto precisa dizer ao cliente. */
class ConsentTermsTest {

    @Test
    void onlyV4IsTheCurrentVersion() {
        assertThat(ConsentTerms.CURRENT_VERSION).isEqualTo("v4");
        assertThat(ConsentTerms.isCurrent("v4")).isTrue();
        assertThat(ConsentTerms.isCurrent("v3")).isFalse();
        assertThat(ConsentTerms.isCurrent(null)).isFalse();
    }

    @Test
    void theTextTellsTheTrainingHistoryChoice() {
        assertThat(ConsentTerms.CURRENT_TEXT)
                .contains(
                        "você escolhe se ele também vê os treinos e os recordes que você registrou antes deste vínculo")
                .contains("com outros personais ou na sua própria ficha")
                .contains("ele vê só o que você registrar a partir do aceite");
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

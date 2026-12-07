package com.fithub.client;

import com.fithub.client.domain.link.ConsentTerms;

/**
 * O trecho do corpo do aceite ({@code POST /links}) que os testes repetem: o consentimento na versão vigente do termo e
 * a escolha do histórico de treinos do convite de personal (DEV-0290, preparação da DEV-0228). Trocar a versão do termo
 * não exige mexer nos testes.
 */
final class AcceptBodies {

    static final String CONSENT = "\"consent\": true, \"termsVersion\": \"" + ConsentTerms.CURRENT_VERSION
            + "\", \"shareTrainingHistory\": true";

    private AcceptBodies() {}
}

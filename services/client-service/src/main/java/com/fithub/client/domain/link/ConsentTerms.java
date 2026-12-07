package com.fithub.client.domain.link;

import com.fithub.client.domain.invitation.SharedData;
import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;

/**
 * Termo de consentimento do vínculo (DEV-0036, FR-11, NFR-01). Versionado no próprio serviço: o aceite exige a
 * versão que a tela mostrou, e mudar o texto exige uma versão nova.
 *
 * <p>Decisão do Agent na ausência do Tito, para revisão: começou em {@code v1}, com o escopo do BR-04, e não se
 * grava IP nem aparelho (minimização). A {@code v2} (DEV-0160, decisão do Tito em 26/11/2026) inclui as restrições
 * de mobilidade e alimentares que o profissional registra sobre o cliente. Um vínculo aceito numa versão anterior fica
 * com o consentimento desatualizado até o cliente aceitar a vigente. A {@code v3} (DEV-0242, decisão do Tito em
 * 30/11/2026) diz que o acesso vai até a data do acompanhamento e que o profissional pode renová-la por até 30 dias.
 * A {@code v4} (DEV-0228, decisão do Tito em 01/12/2026) traz a escolha do histórico de treinos: no aceite de um
 * personal, o cliente decide se ele vê as sessões e os recordes de antes do vínculo, inclusive os da ficha própria.
 */
public final class ConsentTerms {

    public static final String CURRENT_VERSION = "v4";

    /**
     * Escopo do BR-04: o profissional vinculado vê o perfil, a saúde, as avaliações e as fotos. As restrições da v2 não
     * entram aqui (mudaria o contrato do {@code VinculoAtivado}): o aceite delas é registrado pela versão do termo.
     */
    public static final Set<SharedData> SCOPE = Collections.unmodifiableSet(EnumSet.allOf(SharedData.class));

    public static final String CURRENT_TEXT = """
            Ao aceitar, você autoriza este profissional a ver, enquanto o vínculo estiver ativo e até a data do \
            acompanhamento: seu perfil (nome, data de nascimento, gênero, altura e objetivo), seu perfil de saúde, \
            suas avaliações corporais e suas fotos de evolução. Você também autoriza o profissional a registrar e \
            consultar restrições sobre você: de mobilidade, no caso do personal, e alimentares, no caso do \
            nutricionista. No caso do personal, você escolhe se ele também vê os treinos e os recordes que você \
            registrou antes deste vínculo, com outros personais ou na sua própria ficha; se não escolher compartilhar, \
            ele vê só o que você registrar a partir do aceite. O acompanhamento tem uma data final, que aparece no seu \
            vínculo. Depois dela, o profissional perde o acesso. Ele pode renovar a data por até 30 dias depois do \
            vencimento, sem um novo \
            aceite seu, e volta a ver os mesmos dados; passado esse prazo, só com um novo convite e um novo aceite. \
            Você pode encerrar o vínculo a qualquer momento; o profissional perde o acesso na hora. Você continua \
            dono dos seus dados.""";

    private ConsentTerms() {}

    public static boolean isCurrent(String version) {
        return CURRENT_VERSION.equals(version);
    }
}

package com.fithub.training.domain.plan;

/**
 * Com vínculo de personal ativo, dentro do acompanhamento, a ficha que vale é a do personal (DEV-0256, decisão do Tito
 * em 01/12/2026): a ficha própria fica só para consulta e volta a ser editável quando o vínculo termina ou vence.
 */
public class OwnPlanLockedException extends RuntimeException {

    public OwnPlanLockedException() {
        super("Com personal ativo, a ficha que vale é a dele. A sua ficha própria fica para consulta e volta a ser"
                + " editável quando o vínculo terminar.");
    }
}

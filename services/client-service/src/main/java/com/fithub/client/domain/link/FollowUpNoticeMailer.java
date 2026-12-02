package com.fithub.client.domain.link;

/** Envio do aviso do fim do acompanhamento (DEV-0244). Devolve falso se o envio falhou. */
public interface FollowUpNoticeMailer {

    boolean send(FollowUpNotices.Due notice);
}

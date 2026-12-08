package com.fithub.client.domain.assessment;

import java.time.LocalDate;

/** O e-mail do aviso das fotos que vão sair por inatividade no plano grátis (DEV-0298). */
public interface InactivePhotosMailer {

    /** Envia o aviso com o dia da exclusão; falso se o envio falhou. */
    boolean send(InactivePhotos.NoticeDue notice, LocalDate eraseOn);
}

package com.fithub.client.infrastructure.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.fithub.client.domain.assessment.InactivePhotos;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

/** O texto do aviso das fotos por inatividade (DEV-0298, DEV-0310), sem SMTP: datas, link do app e o que continua. */
class SmtpInactivePhotosMailerTest {

    private final JavaMailSender sender = mock(JavaMailSender.class);
    private final SmtpInactivePhotosMailer mailer =
            new SmtpInactivePhotosMailer(sender, "FitHub <nao-responda@fithub.test>", "fithub://");

    private static InactivePhotos.NoticeDue notice(String name) {
        return new InactivePhotos.NoticeDue(UUID.randomUUID(), LocalDate.parse("2026-06-01"), "ana@fithub.test", name);
    }

    private SimpleMailMessage sent() {
        ArgumentCaptor<SimpleMailMessage> message = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(message.capture());
        return message.getValue();
    }

    @Test
    void theNoticeSaysWhenThePhotosLeaveWhatStaysAndHowToKeepThem() {
        assertThat(mailer.send(notice("Ana"), LocalDate.parse("2026-12-23"))).isTrue();

        SimpleMailMessage message = sent();
        assertThat(message.getTo()).containsExactly("ana@fithub.test");
        assertThat(message.getFrom()).isEqualTo("FitHub <nao-responda@fithub.test>");
        assertThat(message.getSubject()).isEqualTo("Suas fotos no FitHub serão apagadas em 23/12/2026");
        assertThat(message.getText())
                .startsWith("Olá, Ana!")
                .contains("não entra no app desde 01/06/2026")
                .contains("as fotos de\nevolução e as fotos do prato de quem fica 6 meses sem entrar são apagadas")
                .contains("Suas fotos de evolução e do prato serão apagadas em 23/12/2026")
                .contains("As avaliações, as medidas, as refeições\nregistradas e os seus outros registros")
                .contains("basta entrar no app antes dessa data: fithub://")
                .contains("\"Baixar meus dados\"");
    }

    @Test
    void withoutAProfileNameTheGreetingIsGeneric() {
        mailer.send(notice(null), LocalDate.parse("2026-12-23"));

        assertThat(sent().getText()).startsWith("Olá!\n");
    }

    @Test
    void aFailedSendIsReportedAsFalse() {
        doThrow(new MailSendException("SMTP fora")).when(sender).send(any(SimpleMailMessage.class));

        assertThat(mailer.send(notice("Ana"), LocalDate.parse("2026-12-23"))).isFalse();
    }
}

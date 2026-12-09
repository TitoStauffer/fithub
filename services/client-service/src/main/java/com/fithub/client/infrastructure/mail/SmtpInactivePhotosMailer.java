package com.fithub.client.infrastructure.mail;

import com.fithub.client.domain.assessment.InactivePhotos;
import com.fithub.client.domain.assessment.InactivePhotosMailer;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/**
 * Aviso das fotos de evolução e do prato (DEV-0310) que vão sair por inatividade no plano grátis, pelo SMTP configurado
 * (DEV-0298, ADR-012 item 7). O texto traz o nome do perfil, as datas e o link que abre o app, onde entrar já cancela a exclusão e o
 * Perfil tem o "Baixar meus dados"; nenhum dado de saúde. Falha de envio vira {@code false} e um log sem o endereço.
 */
@Component
class SmtpInactivePhotosMailer implements InactivePhotosMailer {

    private static final Logger log = LoggerFactory.getLogger(SmtpInactivePhotosMailer.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JavaMailSender sender;
    private final String from;
    private final String appLink;

    SmtpInactivePhotosMailer(
            JavaMailSender sender,
            @Value("${fithub.mail.from:FitHub <nao-responda@fithub.local>}") String from,
            @Value("${fithub.photos.app-link:fithub://}") String appLink) {
        this.sender = sender;
        this.from = from;
        this.appLink = appLink;
    }

    @Override
    public boolean send(InactivePhotos.NoticeDue notice, LocalDate eraseOn) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(notice.email());
        String erase = DATE.format(eraseOn);
        String greeting = notice.clientName() == null ? "Olá!" : "Olá, %s!".formatted(notice.clientName());
        message.setSubject("Suas fotos no FitHub serão apagadas em " + erase);
        message.setText("""
                %s

                Você está no plano grátis do FitHub e não entra no app desde %s. No plano grátis, as fotos de
                evolução e as fotos do prato de quem fica 6 meses sem entrar são apagadas.

                Suas fotos de evolução e do prato serão apagadas em %s. As avaliações, as medidas, as refeições
                registradas e os seus outros registros continuam.

                Para manter as fotos, basta entrar no app antes dessa data: %s

                Se quiser guardar uma cópia de tudo, no app abra o Perfil e toque em "Baixar meus dados".
                """.formatted(greeting, DATE.format(notice.lastAccessOn()), erase, appLink));
        try {
            sender.send(message);
            return true;
        } catch (MailException failure) {
            // Sem o endereço nem o nome no log: só o tipo da falha.
            log.warn(
                    "Falha ao enviar o aviso das fotos por inatividade: {}",
                    failure.getClass().getSimpleName());
            return false;
        }
    }
}

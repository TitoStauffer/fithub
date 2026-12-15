package com.fithub.client.infrastructure.mail;

import com.fithub.client.domain.link.FollowUpNoticeMailer;
import com.fithub.client.domain.link.FollowUpNotices;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.format.DateTimeFormatter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

/**
 * Aviso do fim do acompanhamento pelo SMTP configurado (DEV-0244, FR-63). O texto traz os nomes, o tipo do profissional e
 * a data; nenhum dado de saúde. Falha de envio vira {@code false} e um log sem o endereço nem os nomes.
 */
@Component
class SmtpFollowUpNoticeMailer implements FollowUpNoticeMailer {

    private static final Logger log = LoggerFactory.getLogger(SmtpFollowUpNoticeMailer.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final JavaMailSender sender;
    private final String from;

    SmtpFollowUpNoticeMailer(
            JavaMailSender sender, @Value("${fithub.mail.from:FitHub <nao-responda@fithub.local>}") String from) {
        this.sender = sender;
        this.from = from;
    }

    @Override
    public boolean send(FollowUpNotices.Due notice) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(notice.email());
        String until = DATE.format(notice.followUpUntil());
        if (notice.recipient() == FollowUpNotices.Recipient.CLIENT) {
            message.setSubject("Seu acompanhamento com %s vai até %s".formatted(notice.professionalName(), until));
            message.setText("""
                    Olá!

                    O seu acompanhamento com %s, %s, vai até %s.

                    Depois dessa data, %s deixa de ver os seus dados no FitHub até renovar o acompanhamento. Se quiser
                    continuar, combine a renovação com o profissional.

                    Os seus registros continuam com você, qualquer que seja a decisão.
                    """.formatted(
                    notice.professionalName(), label(notice.professionalType()), until, notice.professionalName()));
        } else {
            // O termo é o do tipo do vínculo, que é a profissão de quem recebe (DEV-0360, PRD "Termo por profissão").
            String term = followedTerm(notice.professionalType());
            String client = notice.clientName() == null ? "um %s seu".formatted(term) : notice.clientName();
            message.setSubject("O acompanhamento de %s vai até %s".formatted(client, until));
            message.setText("""
                    Olá, %s!

                    O acompanhamento de %s vai até %s.

                    Depois dessa data, você deixa de ver os dados do %s no FitHub até renovar. Para continuar,
                    renove o acompanhamento no FitHub antes dessa data.
                    """.formatted(notice.professionalName(), client, until, term));
        }
        try {
            sender.send(message);
            return true;
        } catch (MailException failure) {
            // Sem o endereço nem os nomes no log: só o tipo da falha.
            log.warn(
                    "Falha ao enviar o aviso do acompanhamento: {}",
                    failure.getClass().getSimpleName());
            return false;
        }
    }

    private static String label(ProfessionalType type) {
        return type == ProfessionalType.NUTRITIONIST ? "nutricionista" : "personal trainer";
    }

    /** Quem a nutricionista acompanha é paciente; quem o personal acompanha, aluno. */
    private static String followedTerm(ProfessionalType type) {
        return type == ProfessionalType.NUTRITIONIST ? "paciente" : "aluno";
    }
}

package com.fithub.client.infrastructure.mail;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.fithub.client.domain.link.FollowUpNotices;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

/**
 * O aviso do fim do acompanhamento para o profissional, sem SMTP (DEV-0360): o texto diz "aluno" ao personal e
 * "paciente" à nutricionista, nunca "cliente".
 */
class SmtpFollowUpNoticeMailerTest {

    private final JavaMailSender sender = mock(JavaMailSender.class);
    private final SmtpFollowUpNoticeMailer mailer =
            new SmtpFollowUpNoticeMailer(sender, "FitHub <nao-responda@fithub.test>");

    private static FollowUpNotices.Due toProfessional(ProfessionalType type, String clientName) {
        return new FollowUpNotices.Due(
                UUID.randomUUID(),
                LocalDate.parse("2026-11-30"),
                FollowUpNotices.Recipient.PROFESSIONAL,
                "prof@fithub.test",
                "Paula",
                type,
                clientName);
    }

    private SimpleMailMessage sent() {
        ArgumentCaptor<SimpleMailMessage> message = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(message.capture());
        return message.getValue();
    }

    @Test
    void thePersonalReadsTheStudentTerm() {
        assertThat(mailer.send(toProfessional(ProfessionalType.PERSONAL_TRAINER, null)))
                .isTrue();

        SimpleMailMessage message = sent();
        assertThat(message.getSubject()).isEqualTo("O acompanhamento de um aluno seu vai até 30/11/2026");
        assertThat(message.getText())
                .startsWith("Olá, Paula!")
                .contains("você deixa de ver os dados do aluno no FitHub")
                .doesNotContainIgnoringCase("cliente");
    }

    @Test
    void theNutritionistReadsThePatientTerm() {
        mailer.send(toProfessional(ProfessionalType.NUTRITIONIST, null));

        SimpleMailMessage message = sent();
        assertThat(message.getSubject()).isEqualTo("O acompanhamento de um paciente seu vai até 30/11/2026");
        assertThat(message.getText())
                .contains("você deixa de ver os dados do paciente no FitHub")
                .doesNotContainIgnoringCase("cliente");
    }

    @Test
    void withTheNameTheSubjectUsesIt() {
        mailer.send(toProfessional(ProfessionalType.NUTRITIONIST, "Ana"));

        SimpleMailMessage message = sent();
        assertThat(message.getSubject()).isEqualTo("O acompanhamento de Ana vai até 30/11/2026");
        assertThat(message.getText()).contains("O acompanhamento de Ana vai até 30/11/2026.");
    }
}

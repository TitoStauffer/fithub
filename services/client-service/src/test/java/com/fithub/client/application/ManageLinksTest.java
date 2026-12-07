package com.fithub.client.application;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionOperations;

/** Renovação do acompanhamento no caso de uso (DEV-0224), com o repositório simulado para o caso da corrida. */
class ManageLinksTest {

    private static final Instant NOW = Instant.parse("2026-11-23T12:00:00Z");

    // O vínculo foi encerrado, ou o prazo virou, entre a leitura e a gravação: o banco não muda nada, e responder
    // como se a data tivesse sido gravada enganaria o profissional.
    @Test
    void renewingFailsWhenTheLinkEndedOrLeftTheGracePeriodBetweenTheReadAndTheWrite() {
        UUID professional = UUID.randomUUID();
        Link link = Link.start(
                UUID.randomUUID(),
                UUID.randomUUID(),
                professional,
                ProfessionalType.PERSONAL_TRAINER,
                null,
                NOW,
                3,
                true);
        LinkRepository links = mock(LinkRepository.class);
        when(links.findById(link.id())).thenReturn(Optional.of(link));
        when(links.renew(any(), any())).thenReturn(false);
        ManageLinks manageLinks = new ManageLinks(
                links,
                mock(LinkEvents.class),
                TransactionOperations.withoutTransaction(),
                Clock.fixed(NOW, ZoneOffset.UTC));

        assertThatThrownBy(
                        () -> manageLinks.renewFollowUp(professional.toString(), link.id(), LocalDate.of(2027, 1, 31)))
                .isInstanceOf(Link.RenewalClosedException.class);
    }
}

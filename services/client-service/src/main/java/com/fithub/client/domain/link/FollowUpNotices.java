package com.fithub.client.domain.link;

import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Os avisos do fim do acompanhamento (DEV-0244, FR-63): quem avisar e a reserva de cada aviso. */
public interface FollowUpNotices {

    /** Quem recebe o aviso: o cliente ou o profissional do vínculo. */
    enum Recipient {
        CLIENT,
        PROFESSIONAL
    }

    /**
     * Um aviso a enviar: o vínculo ativo, a data do acompanhamento, o destinatário com o e-mail guardado e os nomes para
     * o texto. O nome do cliente é nulo se ele não tem perfil.
     */
    record Due(
            UUID linkId,
            LocalDate followUpUntil,
            Recipient recipient,
            String email,
            String professionalName,
            ProfessionalType professionalType,
            String clientName) {}

    /**
     * Os avisos de vínculos ativos com a data do acompanhamento de {@code from} a {@code to}, inclusive, cujo
     * destinatário tem e-mail guardado: os ainda não reservados primeiro e, depois, os que falharam até
     * {@code retryBefore}. Um aviso que falha sempre não toma o lugar dos novos.
     */
    List<Due> due(LocalDate from, LocalDate to, Instant retryBefore, int limit);

    /**
     * Reserva o aviso, ou de novo o que falhou até {@code retryBefore}; devolve falso se outra rodada (ou outra
     * instância) já o reservou.
     */
    boolean claim(UUID linkId, LocalDate followUpUntil, Recipient recipient, Instant at, Instant retryBefore);

    /** Marca o envio que falhou, para uma rodada depois de {@code retryBefore} tentar de novo. */
    void fail(UUID linkId, LocalDate followUpUntil, Recipient recipient, Instant at);
}

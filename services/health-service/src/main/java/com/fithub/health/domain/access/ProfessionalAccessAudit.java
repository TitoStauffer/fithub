package com.fithub.health.domain.access;

import com.fithub.health.domain.day.SummaryPeriod;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Registro de auditoria das leituras dos dados de saúde pelo profissional vinculado (DEV-0319, NFR-03, ADR-019, item
 * 6), no padrão do training e do nutrition: quem leu, de quem, o quê, o período e quando. Nunca copia o dado lido. Fica
 * 6 meses e continua depois da exclusão da conta, até o prazo (ADR-012, item 6).
 */
public interface ProfessionalAccessAudit {

    /** O que foi lido. */
    enum Resource {
        HEALTH_SUMMARY
    }

    /** Uma leitura registrada, para a exportação dos dados do cliente. */
    record AccessRecord(UUID professionalId, Resource resource, SummaryPeriod period, Instant accessedAt) {}

    void record(UUID professionalId, UUID clientId, Resource resource, SummaryPeriod period, Instant at);

    /** Leituras dos dados do cliente, da mais nova para a mais antiga. */
    List<AccessRecord> logOf(UUID clientId);

    /** Tira o que foi registrado antes de {@code cutoff}. Devolve quantos registros saíram. */
    int purgeBefore(Instant cutoff);
}

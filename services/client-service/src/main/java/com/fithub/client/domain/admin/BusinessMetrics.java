package com.fithub.client.domain.admin;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;

/**
 * Números do negócio que o client-service tem, para o painel de admin (DEV-0329, ADR-021): só contagens, nunca uma linha
 * de pessoa nem dado de saúde. As regras de contagem estão no ADR-021 ("Números do negócio").
 */
public interface BusinessMetrics {

    /**
     * Os números de agora.
     *
     * @param clients clientes com conta (com o perfil de cliente)
     * @param activeClients clientes com o último acesso a partir de {@code activeSince}
     * @param activeProfessionals profissionais com o último acesso a partir de {@code activeSince}
     * @param personalTrainerLinks vínculos ativos com personal, dentro da data do acompanhamento
     * @param nutritionistLinks vínculos ativos com nutricionista, dentro da data do acompanhamento
     */
    record Snapshot(
            long clients,
            long activeClients,
            long activeProfessionals,
            long personalTrainerLinks,
            long nutritionistLinks) {}

    /** Clientes que criaram o perfil num mês do calendário de São Paulo. */
    record Month(YearMonth month, long newClients) {}

    /**
     * @param activeSince o primeiro dia da janela de ativos, no calendário de São Paulo
     * @param today hoje, no calendário de São Paulo: o vínculo vale até a data do acompanhamento, inclusive
     */
    Snapshot snapshot(LocalDate activeSince, LocalDate today);

    /** Um item por mês, de {@code first} a {@code last} inclusive, em ordem; o mês sem cliente novo vem zerado. */
    List<Month> months(YearMonth first, YearMonth last);
}

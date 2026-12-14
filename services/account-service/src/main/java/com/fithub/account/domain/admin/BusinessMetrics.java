package com.fithub.account.domain.admin;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.YearMonth;
import java.util.List;

/**
 * Números do negócio que o account-service tem, para o painel de admin (DEV-0329, ADR-021): só contagens e somas,
 * nunca uma linha de pessoa. As regras de contagem estão no ADR-021 ("Números do negócio").
 */
public interface BusinessMetrics {

    /**
     * Os números de agora.
     *
     * @param professionals profissionais cadastrados
     * @param startPlan profissionais no Início (sem período pago valendo)
     * @param professionalPlan profissionais no Profissional com o período pago valendo
     * @param unlimitedPlan profissionais no Ilimitado com o período pago valendo
     * @param plusClients clientes com o Plus pago valendo
     */
    record Snapshot(long professionals, long startPlan, long professionalPlan, long unlimitedPlan, long plusClients) {}

    /**
     * Os números de um mês do calendário de São Paulo.
     *
     * @param newProfessionals profissionais cadastrados no mês
     * @param newSubscriptions assinaturas do Asaas que começaram no mês, do profissional e do Plus
     * @param revenue soma das cobranças confirmadas no mês e não estornadas, do profissional e do Plus
     * @param professionalConversions profissionais cuja primeira cobrança confirmada foi no mês
     * @param plusConversions clientes cuja primeira cobrança do Plus confirmada foi no mês
     * @param cancellations assinaturas do Asaas que terminaram no mês, do profissional e do Plus
     */
    record Month(
            YearMonth month,
            long newProfessionals,
            long newSubscriptions,
            BigDecimal revenue,
            long professionalConversions,
            long plusConversions,
            long cancellations) {}

    Snapshot snapshot(Instant now);

    /** Um item por mês, de {@code first} a {@code last} inclusive, em ordem; o mês sem movimento vem zerado. */
    List<Month> months(YearMonth first, YearMonth last);
}

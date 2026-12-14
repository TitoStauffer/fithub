package com.fithub.client.domain.admin;

import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * As contas como o client-service as conhece, para a busca, o detalhe (DEV-0330) e a lista filtrável (DEV-0354) do
 * painel de admin (ADR-021): o nome (do perfil de cliente ou da projeção do profissional), o e-mail guardado do token
 * (DEV-0244), os papéis, o plano e o último acesso. Nada de saúde: nem o perfil de saúde, nem as medidas, nem os campos
 * do perfil além do nome.
 */
public interface AdminAccounts {

    /**
     * Uma conta no resultado da busca.
     *
     * @param name o nome do perfil de cliente ou, sem ele, o do profissional; nulo se a conta só tem o e-mail
     * @param email nulo se o serviço ainda não guardou o e-mail da conta
     * @param client se a conta tem o perfil de cliente
     * @param professionalType o tipo do profissional; nulo se a conta não é profissional
     */
    record Summary(UUID id, String name, String email, boolean client, ProfessionalType professionalType) {}

    /** As contas com este e-mail, sem diferenciar maiúsculas, no máximo {@code limit}. */
    List<Summary> findByEmail(String email, int limit);

    /** As contas cujo nome contém o trecho, sem diferenciar maiúsculas, em ordem de nome, no máximo {@code limit}. */
    List<Summary> findByName(String fragment, int limit);

    /**
     * A conta, com o que o client-service sabe dela.
     *
     * @param name o nome do perfil de cliente ou, sem ele, o do profissional; nulo se a conta só tem o e-mail
     * @param clientSince quando o perfil de cliente foi criado; nulo se a conta não é cliente
     * @param clientLastAccess o dia do último acesso como cliente (São Paulo); nulo se nunca foi registrado
     * @param professionalType nulo se a conta não é profissional
     * @param professionalSince quando o cadastro de profissional foi feito; nulo se a conta não é profissional
     * @param professionalLastAccess o dia do último acesso como profissional; nulo se nunca foi registrado
     */
    record Account(
            UUID id,
            String name,
            String email,
            Instant clientSince,
            LocalDate clientLastAccess,
            ProfessionalType professionalType,
            Instant professionalSince,
            LocalDate professionalLastAccess) {}

    /** Vazio se o serviço não conhece a conta: sem perfil de cliente, sem cadastro de profissional e sem e-mail. */
    Optional<Account> find(UUID id);

    /** O tipo de conta no filtro da lista (DEV-0354). */
    enum AccountType {
        /** Tem o perfil de cliente. */
        CLIENT,
        /** Tem o cadastro de profissional. */
        PROFESSIONAL
    }

    /** O plano no filtro da lista: grátis, o Plus do cliente ou o plano pago do profissional. */
    enum PlanFilter {
        FREE,
        PLUS,
        PAID
    }

    /** A ordem da lista, sempre com o id para desempatar. */
    enum Sort {
        /** Da conta mais nova para a mais antiga. */
        CREATED_AT,
        /** Do acesso mais recente para o mais antigo; sem acesso registrado, no fim. */
        LAST_ACCESS,
        /** Do fim do período pago mais próximo para o mais distante; quem nunca pagou, no fim. */
        PAID_UNTIL
    }

    /**
     * Os filtros da lista. Nulo é "qualquer".
     *
     * @param type o lado da conta; nulo lista clientes e profissionais
     * @param plan com o tipo, o plano daquele lado; sem o tipo, grátis é a conta sem o Plus e sem o plano pago
     * @param active se acessou nos últimos 30 dias, como cliente ou como profissional
     */
    record ListFilter(AccountType type, PlanFilter plan, Boolean active, Sort sort) {}

    /**
     * O instante da leitura e as datas que decidem o plano e o ativo, calculadas pela aplicação.
     *
     * @param activeSince o primeiro dia da janela de ativos (São Paulo)
     * @param coveredSince o menor último dia de acompanhamento que ainda dá o Plus depois do vínculo
     * @param endedAfter o vínculo encerrado depois deste instante ainda dá o Plus
     */
    record Moment(Instant now, LocalDate activeSince, LocalDate coveredSince, Instant endedAfter) {}

    /**
     * Uma conta da lista. As datas são da conta: a criação mais antiga e o acesso mais recente entre os dois lados.
     *
     * @param name o nome do perfil de cliente ou, sem ele, o do profissional
     * @param email nulo se o serviço ainda não guardou o e-mail da conta
     * @param lastAccessOn nulo se nunca foi registrado
     * @param clientPlan o plano do cliente agora; nulo se a conta não é cliente
     * @param professionalType nulo se a conta não é profissional
     * @param professionalPaid se o período pago do profissional vale agora
     */
    record Listed(
            UUID id,
            String name,
            String email,
            Instant createdAt,
            LocalDate lastAccessOn,
            ClientEntitlement.Plan clientPlan,
            ProfessionalType professionalType,
            boolean professionalPaid) {}

    /** Uma página da lista, com até {@code limit} contas a partir da posição {@code offset}. */
    List<Listed> list(ListFilter filter, Moment moment, int limit, long offset);
}

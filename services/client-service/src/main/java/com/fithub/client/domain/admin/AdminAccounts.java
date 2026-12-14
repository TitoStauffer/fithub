package com.fithub.client.domain.admin;

import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * As contas como o client-service as conhece, para a busca e o detalhe do painel de admin (DEV-0330, ADR-021): o nome
 * (do perfil de cliente ou da projeção do profissional), o e-mail guardado do token (DEV-0244), os papéis e o último
 * acesso. Nada de saúde: nem o perfil de saúde, nem as medidas, nem os campos do perfil além do nome.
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
}

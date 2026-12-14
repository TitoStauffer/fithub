package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.account.AccessRecords;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class JdbcAccessRecords implements AccessRecords {

    private final JdbcClient jdbc;

    JdbcAccessRecords(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void record(UUID clientId, LocalDate on) {
        // Só com perfil: a conta excluída perde o perfil, então a requisição que a exclui (ou uma posterior, com o
        // token
        // ainda válido) não recria o dado (ADR-012); quem volta e cria o perfil de novo passa a ser registrado. A data
        // só avança, então no mesmo dia nada é escrito.
        jdbc.sql("""
                        insert into client_last_access (client_id, last_access_on)
                        select :clientId, :on
                         where exists (select 1 from client_profile where account_id = :account)
                        on conflict (client_id) do update set last_access_on = excluded.last_access_on
                         where client_last_access.last_access_on < excluded.last_access_on
                        """)
                .param("clientId", clientId)
                .param("on", on)
                .param("account", clientId.toString())
                .update();
    }

    @Override
    public void recordProfessional(UUID professionalId, LocalDate on) {
        // Só com o cadastro do profissional (vindo do ProfissionalCadastrado); a data só avança, como a do cliente. A
        // FK
        // também recusaria quem não tem cadastro, mas como falha, que o interceptor mandaria para o log a cada
        // requisição até o evento chegar: o exists evita a escrita sem erro.
        jdbc.sql("""
                        insert into professional_last_access (professional_id, last_access_on)
                        select :professionalId, :on
                         where exists (select 1 from professional where id = :professionalId)
                        on conflict (professional_id) do update set last_access_on = excluded.last_access_on
                         where professional_last_access.last_access_on < excluded.last_access_on
                        """).param("professionalId", professionalId).param("on", on).update();
    }

    @Override
    public Optional<LocalDate> lastAccessOf(UUID clientId) {
        return jdbc.sql("select last_access_on from client_last_access where client_id = :clientId")
                .param("clientId", clientId)
                .query(LocalDate.class)
                .optional();
    }
}

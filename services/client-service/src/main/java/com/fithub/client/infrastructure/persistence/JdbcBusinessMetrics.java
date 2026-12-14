package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.admin.BusinessMetrics;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Os números do negócio no Postgres do client-service (DEV-0329): só contagens, agrupadas por mês de São Paulo. */
@Repository
class JdbcBusinessMetrics implements BusinessMetrics {

    private final JdbcClient jdbc;

    JdbcBusinessMetrics(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Snapshot snapshot(LocalDate activeSince, LocalDate today) {
        // Cliente ativo precisa ter o perfil: a exclusão da conta apaga os dois, mas a contagem não depende da ordem.
        // Os vínculos ativos saem de uma leitura só, com o tipo no filter: cada condição aparece uma vez na consulta.
        return jdbc.sql("""
                        select (select count(*) from client_profile) as clients,
                               (select count(*) from client_last_access a
                                  join client_profile p on p.account_id = a.client_id::text
                                 where a.last_access_on >= :activeSince) as active_clients,
                               (select count(*) from professional_last_access
                                 where last_access_on >= :activeSince) as active_professionals,
                               l.personal_trainer_links,
                               l.nutritionist_links
                          from (select count(*) filter (where professional_type = 'PERSONAL_TRAINER')
                                           as personal_trainer_links,
                                       count(*) filter (where professional_type = 'NUTRITIONIST') as nutritionist_links
                                  from client_link
                                 where status = 'ACTIVE' and follow_up_until >= :today) l
                        """)
                .param("activeSince", activeSince)
                .param("today", today)
                .query((row, index) -> new Snapshot(
                        row.getLong("clients"),
                        row.getLong("active_clients"),
                        row.getLong("active_professionals"),
                        row.getLong("personal_trainer_links"),
                        row.getLong("nutritionist_links")))
                .single();
    }

    @Override
    public List<Month> months(YearMonth first, YearMonth last) {
        // Sem janela no SQL: o laço abaixo já descarta o mês fora dos 12, então um filtro por created_at não mudaria o
        // resultado (e, sem índice na coluna, não pouparia a leitura). A janela é o laço.
        Map<String, Long> newClients =
                jdbc
                        .sql("""
                        select to_char(created_at at time zone 'America/Sao_Paulo', 'YYYY-MM') as month,
                               count(*) as total
                          from client_profile
                         group by 1
                        """)
                        .query((row, index) -> Map.entry(row.getString("month"), row.getLong("total")))
                        .list()
                        .stream()
                        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        List<Month> months = new ArrayList<>();
        for (YearMonth month = first; !month.isAfter(last); month = month.plusMonths(1)) {
            months.add(new Month(month, newClients.getOrDefault(month.toString(), 0L)));
        }
        return months;
    }
}

package com.fithub.training;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Deixa o cliente no Plus pela projeção do direito (DEV-0234), como se o client-service tivesse publicado um vínculo
 * acompanhado por mais 30 dias. No grátis, o cliente tem 1 ficha própria, gráficos de 90 dias e só recordes
 * automáticos; os testes que exercitam o resto partem daqui.
 */
final class PlusClients {

    private PlusClients() {}

    static void plus(JdbcClient jdbc, UUID client) {
        jdbc.sql("""
                        insert into client_entitlement (client_id, linked_until, occurred_at)
                        values (:client, :until, :at)
                        """)
                .param("client", client)
                .param(
                        "until",
                        Date.valueOf(
                                LocalDate.now(ZoneId.of("America/Sao_Paulo")).plusDays(30)))
                .param("at", Timestamp.from(Instant.now()))
                .update();
    }
}

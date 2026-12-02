package com.fithub.training;

import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Com personal ativo, a ficha própria fica só para consulta (DEV-0256). Os testes que precisam da ficha própria ao lado
 * da do personal montam a própria como se fosse antes do vínculo: os vínculos ativos do cliente ficam encerrados durante
 * o passo e voltam a ser ativos no fim.
 */
final class BeforeThePersonal {

    private BeforeThePersonal() {}

    @FunctionalInterface
    interface Step<T> {
        T run() throws Exception;
    }

    static <T> T run(JdbcClient jdbc, UUID client, Step<T> step) throws Exception {
        List<UUID> active = jdbc.sql("select link_id from client_link where client_id = :client and status = 'ACTIVE'")
                .param("client", client)
                .query(UUID.class)
                .list();
        jdbc.sql("update client_link set status = 'ENDED', ended_at = now() where link_id in (:ids)")
                .param("ids", active.isEmpty() ? List.of(UUID.randomUUID()) : active)
                .update();
        try {
            return step.run();
        } finally {
            jdbc.sql("update client_link set status = 'ACTIVE', ended_at = null where link_id in (:ids)")
                    .param("ids", active.isEmpty() ? List.of(UUID.randomUUID()) : active)
                    .update();
        }
    }
}

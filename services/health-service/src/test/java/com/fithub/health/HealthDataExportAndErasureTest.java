package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Exportação e exclusão da conta de ponta a ponta com os dados do E15 (DEV-0328; FR-62, NFR-01; ADR-012, itens 1 e 6;
 * ADR-019, item 9). Tudo entra pelos caminhos reais: os vínculos pelos eventos do client-service, os totais diários
 * pela sincronização do app, os aceites pela tela "Quem vê", com a versão do termo lida da própria API, e a leitura do
 * personal pelo resumo. A exportação traz os dias, os aceites, o histórico e a leitura; depois do {@code ContaExcluida}
 * ela volta vazia, salvo a auditoria das leituras, que fica até o prazo de 6 meses, e o outro cliente fica intacto.
 */
class HealthDataExportAndErasureTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.client";

    /** As tabelas que a exclusão esvazia (a lista do {@code JdbcClientErasure}), conferidas no banco. */
    private static final List<String> CLIENT_TABLES =
            List.of("client_link", "health_consent", "health_consent_history", "health_day_metric");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    RabbitTemplate rabbit;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<uuid>}: cliente; {@code personal-<uuid>}: personal. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix =
                    Map.of("conta-", List.of("client"), "personal-", List.of("personal"));
            return token -> rolesByPrefix.entrySet().stream()
                    .filter(entry -> token.startsWith(entry.getKey()))
                    .findFirst()
                    .map(entry -> Jwt.withTokenValue(token)
                            .header("alg", "none")
                            .subject(token.substring(entry.getKey().length()))
                            .claim("realm_access", Map.of("roles", entry.getValue()))
                            .issuedAt(Instant.now())
                            .expiresAt(Instant.now().plusSeconds(300))
                            .build())
                    .orElseThrow(() -> new BadJwtException("token inválido"));
        }
    }

    /** O dia de São Paulo, o mesmo "hoje" da sincronização e do resumo. */
    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Sao_Paulo"));
    }

    private static final String DAY = """
            {"date": "%s", "steps": %d, "distanceMeters": 6200, "activeCalories": 350,
             "sleep": {"totalMinutes": 420, "deepMinutes": 90},
             "heartRate": {"average": 72, "minimum": 50, "maximum": 160, "resting": 58},
             "activities": [{"type": "running", "minutes": 30, "sessions": 1}]}
            """;

    // --- Os caminhos reais de cada dado ---

    /** Publica um evento do client-service, conferido contra o contrato, e espera o consumo. */
    private void publish(String routingKey, EventContract contract, String payload) throws InterruptedException {
        assertThat(EventContracts.validate(contract, payload)).isEmpty();
        String eventId = UUID.randomUUID().toString();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, routingKey, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(:id as uuid)")
                            .param("id", eventId)
                            .query(Integer.class)
                            .single()
                    > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O evento não foi processado.");
    }

    /** O vínculo ativado no client-service; devolve o id do vínculo. */
    private UUID activate(UUID client, UUID professional, String type) throws InterruptedException {
        UUID link = UUID.randomUUID();
        publish("client.link-activated.v1", EventContract.LINK_ACTIVATED_V1, """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "%s",
                 "consentScope": ["profile"], "occurredAt": "%s"}
                """.formatted(
                        link, client, professional, type, Instant.now()));
        return link;
    }

    private void deleteAccount(UUID client) throws InterruptedException {
        publish("client.account-deleted.v1", EventContract.ACCOUNT_DELETED_V1, """
                {"clientId": "%s", "occurredAt": "%s"}
                """.formatted(
                        client, Instant.now().truncatedTo(ChronoUnit.MICROS)));
    }

    private void sync(UUID client, String... days) throws Exception {
        mvc.perform(put("/me/health/days")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"days\": [" + String.join(", ", days) + "]}"))
                .andExpect(status().isNoContent());
    }

    /** A versão vigente do termo, como a tela a recebe (aprendizado versao-do-termo-vem-da-api). */
    private String termsVersion(UUID client) throws Exception {
        String body = mvc.perform(get("/me/health/consents").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        return JsonPath.read(body, "$.termsVersion");
    }

    private void consent(UUID client, UUID professional, String body) throws Exception {
        mvc.perform(put("/me/health/consents/" + professional)
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk());
    }

    private void grant(UUID client, UUID professional) throws Exception {
        consent(client, professional, "{\"granted\": true, \"termsVersion\": \"" + termsVersion(client) + "\"}");
    }

    private void revoke(UUID client, UUID professional) throws Exception {
        consent(client, professional, "{\"granted\": false}");
    }

    private ResultActions export(UUID client) throws Exception {
        return mvc.perform(get("/me/export").header("Authorization", "Bearer conta-" + client));
    }

    /** Linhas do cliente em cada tabela que a exclusão esvazia, na ordem de {@link #CLIENT_TABLES}. */
    private List<Integer> rows(UUID client) {
        // Nome de tabela fixo deste teste, nunca entrada externa.
        return CLIENT_TABLES.stream()
                .map(table -> jdbc.sql("select count(*) from " + table + " where client_id = :c")
                        .param("c", client)
                        .query(Integer.class)
                        .single())
                .toList();
    }

    private int accessLogRows(UUID client) {
        return jdbc.sql("select count(*) from professional_access_log where client_id = :c")
                .param("c", client)
                .query(Integer.class)
                .single();
    }

    /**
     * Um cliente com tudo o que o E15 guarda: dois vínculos (personal e nutricionista), dois dias sincronizados, o aceite
     * do personal ligado, o da nutricionista ligado e desligado (três linhas no histórico) e uma leitura do personal.
     */
    private UUID clientWithEverything(UUID personal, UUID nutritionist) throws Exception {
        UUID client = UUID.randomUUID();
        activate(client, personal, "personal_trainer");
        activate(client, nutritionist, "nutritionist");
        sync(client, DAY.formatted(today().minusDays(2), 7000), DAY.formatted(today().minusDays(1), 9000));
        grant(client, personal);
        grant(client, nutritionist);
        revoke(client, nutritionist);
        mvc.perform(get("/clients/" + client + "/health/summary")
                        .param("period", "week")
                        .header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());
        return client;
    }

    @Test
    void theExportBringsEveryHealthDataAndTheAccountDeletionErasesItAllButTheAccessLog() throws Exception {
        UUID personal = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        UUID client = clientWithEverything(personal, nutritionist);
        UUID other = clientWithEverything(personal, nutritionist);
        String version = termsVersion(client);

        // Antes da exclusão: os dias, os aceites, o histórico e a leitura, só deste cliente.
        export(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(2))
                .andExpect(jsonPath("$.days[0].date").value(today().minusDays(2).toString()))
                .andExpect(jsonPath("$.days[0].steps").value(7000))
                .andExpect(jsonPath("$.days[1].steps").value(9000))
                .andExpect(jsonPath("$.days[1].sleep.totalMinutes").value(420))
                .andExpect(jsonPath("$.days[1].heartRate.resting").value(58))
                .andExpect(jsonPath("$.days[1].activities[0].type").value("running"))
                .andExpect(jsonPath("$.consents.length()").value(2))
                // Da mudança mais antiga para a mais nova: o personal ligou antes de a nutricionista ser desligada.
                .andExpect(jsonPath("$.consents[0].professionalId").value(personal.toString()))
                .andExpect(jsonPath("$.consents[0].granted").value(true))
                .andExpect(jsonPath("$.consents[0].termsVersion").value(version))
                .andExpect(jsonPath("$.consents[1].professionalId").value(nutritionist.toString()))
                .andExpect(jsonPath("$.consents[1].granted").value(false))
                .andExpect(jsonPath("$.consentHistory.length()").value(3))
                .andExpect(jsonPath("$.consentHistory[*].granted").value(contains(true, true, false)))
                .andExpect(jsonPath("$.consentHistory[*].origin").value(everyItem(is("CLIENT"))))
                .andExpect(jsonPath("$.accessLog.length()").value(1))
                .andExpect(jsonPath("$.accessLog[0].professionalId").value(personal.toString()))
                .andExpect(jsonPath("$.accessLog[0].resource").value("HEALTH_SUMMARY"));
        assertThat(rows(client)).containsExactly(2, 2, 3, 12);

        deleteAccount(client);

        // Depois: nada do E15 fica, nem no banco; a auditoria fica até o prazo (ADR-012, item 6).
        export(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(0))
                .andExpect(jsonPath("$.consents.length()").value(0))
                .andExpect(jsonPath("$.consentHistory.length()").value(0))
                .andExpect(jsonPath("$.accessLog.length()").value(1));
        assertThat(rows(client)).containsOnly(0);
        assertThat(accessLogRows(client)).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from deleted_account where client_id = :c")
                        .param("c", client)
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);

        // O outro cliente, com os mesmos profissionais, continua inteiro.
        assertThat(rows(other)).containsExactly(2, 2, 3, 12);
        export(other)
                .andExpect(jsonPath("$.days.length()").value(2))
                .andExpect(jsonPath("$.consents.length()").value(2))
                .andExpect(jsonPath("$.consentHistory.length()").value(3))
                .andExpect(jsonPath("$.accessLog.length()").value(1));
    }
}

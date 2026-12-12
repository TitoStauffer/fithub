package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.health.application.PurgeOldHealthDays;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Sincronização dos totais diários (DEV-0318, ADR-019, itens 3, 4 e 9): gravar, regravar, reenviar sem duplicar, a
 * métrica ausente que fica, as atividades substituídas inteiras, a validação que não grava nada, a linha de outro
 * cliente intacta, a exportação só do próprio cliente, o expurgo de 13 meses e as restrições da V7 por escrita direta.
 * As datas partem do dia de São Paulo do relógio do serviço, nunca de uma data fixa.
 */
class HealthDaySyncApiTest extends ServiceIntegrationTest {

    /** O dia de São Paulo calculado a cada uso, para a suíte que cruza a meia-noite seguir o relógio do serviço. */
    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Sao_Paulo"));
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    PurgeOldHealthDays purgeOldHealthDays;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<uuid>} traz o papel de cliente; {@code pro-<uuid>}, só o de personal. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix =
                    Map.of("conta-", List.of("client"), "pro-", List.of("personal_trainer"));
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

    private ResultActions sync(UUID client, String... days) throws Exception {
        return mvc.perform(put("/me/health/days")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"days\": [" + String.join(", ", days) + "]}"));
    }

    private ResultActions export(UUID client) throws Exception {
        return mvc.perform(get("/me/export").header("Authorization", "Bearer conta-" + client));
    }

    /** O valor guardado de cada métrica do dia, como texto do jsonb. */
    private Map<String, String> stored(UUID client, LocalDate day) {
        return jdbc
                .sql("""
                        select metric, value::text as value from health_day_metric
                         where client_id = :c and day = :d
                        """)
                .param("c", client)
                .param("d", day)
                .query((row, index) -> Map.entry(row.getString("metric"), row.getString("value")))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Linha gravada direto no banco, como a sincronização de outra pessoa deixaria. */
    private void insert(UUID client, LocalDate day, String metric, String value) {
        jdbc.sql("""
                        insert into health_day_metric (client_id, day, metric, value, synced_at)
                        values (:c, :d, :m, cast(:v as jsonb), now())
                        """)
                .param("c", client)
                .param("d", day)
                .param("m", metric)
                .param("v", value)
                .update();
    }

    private static final String FULL_DAY = """
            {"date": "%s", "steps": 8000, "distanceMeters": 6200, "activeCalories": 350,
             "sleep": {"totalMinutes": 420, "lightMinutes": 200, "deepMinutes": 90, "remMinutes": 100, "awakeMinutes": 30},
             "heartRate": {"average": 72, "minimum": 50, "maximum": 160, "resting": 58},
             "activities": [{"type": "running", "minutes": 30, "sessions": 1},
                            {"type": "walking", "minutes": 45, "sessions": 2}]}
            """;

    // --- Gravar, regravar e reenviar ---

    @Test
    void aFullDayIsSavedOneRowPerMetricAndComesBackInTheExport() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today().minusDays(1);

        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());

        assertThat(stored(client, day))
                .containsOnlyKeys("STEPS", "DISTANCE", "ACTIVE_CALORIES", "SLEEP", "HEART_RATE", "ACTIVITIES")
                .containsEntry("STEPS", "8000");
        export(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(1))
                .andExpect(jsonPath("$.days[0].date").value(day.toString()))
                .andExpect(jsonPath("$.days[0].steps").value(8000))
                .andExpect(jsonPath("$.days[0].distanceMeters").value(6200))
                .andExpect(jsonPath("$.days[0].activeCalories").value(350))
                .andExpect(jsonPath("$.days[0].sleep.totalMinutes").value(420))
                .andExpect(jsonPath("$.days[0].sleep.remMinutes").value(100))
                .andExpect(jsonPath("$.days[0].heartRate.minimum").value(50))
                .andExpect(jsonPath("$.days[0].heartRate.resting").value(58))
                .andExpect(jsonPath("$.days[0].activities.length()").value(2))
                .andExpect(jsonPath("$.days[0].activities[1].type").value("walking"))
                .andExpect(jsonPath("$.days[0].activities[1].sessions").value(2));
    }

    @Test
    void resendingTheSameBatchDoesNotDuplicate() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today();

        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());
        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());

        assertThat(stored(client, day)).hasSize(6);
        export(client).andExpect(jsonPath("$.days.length()").value(1));
    }

    // O lote regrava cada métrica presente: a exclusão feita no app de saúde aparece no FitHub.
    @Test
    void aNewBatchRewritesEachMetricThatCameAndReplacesTheActivities() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today().minusDays(2);
        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());

        sync(client, """
                        {"date": "%s", "steps": 5000, "sleep": {"totalMinutes": 380},
                         "activities": [{"type": "cycling", "minutes": 20, "sessions": 1}]}
                        """.formatted(day)).andExpect(status().isNoContent());

        export(client)
                .andExpect(jsonPath("$.days[0].steps").value(5000))
                .andExpect(jsonPath("$.days[0].sleep.totalMinutes").value(380))
                .andExpect(jsonPath("$.days[0].sleep.remMinutes").doesNotExist())
                .andExpect(jsonPath("$.days[0].activities.length()").value(1))
                .andExpect(jsonPath("$.days[0].activities[0].type").value("cycling"));
    }

    // O que não veio não aparece na exportação, nem como nulo: o tipo do api-types declara os campos opcionais e sem
    // null (aprendizado nulo-sobre-ref-no-openapi; Code Review do PR #643).
    @Test
    void theExportLeavesOutTheKeysThatDidNotCome() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today().minusDays(5);
        sync(client, """
                        {"date": "%s", "steps": 1200, "sleep": {"totalMinutes": 400},
                         "heartRate": {"resting": 58}}
                        """.formatted(day)).andExpect(status().isNoContent());

        export(client)
                .andExpect(jsonPath("$.days[0]").value(Matchers.not(Matchers.hasKey("distanceMeters"))))
                .andExpect(jsonPath("$.days[0]").value(Matchers.not(Matchers.hasKey("activeCalories"))))
                .andExpect(jsonPath("$.days[0]").value(Matchers.not(Matchers.hasKey("activities"))))
                .andExpect(jsonPath("$.days[0].sleep").value(Matchers.not(Matchers.hasKey("remMinutes"))))
                .andExpect(jsonPath("$.days[0].heartRate").value(Matchers.not(Matchers.hasKey("average"))))
                .andExpect(jsonPath("$.days[0].heartRate.resting").value(58));
    }

    // Métrica ausente no lote não apaga a que já estava, nem vira nulo.
    @Test
    void anAbsentMetricKeepsTheStoredOne() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today().minusDays(3);
        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());
        Map<String, String> before = stored(client, day);

        sync(client, "{\"date\": \"%s\", \"steps\": 9000}".formatted(day)).andExpect(status().isNoContent());

        Map<String, String> after = stored(client, day);
        assertThat(after).containsEntry("STEPS", "9000").hasSize(6);
        for (String metric : List.of("DISTANCE", "ACTIVE_CALORIES", "SLEEP", "HEART_RATE", "ACTIVITIES")) {
            assertThat(after.get(metric)).as(metric).isEqualTo(before.get(metric));
        }

        // Os passos também ficam quando o lote traz só outra métrica.
        sync(client, "{\"date\": \"%s\", \"distanceMeters\": 7000}".formatted(day))
                .andExpect(status().isNoContent());

        assertThat(stored(client, day)).containsEntry("STEPS", "9000").containsEntry("DISTANCE", "7000");
    }

    // A lista vazia de atividades é o dia sem atividade: substitui a que estava.
    @Test
    void anEmptyActivityListClearsTheDayActivities() throws Exception {
        UUID client = UUID.randomUUID();
        LocalDate day = today().minusDays(4);
        sync(client, FULL_DAY.formatted(day)).andExpect(status().isNoContent());

        sync(client, "{\"date\": \"%s\", \"activities\": []}".formatted(day)).andExpect(status().isNoContent());

        assertThat(stored(client, day)).containsEntry("ACTIVITIES", "[]");
    }

    // --- Outro cliente ---

    @Test
    void theSyncAndTheExportNeverTouchAnotherClientRow() throws Exception {
        UUID client = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        LocalDate day = today().minusDays(1);
        insert(other, day, "STEPS", "1234");
        insert(other, day.minusDays(1), "SLEEP", "{\"totalMinutes\": 300}");

        sync(client, "{\"date\": \"%s\", \"steps\": 4321}".formatted(day)).andExpect(status().isNoContent());

        assertThat(stored(other, day)).containsExactly(Map.entry("STEPS", "1234"));
        assertThat(stored(client, day)).containsExactly(Map.entry("STEPS", "4321"));
        export(client)
                .andExpect(jsonPath("$.days.length()").value(1))
                .andExpect(jsonPath("$.days[0].steps").value(4321));
    }

    // --- Validação ---

    @Test
    void anInvalidDayRefusesTheWholeBatchWithTheFieldAndWithoutTheValue() throws Exception {
        UUID client = UUID.randomUUID();

        sync(client, "{\"date\": \"%s\", \"steps\": 100}".formatted(today()), """
                        {"date": "%s", "steps": 200001}""".formatted(today().minusDays(1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Dados inválidos"))
                .andExpect(jsonPath("$.errors[0].field").value("days[1].steps"))
                .andExpect(jsonPath("$.errors[0].message")
                        .value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("200001"))));
        sync(client, "{\"date\": \"%s\", \"steps\": 100}".formatted(today().plusDays(2)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("days[0].date"));
        sync(client, "{\"date\": \"%s\"}".formatted(today()), "{\"date\": \"%s\"}".formatted(today()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("days[1].date"));
        String[] tooMany = IntStream.range(0, 32)
                .mapToObj(back -> "{\"date\": \"%s\"}".formatted(today().minusDays(back)))
                .toArray(String[]::new);
        sync(client, tooMany)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("days"));
        sync(client).andExpect(status().isBadRequest());

        assertThat(jdbc.sql("select count(*) from health_day_metric where client_id = :c")
                        .param("c", client)
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    @Test
    void onlyAnAuthenticatedClientSyncs() throws Exception {
        UUID professional = UUID.randomUUID();
        String body = "{\"days\": [{\"date\": \"%s\", \"steps\": 10}]}".formatted(today());
        mvc.perform(put("/me/health/days")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());
        mvc.perform(put("/me/health/days")
                        .header("Authorization", "Bearer pro-" + professional)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden());
        assertThat(stored(professional, today())).isEmpty();
    }

    // --- Guarda de 13 meses ---

    @Test
    void thePurgeRemovesOnlyDaysBeforeTheThirteenMonthCutoff() {
        UUID client = UUID.randomUUID();
        LocalDate cutoff = today().minusMonths(13);
        insert(client, cutoff, "STEPS", "1");
        insert(client, cutoff.minusDays(1), "STEPS", "2");
        insert(client, cutoff.minusDays(1), "SLEEP", "{\"totalMinutes\": 60}");

        assertThat(purgeOldHealthDays.purge()).isGreaterThanOrEqualTo(2);

        assertThat(stored(client, cutoff)).containsOnlyKeys("STEPS");
        assertThat(stored(client, cutoff.minusDays(1))).isEmpty();
    }

    // --- Restrições da V7, por escrita direta no banco ---

    @Test
    void theDayTableRejectsADuplicateKeyEmptyColumnsAndAnUnknownMetric() {
        UUID client = UUID.randomUUID();
        String insert = """
                insert into health_day_metric (client_id, day, metric, value, synced_at)
                values (%s, %s, %s, %s, %s)
                """;
        String id = "gen_random_uuid()";
        jdbc.sql(insert.formatted(":c", "current_date", "'STEPS'", "'1'", "now()"))
                .param("c", client)
                .update();
        // A mesma chave para outra pessoa é outra linha: o cliente faz parte da chave.
        jdbc.sql(insert.formatted(id, "current_date", "'STEPS'", "'1'", "now()"))
                .update();
        Map<String, String> rejected = new LinkedHashMap<>();
        rejected.put("pk_health_day_metric", insert.formatted(":c", "current_date", "'STEPS'", "'2'", "now()"));
        rejected.put("\"client_id\"", insert.formatted("null", "current_date", "'STEPS'", "'1'", "now()"));
        rejected.put("\"day\"", insert.formatted(id, "null", "'STEPS'", "'1'", "now()"));
        rejected.put("\"metric\"", insert.formatted(id, "current_date", "null", "'1'", "now()"));
        rejected.put("\"value\"", insert.formatted(id, "current_date", "'STEPS'", "null", "now()"));
        rejected.put("\"synced_at\"", insert.formatted(id, "current_date", "'STEPS'", "'1'", "null"));
        rejected.put("ck_health_day_metric_metric", insert.formatted(id, "current_date", "'WEIGHT'", "'1'", "now()"));

        rejected.forEach((expected, sql) -> assertThatThrownBy(
                        () -> jdbc.sql(sql).param("c", client).update())
                .as(expected)
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining(expected));
    }
}

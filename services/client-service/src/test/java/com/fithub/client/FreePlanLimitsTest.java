package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * Limites do cliente grátis no client-service (DEV-0235, PRD 9.2): a avaliação online registra só o peso, e o que
 * ele já tem continua visível, exportável e excluível (FR-62). As fotos novas estão no {@link PhotoApiTest}.
 */
@Import(ClientApiFakes.class)
class FreePlanLimitsTest extends ServiceIntegrationTest {

    private static final String WEIGHT_ONLY = "{\"measuredOn\": \"2026-11-20\", \"weightKg\": 72.5}";
    private static final String WITH_CIRCUMFERENCE =
            "{\"measuredOn\": \"2026-11-20\", \"weightKg\": 72.5, \"circumferences\": {\"waist\": 70.5}}";
    private static final String WITH_BIOIMPEDANCE =
            "{\"measuredOn\": \"2026-11-20\", \"weightKg\": 72.5, \"bioimpedanceBodyFatPercent\": 24.8}";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    private String client() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    private ResultActions recordOnline(String client, String body) throws Exception {
        return mvc.perform(post("/clients/me/assessments")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private void expectFreePlanLimit(ResultActions result) throws Exception {
        result.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                .andExpect(jsonPath("$.detail").value(containsString("só o peso")));
    }

    private int assessmentsOf(String client) {
        return jdbc.sql("select count(*) from body_assessment where client_id = :client")
                .param("client", UUID.fromString(client))
                .query(Integer.class)
                .single();
    }

    @Test
    void aFreeClientRecordsTheWeightOnline() throws Exception {
        String client = client();

        recordOnline(client, WEIGHT_ONLY)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.weightKg").value(72.5));
        // Corpo com o objeto das circunferências vazio também é só o peso.
        recordOnline(client, WEIGHT_ONLY.replace("72.5}", "72.5, \"circumferences\": {}}"))
                .andExpect(status().isCreated());
    }

    @Test
    void aFreeClientDoesNotRecordCircumferencesOnline() throws Exception {
        String client = client();

        expectFreePlanLimit(recordOnline(client, WITH_CIRCUMFERENCE));

        assertThat(assessmentsOf(client)).isZero();
    }

    @Test
    void aFreeClientDoesNotRecordTheBioimpedanceBodyFatOnline() throws Exception {
        String client = client();

        expectFreePlanLimit(recordOnline(client, WITH_BIOIMPEDANCE));

        assertThat(assessmentsOf(client)).isZero();
    }

    @Test
    void aLinkedClientIsPlusAndRecordsMeasuresOnline() throws Exception {
        String client = client();
        PlusClients.link(mvc, jdbc, json, recordProfessional, client);

        recordOnline(client, WITH_CIRCUMFERENCE)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.circumferences.waist").value(70.5));
        recordOnline(client, WITH_BIOIMPEDANCE)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.bodyFat[?(@.origin == 'BIOIMPEDANCE')].percent")
                        .value(24.8));
    }

    @Test
    void afterFallingToFreeTheClientKeepsSeeingExportingAndDeletingWhatHeAlreadyHas() throws Exception {
        String client = client();
        String link = PlusClients.link(mvc, jdbc, json, recordProfessional, client);
        String assessment = json.readTree(recordOnline(client, WITH_CIRCUMFERENCE)
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
        PlusClients.end(mvc, jdbc, client, link);

        expectFreePlanLimit(recordOnline(client, WITH_CIRCUMFERENCE));
        mvc.perform(get("/clients/me/assessments").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(assessment))
                .andExpect(jsonPath("$[0].circumferences.waist").value(70.5));
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assessments[0].assessment.circumferences.waist")
                        .value(70.5));
        mvc.perform(delete("/clients/me/assessments/" + assessment).header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isNoContent());
    }

    @Autowired
    Clock clock;

    /** Hoje no calendário de São Paulo, pelo relógio do serviço (fixo nos testes). */
    private LocalDate today() {
        return LocalDate.now(clock.withZone(ZoneId.of("America/Sao_Paulo")));
    }

    /** Pesos a 100, 90, 89 e 10 dias de hoje: o limite do grátis (90 dias contando hoje) começa a 89 dias. */
    private void weightsAroundTheFreeWindow(String client) throws Exception {
        for (int daysAgo : new int[] {100, 90, 89, 10}) {
            recordOnline(
                            client,
                            WEIGHT_ONLY.replace(
                                    "2026-11-20", today().minusDays(daysAgo).toString()))
                    .andExpect(status().isCreated());
        }
    }

    private ResultActions series(String client, String query) throws Exception {
        return mvc.perform(
                get("/clients/me/assessments/series" + query).header("Authorization", "Bearer conta-" + client));
    }

    private void expectSeriesLimit(ResultActions result) throws Exception {
        result.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                .andExpect(jsonPath("$.detail").value(containsString("últimos 90 dias")));
    }

    @Test
    void theFreeSeriesWithoutDatesStartsNinetyDaysAgoCountingToday() throws Exception {
        String client = client();
        weightsAroundTheFreeWindow(client);

        // O app pede a série sem datas: no grátis, ela começa no limite, e não é recusada.
        series(client, "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(2))
                .andExpect(jsonPath("$.weightKg[0].date")
                        .value(today().minusDays(89).toString()));
        // Só o fim, dentro do limite: começa no limite.
        series(client, "?to=" + today().minusDays(89))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(1));
        // A lista das avaliações continua completa (FR-62).
        mvc.perform(get("/clients/me/assessments").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.length()").value(4));
    }

    @Test
    void theFreeSeriesRefusesAPeriodThatStartsBeforeTheLimit() throws Exception {
        String client = client();
        weightsAroundTheFreeWindow(client);

        series(client, "?from=" + today().minusDays(89))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(2));
        expectSeriesLimit(series(client, "?from=" + today().minusDays(90)));
        expectSeriesLimit(series(client, "?to=" + today().minusDays(90)));
    }

    @Test
    void aLinkedClientIsPlusAndSeesTheWholeSeries() throws Exception {
        String client = client();
        weightsAroundTheFreeWindow(client);
        PlusClients.link(mvc, jdbc, json, recordProfessional, client);

        series(client, "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(4));
        series(client, "?from=" + today().minusDays(100))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(4));
        series(client, "?to=" + today().minusDays(90))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.weightKg.length()").value(2));
    }
}

package com.fithub.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import com.fithub.training.domain.exercise.Attribution;
import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.sql.Date;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
 * Limites do cliente grátis no training (DEV-0234, PRD 9.2): 1 ficha própria, gráficos dos últimos 90 dias e só
 * recordes automáticos. O que ele já tem continua visível, editável ou excluível, e na exportação (FR-62).
 */
class FreePlanLimitsApiTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

    @Autowired
    ExerciseRepository exercises;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    private UUID client;
    private UUID squat;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<sub>} traz só o papel de cliente. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                if (!token.startsWith("conta-")) {
                    throw new BadJwtException("token inválido");
                }
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(token.substring("conta-".length()))
                        .claim("realm_access", Map.of("roles", List.of("client")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }
    }

    @BeforeEach
    void setUp() {
        client = UUID.randomUUID();
        Exercise catalog = new Exercise(
                UUID.randomUUID(),
                Exercise.Kind.CATALOG,
                null,
                "Agachamento livre",
                Set.of(MuscleGroup.QUADRICEPS),
                Equipment.BARBELL,
                null,
                "https://wger.de/media/agachamento.png",
                new Attribution(
                        "wger", UUID.randomUUID().toString(), "CC-BY-SA 4", "wger.de", "CC-BY-SA 3", "Everkinetic"),
                Instant.now(),
                Instant.now());
        exercises.save(catalog);
        squat = catalog.id();
    }

    private String token() {
        return "Bearer conta-" + client;
    }

    /** O cliente cai para o grátis: o acompanhamento acabou ontem. */
    private void fallToFree() {
        jdbc.sql("update client_entitlement set linked_until = :yesterday where client_id = :client")
                .param("yesterday", Date.valueOf(TODAY.minusDays(1)))
                .param("client", client)
                .update();
    }

    private void expectFreePlanLimit(ResultActions result, String detail) throws Exception {
        result.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                .andExpect(jsonPath("$.detail").value(containsString(detail)));
    }

    private String ownPlanBody(Integer baseVersion, String name) {
        return "{\"baseVersion\": " + baseVersion + ", \"name\": \"" + name + "\", \"startsOn\": \"" + TODAY
                + "\", \"validityWeeks\": 4, \"divisions\": [{\"items\": [{\"exerciseId\": \"" + squat
                + "\", \"sets\": 3, \"repsMin\": 10}]}]}";
    }

    private ResultActions createOwnPlan(String name) throws Exception {
        return mvc.perform(post("/me/own-plans")
                .header("Authorization", token())
                .contentType(MediaType.APPLICATION_JSON)
                .content(ownPlanBody(null, name)));
    }

    private String ownPlan(String name) throws Exception {
        return createOwnPlan(name)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location")
                .substring("/me/own-plans/".length());
    }

    private ResultActions progressFrom(LocalDate from) throws Exception {
        return mvc.perform(
                get("/me/progress/training").param("from", from.toString()).header("Authorization", token()));
    }

    private ResultActions manualRecord() throws Exception {
        return mvc.perform(post("/me/records")
                .header("Authorization", token())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"exerciseId\": \"%s\", \"loadKg\": 100, \"reps\": 1, \"performedOn\": \"%s\"}"
                        .formatted(squat, TODAY)));
    }

    private int ownPlans() {
        return jdbc.sql("select count(*) from workout_plan where client_id = :client and author = 'CLIENT'")
                .param("client", client)
                .query(Integer.class)
                .single();
    }

    // --- Ficha própria ---

    @Test
    void aFreeClientCreatesOneOwnPlanAndNotASecond() throws Exception {
        ownPlan("Minha ficha");

        expectFreePlanLimit(createOwnPlan("Outra"), "1 ficha própria");

        assertThat(ownPlans()).isEqualTo(1);
    }

    @Test
    void aPlusClientCreatesAsManyOwnPlansAsHeWants() throws Exception {
        PlusClients.plus(jdbc, client);

        ownPlan("Primeira");
        ownPlan("Segunda");
        ownPlan("Terceira");

        assertThat(ownPlans()).isEqualTo(3);
    }

    @Test
    void afterFallingToFreeTheClientKeepsEditingAndPublishingHisOwnPlans() throws Exception {
        PlusClients.plus(jdbc, client);
        String first = ownPlan("Primeira");
        String second = ownPlan("Segunda");
        fallToFree();

        expectFreePlanLimit(createOwnPlan("Terceira"), "1 ficha própria");
        mvc.perform(get("/me/own-plans").header("Authorization", token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));
        mvc.perform(put("/me/own-plans/" + first)
                        .header("Authorization", token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(null, "Primeira editada")))
                .andExpect(status().isOk());
        mvc.perform(post("/me/own-plans/" + second + "/publish").header("Authorization", token()))
                .andExpect(status().isOk());
    }

    // --- Gráficos de 90 dias ---

    @Test
    void aFreeClientSeesTheProgressOfTheLast90Days() throws Exception {
        progressFrom(TODAY.minusDays(89))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value(TODAY.minusDays(89).toString()));
        mvc.perform(get("/me/progress/training").header("Authorization", token()))
                .andExpect(status().isOk());
    }

    @Test
    void aFreeClientDoesNotSeeTheProgressBeforeTheLast90Days() throws Exception {
        expectFreePlanLimit(progressFrom(TODAY.minusDays(90)), "últimos 90 dias");
    }

    @Test
    void aPlusClientSeesTheProgressOfTheWholePeriod() throws Exception {
        PlusClients.plus(jdbc, client);

        progressFrom(TODAY.minusDays(150)).andExpect(status().isOk());
    }

    // --- Recordes manuais ---

    @Test
    void aFreeClientDoesNotAddAManualRecord() throws Exception {
        expectFreePlanLimit(manualRecord(), "recordes vêm dos treinos registrados");

        assertThat(jdbc.sql("select count(*) from manual_record where client_id = :client")
                        .param("client", client)
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    @Test
    void afterFallingToFreeTheClientKeepsSeeingAndDeletingHisManualRecords() throws Exception {
        PlusClients.plus(jdbc, client);
        String location = manualRecord()
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location");
        fallToFree();

        expectFreePlanLimit(manualRecord(), "recordes vêm dos treinos registrados");
        mvc.perform(get("/me/records").header("Authorization", token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].maxLoad.source").value("MANUAL"))
                .andExpect(jsonPath("$[0].maxLoad.valueKg").value(100.0));
        mvc.perform(get("/me/export").header("Authorization", token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.records[0].maxLoad.source").value("MANUAL"));
        mvc.perform(delete(location).header("Authorization", token())).andExpect(status().isNoContent());
    }
}

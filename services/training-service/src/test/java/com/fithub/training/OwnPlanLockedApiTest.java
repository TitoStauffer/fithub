package com.fithub.training;

import static org.hamcrest.Matchers.containsString;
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
import java.sql.Timestamp;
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
 * Ficha própria só para consulta com personal ativo (DEV-0256, decisão do Tito em 01/12/2026): criar, editar e
 * publicar respondem 403, e a leitura continua. Encerrado ou vencido o vínculo, a edição volta.
 */
class OwnPlanLockedApiTest extends ServiceIntegrationTest {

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
        // No Plus, para o limite de 1 ficha própria do grátis (DEV-0234) não se misturar com esta regra.
        PlusClients.plus(jdbc, client);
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

    /** Vínculo do cliente com um personal novo; a data do acompanhamento é nula ou {@code followUpUntil}. */
    private void personal(String status, LocalDate followUpUntil) {
        personal(client, status, followUpUntil);
    }

    private void personal(UUID client, String status, LocalDate followUpUntil) {
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at,
                                                 ended_at, follow_up_until, follow_up_at)
                        values (:id, :client, :personal, :status, now(), :endedAt, :until, :followUpAt)
                        """)
                .param("id", UUID.randomUUID())
                .param("client", client)
                .param("personal", UUID.randomUUID())
                .param("status", status)
                .param("endedAt", "ENDED".equals(status) ? Timestamp.from(Instant.now()) : null)
                .param("until", followUpUntil == null ? null : Date.valueOf(followUpUntil))
                .param("followUpAt", followUpUntil == null ? null : Timestamp.from(Instant.now()))
                .update();
    }

    private String body(String name) {
        return "{\"name\": \"" + name + "\", \"startsOn\": \"" + TODAY
                + "\", \"validityWeeks\": 4, \"divisions\": [{\"items\": [{\"exerciseId\": \"" + squat
                + "\", \"sets\": 3, \"repsMin\": 10}]}]}";
    }

    private ResultActions create(String name) throws Exception {
        return mvc.perform(post("/me/own-plans")
                .header("Authorization", token())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(name)));
    }

    private String ownPlan(String name) throws Exception {
        return create(name)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location")
                .substring("/me/own-plans/".length());
    }

    private ResultActions update(String planId, String name) throws Exception {
        return mvc.perform(put("/me/own-plans/" + planId)
                .header("Authorization", token())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body(name)));
    }

    private ResultActions publish(String planId) throws Exception {
        return mvc.perform(post("/me/own-plans/" + planId + "/publish").header("Authorization", token()));
    }

    private static void expectLocked(ResultActions result) throws Exception {
        result.andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Ficha própria só para consulta"))
                .andExpect(jsonPath("$.reason").value("OWN_PLAN_LOCKED"))
                .andExpect(jsonPath("$.detail").value(containsString("a ficha que vale é a dele")));
    }

    @Test
    void withAnActivePersonalTheOwnPlanIsOnlyForReading() throws Exception {
        String planId = ownPlan("Minha ficha");
        personal("ACTIVE", TODAY.plusDays(30));

        expectLocked(create("Outra"));
        expectLocked(update(planId, "Editada"));
        expectLocked(publish(planId));
        mvc.perform(get("/me/own-plans").header("Authorization", token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].name").value("Minha ficha"));
        mvc.perform(get("/me/own-plans/" + planId).header("Authorization", token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"));
    }

    @Test
    void theLastDayOfTheFollowUpStillLocksTheOwnPlan() throws Exception {
        personal("ACTIVE", TODAY);

        expectLocked(create("Minha ficha"));
    }

    @Test
    void anExpiredFollowUpGivesTheEditingBack() throws Exception {
        String planId = ownPlan("Minha ficha");
        personal("ACTIVE", TODAY.minusDays(1));

        update(planId, "Editada").andExpect(status().isOk());
        publish(planId).andExpect(status().isOk());
        create("Outra").andExpect(status().isCreated());
    }

    /**
     * O personal ativo de outro aluno não trava a ficha deste (Code Review do PR #495): o vínculo do outro é gravado
     * dentro do próprio teste, sem depender da ordem dos testes no banco compartilhado.
     */
    @Test
    void anotherClientsPersonalDoesNotLockTheOwnPlan() throws Exception {
        personal(UUID.randomUUID(), "ACTIVE", TODAY.plusDays(30));

        String planId = ownPlan("Minha ficha");
        update(planId, "Editada").andExpect(status().isOk());
        publish(planId).andExpect(status().isOk());
    }

    @Test
    void anEndedLinkGivesTheEditingBack() throws Exception {
        String planId = ownPlan("Minha ficha");
        personal("ENDED", TODAY.plusDays(30));

        update(planId, "Editada").andExpect(status().isOk());
        publish(planId).andExpect(status().isOk());
    }
}

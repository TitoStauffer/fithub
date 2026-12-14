package com.fithub.training;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.fithub.training.domain.exercise.Attribution;
import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.nio.charset.StandardCharsets;
import java.sql.Types;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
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

/**
 * O treino do aluno (DEV-0065) com Postgres real: fichas ativas com o próximo treino e os exercícios embutidos, a
 * sessão idempotente, uma aberta por ficha, e a sequência A→B→C→A.
 */
class ClientWorkoutApiTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

    @Autowired
    ExerciseRepository exercises;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    RabbitTemplate rabbit;

    private UUID personal;
    private UUID client;
    private UUID squat;
    private UUID mine;

    @TestConfiguration
    static class Tokens {

        /** {@code personal-<sub>} traz o papel de personal; {@code conta-<sub>}, só o de cliente. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix =
                    Map.of("conta-", List.of("client"), "personal-", List.of("client", "personal"));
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

    @BeforeEach
    void setUp() {
        personal = UUID.randomUUID();
        client = UUID.randomUUID();
        // No Plus: no grátis, 1 ficha própria e só recordes automáticos (DEV-0234).
        PlusClients.plus(jdbc, client);
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at)
                        values (:id, :client, :personal, 'ACTIVE', now())
                        """)
                .param("id", UUID.randomUUID())
                .param("client", client)
                .param("personal", personal)
                .update();
        Exercise catalog = new Exercise(
                UUID.randomUUID(),
                Exercise.Kind.CATALOG,
                null,
                "Agachamento livre",
                Set.of(MuscleGroup.QUADRICEPS, MuscleGroup.ADDUCTORS),
                Equipment.BARBELL,
                null,
                "https://wger.de/media/agachamento.png",
                new Attribution(
                        "wger", UUID.randomUUID().toString(), "CC-BY-SA 4", "wger.de", "CC-BY-SA 3", "Everkinetic"),
                Instant.now(),
                Instant.now());
        exercises.save(catalog);
        squat = catalog.id();
        Exercise own = Exercise.newOwn(
                personal,
                "Agachamento no banco",
                Set.of(MuscleGroup.QUADRICEPS),
                Equipment.BODYWEIGHT,
                null,
                "https://videos.example/banco",
                Instant.now());
        exercises.save(own);
        mine = own.id();
    }

    private String personalToken() {
        return "Bearer personal-" + personal;
    }

    private String clientToken() {
        return "Bearer conta-" + client;
    }

    private String item(UUID exercise, String extra) {
        return "{\"exerciseId\": \"" + exercise + "\", \"sets\": 3, \"repsMin\": 10" + extra + "}";
    }

    /** Ficha ABC do personal, publicada, começando em {@code startsOn} com validade de {@code weeks} semanas. */
    private String publishedPlan(LocalDate startsOn, int weeks) throws Exception {
        String divisions =
                "[{\"name\": \"Pernas\", \"items\": [" + item(squat, ", \"alternatives\": [\"" + mine + "\"]")
                        + "]}, {\"items\": [" + item(mine, "") + "]}, {\"items\": [" + item(squat, "") + "]}]";
        String location = mvc.perform(post("/clients/" + client + "/plans")
                        .header("Authorization", personalToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"ABC\", \"startsOn\": \"" + startsOn + "\", \"validityWeeks\": " + weeks
                                + ", \"divisions\": " + divisions + "}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location");
        String planId = location.substring("/plans/".length());
        mvc.perform(post("/plans/" + planId + "/publish").header("Authorization", personalToken()))
                .andExpect(status().isOk());
        return planId;
    }

    private void start(UUID sessionId, String planId) throws Exception {
        mvc.perform(put("/me/sessions/" + sessionId)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\": \"" + planId + "\"}"))
                .andExpect(status().isOk());
    }

    private void finish(UUID sessionId) throws Exception {
        mvc.perform(post("/me/sessions/" + sessionId + "/finish").header("Authorization", clientToken()))
                .andExpect(status().isOk());
    }

    @Test
    void theAbcSequenceAdvancesOnFinishAndWrapsAround() throws Exception {
        String planId = publishedPlan(TODAY, 8);

        for (String expected : List.of("A", "B", "C")) {
            mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].planId").value(planId))
                    .andExpect(jsonPath("$[0].nextDivisionLetter").value(expected))
                    .andExpect(jsonPath("$[0].openSessionId").doesNotExist());
            UUID session = UUID.randomUUID();
            start(session, planId);
            mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                    .andExpect(jsonPath("$[0].openSessionId").value(session.toString()));
            finish(session);
        }
        // Depois de C, volta para A.
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$[0].nextDivisionLetter").value("A"))
                .andExpect(jsonPath("$[0].nextDivision").value(0));
    }

    @Test
    void startingWithTheSameIdDoesNotDuplicateAndAnotherOpenOneGivesConflict() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID session = UUID.randomUUID();

        mvc.perform(put("/me/sessions/" + session)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\": \"" + planId + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.divisionPosition").value(0))
                .andExpect(jsonPath("$.finishedAt").doesNotExist());
        start(session, planId);
        mvc.perform(put("/me/sessions/" + UUID.randomUUID())
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\": \"" + planId + "\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Treino em andamento"))
                .andExpect(jsonPath("$.reason").value("SESSION_CONFLICT"));

        finish(session);
        finish(session);
        Integer count = jdbc.sql("select count(*) from workout_session where plan_id = :plan")
                .param("plan", UUID.fromString(planId))
                .query(Integer.class)
                .single();
        assertThat(count).isEqualTo(1);
    }

    @Test
    void aSessionAndPlanOfAnotherClientRespondAsNonexistent() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID session = UUID.randomUUID();
        start(session, planId);
        String stranger = "Bearer conta-" + UUID.randomUUID();

        mvc.perform(post("/me/sessions/" + session + "/finish").header("Authorization", stranger))
                .andExpect(status().isNotFound());
        mvc.perform(put("/me/sessions/" + UUID.randomUUID())
                        .header("Authorization", stranger)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\": \"" + planId + "\"}"))
                .andExpect(status().isNotFound());
        mvc.perform(get("/me/plans/active").header("Authorization", stranger))
                .andExpect(jsonPath("$").isEmpty());
        mvc.perform(put("/me/sessions/" + UUID.randomUUID())
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("planId"));
    }

    @Test
    void aDraftNeitherAppearsNorAcceptsASession() throws Exception {
        String location = mvc.perform(post("/clients/" + client + "/plans")
                        .header("Authorization", personalToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Rascunho\", \"startsOn\": \"" + TODAY + "\", \"validityWeeks\": 4,"
                                + " \"divisions\": [{\"items\": [" + item(squat, "") + "]}]}"))
                .andReturn()
                .getResponse()
                .getHeader("Location");
        String draft = location.substring("/plans/".length());

        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$").isEmpty());
        mvc.perform(put("/me/sessions/" + UUID.randomUUID())
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planId\": \"" + draft + "\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void itemsBringNameMediaAndAttributionIncludingTheProfessionalOwnExercise() throws Exception {
        publishedPlan(TODAY, 8);

        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$[0].divisions.length()").value(3))
                .andExpect(jsonPath("$[0].divisions[0].letter").value("A"))
                .andExpect(jsonPath("$[0].divisions[0].name").value("Pernas"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.id").value(squat.toString()))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.name").value("Agachamento livre"))
                // O app mostra o ícone do primeiro grupo quando o exercício não tem mídia (DEV-0208): a ordem é a
                // alfabética do nome, não a da declaração do enum (QUADRICEPS vem antes de ADDUCTORS no enum).
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.muscleGroups.length()")
                        .value(2))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.muscleGroups[0]")
                        .value("ADDUCTORS"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.muscleGroups[1]")
                        .value("QUADRICEPS"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.mediaUrl")
                        .value("https://wger.de/media/agachamento.png"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.attribution.author")
                        .value("wger.de"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].exercise.attribution.mediaAuthor")
                        .value("Everkinetic"))
                .andExpect(jsonPath("$[0].divisions[0].items[0].sets").value(3))
                .andExpect(jsonPath("$[0].divisions[0].items[0].alternatives[0].name")
                        .value("Agachamento no banco"))
                .andExpect(jsonPath("$[0].divisions[1].items[0].exercise.name").value("Agachamento no banco"))
                .andExpect(
                        jsonPath("$[0].divisions[1].items[0].exercise.mediaUrl").value("https://videos.example/banco"))
                .andExpect(jsonPath("$[0].divisions[1].items[0].exercise.attribution")
                        .doesNotExist());
    }

    @Test
    void anExpiredPlanShowsMarkedAndAcceptsSessions() throws Exception {
        String planId = publishedPlan(TODAY.minusWeeks(3), 1);

        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$[0].expired").value(true))
                .andExpect(jsonPath("$[0].expiresOn").value(TODAY.minusWeeks(2).toString()));
        start(UUID.randomUUID(), planId);
    }

    /** As CHECKs e o índice da V10 recusam sem passar pelo domínio. */
    @Test
    void theDatabaseRejectsASplitEndingBeforeStartAndTwoOpenOnes() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID version = jdbc.sql("select id from workout_plan_version where plan_id = :plan")
                .param("plan", UUID.fromString(planId))
                .query(UUID.class)
                .single();
        String insert = """
                insert into workout_session (id, client_id, plan_id, version_id, division_position, started_at,
                    finished_at)
                values (:id, :client, :plan, :version, :division, now(), :finished)
                """;
        record Row(int division, java.sql.Timestamp finished, String constraint) {}
        for (Row row : new Row[] {
            new Row(7, null, "ck_workout_session_division"),
            new Row(0, java.sql.Timestamp.from(Instant.now().minusSeconds(3600)), "ck_workout_session_finished")
        }) {
            assertThatThrownBy(() -> jdbc.sql(insert)
                            .param("id", UUID.randomUUID())
                            .param("client", client)
                            .param("plan", UUID.fromString(planId))
                            .param("version", version)
                            .param("division", row.division())
                            .param("finished", row.finished())
                            .update())
                    .as(row.constraint())
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining(row.constraint());
        }
        start(UUID.randomUUID(), planId);
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("client", client)
                        .param("plan", UUID.fromString(planId))
                        .param("version", version)
                        .param("division", 1)
                        .param("finished", null)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ux_workout_session_open");
    }

    private String ownPlanBody(Integer baseVersion, String name, UUID exercise) {
        return "{\"baseVersion\": " + baseVersion + ", \"name\": \"" + name + "\", \"startsOn\": \"" + TODAY
                + "\", \"validityWeeks\": 4, \"divisions\": [{\"items\": [" + item(exercise, "") + "]}]}";
    }

    /**
     * Ficha própria do aluno com o agachamento do catálogo; publicada se {@code publish}. É montada antes do vínculo com o
     * personal: com personal ativo, ela fica só para consulta (DEV-0256).
     */
    private String ownPlan(String token, String name, boolean publish) throws Exception {
        UUID owner = UUID.fromString(token.substring("Bearer conta-".length()));
        return BeforeThePersonal.run(jdbc, owner, () -> ownPlanNow(token, name, publish));
    }

    private String ownPlanNow(String token, String name, boolean publish) throws Exception {
        String location = mvc.perform(post("/me/own-plans")
                        .header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(null, name, squat)))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location");
        String planId = location.substring("/me/own-plans/".length());
        if (publish) {
            mvc.perform(post("/me/own-plans/" + planId + "/publish").header("Authorization", token))
                    .andExpect(status().isOk());
        }
        return planId;
    }

    @Test
    void theClientCreatesEditsAndPublishesAnOwnPlanOnlyWithCatalogExercises() throws Exception {
        // Sem personal ativo: com ele, a ficha própria fica só para consulta (DEV-0256).
        jdbc.sql("update client_link set status = 'ENDED', ended_at = now() where client_id = :client")
                .param("client", client)
                .update();
        // Exercício próprio do personal não entra na ficha do aluno.
        mvc.perform(post("/me/own-plans")
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(null, "Minha", mine)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("divisions[0].items[0].exerciseId"));

        String planId = ownPlan(clientToken(), "Minha", false);
        mvc.perform(get("/me/own-plans/" + planId).header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.clientId").value(client.toString()))
                .andExpect(jsonPath("$.alerts").isEmpty());
        mvc.perform(put("/me/own-plans/" + planId)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(null, "Minha ficha", squat)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Minha ficha"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(post("/me/own-plans/" + planId + "/publish").header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PUBLISHED"));
        // Editar a publicada gera a versão seguinte, também só com o catálogo.
        mvc.perform(put("/me/own-plans/" + planId)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(1, "Minha ficha", mine)))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/me/own-plans/" + planId)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(1, "Minha ficha 2", squat)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2));
        // A versão 1 já não é a atual: outra edição chegou antes (DEV-0345).
        mvc.perform(put("/me/own-plans/" + planId)
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ownPlanBody(1, "Minha ficha atrasada", squat)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Edição concorrente"))
                .andExpect(jsonPath("$.reason").value("PLAN_EDIT_CONFLICT"));
        // Publicar de novo não cabe no estado da ficha.
        mvc.perform(post("/me/own-plans/" + planId + "/publish").header("Authorization", clientToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Operação fora do estado da ficha"))
                .andExpect(jsonPath("$.reason").value("PLAN_STATE_CONFLICT"));
        mvc.perform(get("/me/own-plans").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(planId));
    }

    @Test
    void anOwnPlanCoexistsWithTheProfessionalPlanAndAcceptsSessionAndSets() throws Exception {
        String personalPlan = publishedPlan(TODAY, 8);
        String first = ownPlan(clientToken(), "Minha", true);

        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[*].planId").value(Matchers.containsInAnyOrder(personalPlan, first)));
        // A lista das próprias não traz a do personal.
        mvc.perform(get("/me/own-plans").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(first));

        UUID session = UUID.randomUUID();
        start(session, first);
        mvc.perform(put("/me/sessions/" + session + "/sets/" + UUID.randomUUID())
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemPosition\": 0, \"setNumber\": 1, \"loadKg\": 40, \"reps\": 10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exerciseId").value(squat.toString()));
        finish(session);

        // Outra própria publicada substitui a primeira; a do personal continua ativa.
        String second = ownPlan(clientToken(), "Outra", true);
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[*].planId").value(Matchers.containsInAnyOrder(personalPlan, second)));
        mvc.perform(get("/me/own-plans/" + first).header("Authorization", clientToken()))
                .andExpect(jsonPath("$.status").value("REPLACED"));
    }

    @Test
    void anOwnPlanBelongsOnlyToTheClient() throws Exception {
        String personalPlan = publishedPlan(TODAY, 8);
        String own = ownPlan(clientToken(), "Minha", true);

        // O personal não vê nem altera a ficha própria, nem a encontra na lista do aluno.
        mvc.perform(get("/plans/" + own).header("Authorization", personalToken()))
                .andExpect(status().isNotFound());
        mvc.perform(post("/plans/" + own + "/publish").header("Authorization", personalToken()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/clients/" + client + "/plans").header("Authorization", personalToken()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(personalPlan));
        mvc.perform(get("/me/own-plans/" + own).header("Authorization", personalToken()))
                .andExpect(status().isNotFound());
        // O aluno não mexe na ficha do personal pelas rotas da própria; outro aluno não vê a dele.
        mvc.perform(get("/me/own-plans/" + personalPlan).header("Authorization", clientToken()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/me/own-plans/" + own).header("Authorization", "Bearer conta-" + UUID.randomUUID()))
                .andExpect(status().isNotFound());
    }

    @Test
    void theDatabaseRejectsAnInconsistentAuthorAndTwoActiveOwnPlans() {
        String insert = """
                insert into workout_plan (id, client_id, personal_id, author, status, created_at, updated_at)
                values (:id, :client, :personal, :author, :status, now(), now())
                """;
        record Row(UUID personal, String author) {}
        for (Row row : new Row[] {new Row(null, "PERSONAL"), new Row(personal, "CLIENT")}) {
            assertThatThrownBy(() -> jdbc.sql(insert)
                            .param("id", UUID.randomUUID())
                            .param("client", client)
                            .param("personal", row.personal(), Types.OTHER)
                            .param("author", row.author())
                            .param("status", "DRAFT")
                            .update())
                    .as(row.author())
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("ck_workout_plan_author");
        }
        jdbc.sql(insert)
                .param("id", UUID.randomUUID())
                .param("client", client)
                .param("personal", null, Types.OTHER)
                .param("author", "CLIENT")
                .param("status", "PUBLISHED")
                .update();
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("client", client)
                        .param("personal", null, Types.OTHER)
                        .param("author", "CLIENT")
                        .param("status", "PUBLISHED")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ux_workout_plan_own_published");
    }

    @Test
    void theHistoryListsOnlyTheClientFinishedSessionsInPagesOf20() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID first = UUID.randomUUID();
        start(first, planId);
        mvc.perform(put("/me/sessions/" + first + "/sets/" + UUID.randomUUID())
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemPosition\": 0, \"setNumber\": 1, \"loadKg\": 40, \"reps\": 10}"))
                .andExpect(status().isOk());
        mvc.perform(put("/me/sessions/" + first + "/feedback")
                        .header("Authorization", clientToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"feeling\": 4}"))
                .andExpect(status().isOk());
        finish(first);
        UUID last = first;
        for (int index = 1; index < 21; index++) {
            last = UUID.randomUUID();
            start(last, planId);
            finish(last);
        }
        // A sessão aberta não entra no histórico.
        start(UUID.randomUUID(), planId);

        mvc.perform(get("/me/sessions").header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(21))
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(20))
                .andExpect(jsonPath("$.items.length()").value(20))
                .andExpect(jsonPath("$.items[0].id").value(last.toString()))
                .andExpect(jsonPath("$.items[0].planName").value("ABC"));
        // A mais antiga fica na segunda página, com a ficha, o treino, as séries e a sensação.
        mvc.perform(get("/me/sessions").param("page", "1").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].id").value(first.toString()))
                .andExpect(jsonPath("$.items[0].divisionLetter").value("A"))
                .andExpect(jsonPath("$.items[0].divisionName").value("Pernas"))
                .andExpect(jsonPath("$.items[0].setCount").value(1))
                .andExpect(jsonPath("$.items[0].feeling").value(4))
                .andExpect(jsonPath("$.items[0].finishedAt").exists());
        mvc.perform(get("/me/sessions").header("Authorization", "Bearer conta-" + UUID.randomUUID()))
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(get("/me/sessions").param("page", "-1").header("Authorization", clientToken()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("page"));
    }

    @Test
    void afterTheLinkEndsTheHistoryAndTheReceivedPlanRemain() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID session = UUID.randomUUID();
        start(session, planId);
        finish(session);

        jdbc.sql(
                        "update client_link set status = 'ENDED', ended_at = now() where client_id = :client and professional_id = :personal")
                .param("client", client)
                .param("personal", personal)
                .update();

        mvc.perform(get("/me/sessions").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.items[0].id").value(session.toString()));
        mvc.perform(get("/me/sessions/" + session).header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].exercise.name").value("Agachamento livre"));
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath("$[0].planId").value(planId));
    }

    /** Um treino finalizado da próxima divisão, com uma série no primeiro item quando {@code withSet}. */
    private UUID finishedSession(String planId, boolean withSet) throws Exception {
        UUID session = UUID.randomUUID();
        start(session, planId);
        if (withSet) {
            mvc.perform(put("/me/sessions/" + session + "/sets/" + UUID.randomUUID())
                            .header("Authorization", clientToken())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"itemPosition\": 0, \"setNumber\": 1, \"loadKg\": 40, \"reps\": 10}"))
                    .andExpect(status().isOk());
        }
        finish(session);
        return session;
    }

    // DEV-0282: o histórico filtra pela divisão e por um exercício registrado, e o total acompanha o filtro.
    @Test
    void historyFiltersByDivisionAndByARecordedExercise() throws Exception {
        String planId = publishedPlan(TODAY, 8);
        UUID legs = finishedSession(planId, true); // A: Agachamento livre
        UUID bench = finishedSession(planId, true); // B: Agachamento no banco
        finishedSession(planId, false); // C: sem série

        mvc.perform(get("/me/sessions").param("division", "b").header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(bench.toString()));
        mvc.perform(get("/me/sessions").param("exercise", "AGACHAMENTO").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.items[0].id").value(bench.toString()))
                .andExpect(jsonPath("$.items[1].id").value(legs.toString()));
        mvc.perform(get("/me/sessions").param("exercise", "livré").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].id").value(legs.toString()));
        mvc.perform(get("/me/sessions")
                        .param("division", "A")
                        .param("exercise", "banco")
                        .header("Authorization", clientToken()))
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.items").isEmpty());
        // O texto buscado é literal: % não vira curinga.
        mvc.perform(get("/me/sessions").param("exercise", "%").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/me/sessions").param("exercise", " ").header("Authorization", clientToken()))
                .andExpect(jsonPath("$.total").value(3));
    }

    @Test
    void historyFiltersOutsideTheRulesPointToTheField() throws Exception {
        for (String[] query : new String[][] {{"division", "AB"}, {"division", "1"}, {"exercise", "a".repeat(121)}}) {
            mvc.perform(get("/me/sessions").param(query[0], query[1]).header("Authorization", clientToken()))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errors[0].field").value(query[0]));
        }
        mvc.perform(get("/me/sessions").param("exercise", "a".repeat(120)).header("Authorization", clientToken()))
                .andExpect(status().isOk());
    }

    private void professionalRegistered(String eventId, String name, String occurredAt) {
        String payload = """
                {"professionalId": "%s", "professionalType": "personal_trainer", "name": "%s", "occurredAt": "%s"}
                """.formatted(personal, name, occurredAt);
        assertThat(EventContracts.validate(EventContract.PROFESSIONAL_REGISTERED_V1, payload))
                .isEmpty();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.account",
                "account.professional-registered.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private void awaitProcessed(String eventId) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Integer count = jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(:id as uuid)")
                    .param("id", eventId)
                    .query(Integer.class)
                    .single();
            if (count > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O evento não foi processado.");
    }

    // DEV-0212: as guardas da V24 mesmo por escrita direta. A chave é o alvo do "on conflict" do upsert; sem o not null
    // do occurred_at, a comparação de ordem daria nulo e congelaria o nome (Code Review do PR #563).
    @Test
    void theDatabaseRefusesADuplicateProfessionalAndANullNameOrDateEvenByDirectWrite() {
        String insert = "insert into professional (professional_id, name, occurred_at) values (:id, :name, :at)";
        UUID id = UUID.randomUUID();
        jdbc.sql(insert)
                .param("id", id)
                .param("name", "Paula")
                .param("at", java.sql.Timestamp.from(Instant.now()))
                .update();

        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", id)
                        .param("name", "Outra")
                        .param("at", java.sql.Timestamp.from(Instant.now()))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("professional_pkey");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("name", null, Types.VARCHAR)
                        .param("at", java.sql.Timestamp.from(Instant.now()))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("\"name\"");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("name", "Paula")
                        .param("at", null, Types.TIMESTAMP)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("occurred_at");
    }

    // DEV-0212: o cartão da tela Hoje mostra de quem é a ficha. O nome vem do ProfissionalCadastrado, sem chamada ao
    // account-service; a ficha própria não tem profissional.
    @Test
    void theActivePlanBringsTheNameOfTheProfessionalWhoPublishedItAndTheOwnPlanDoesNot() throws Exception {
        String personalPlan = publishedPlan(TODAY, 8);
        String own = ownPlan(clientToken(), "Minha", true);
        String personalPlanName = "$[?(@.planId == '" + personalPlan + "')].professionalName";
        String ownPlanName = "$[?(@.planId == '" + own + "')].professionalName";

        // Antes do cadastro chegar, a ficha sai sem o nome, e não falha.
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(status().isOk())
                .andExpect(jsonPath(personalPlanName).isEmpty());

        String registered = UUID.randomUUID().toString();
        professionalRegistered(registered, "Paula Personal", "2026-11-20T09:00:00Z");
        awaitProcessed(registered);
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath(personalPlanName).value("Paula Personal"))
                .andExpect(jsonPath(ownPlanName).isEmpty());

        // Um cadastro mais antigo, chegando atrasado, não troca o nome.
        String older = UUID.randomUUID().toString();
        professionalRegistered(older, "Nome Antigo", "2026-11-19T09:00:00Z");
        awaitProcessed(older);
        mvc.perform(get("/me/plans/active").header("Authorization", clientToken()))
                .andExpect(jsonPath(personalPlanName).value("Paula Personal"));
    }
}

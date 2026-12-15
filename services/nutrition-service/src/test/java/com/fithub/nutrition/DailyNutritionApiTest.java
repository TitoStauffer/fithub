package com.fithub.nutrition;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.nutrition.domain.food.Food;
import com.fithub.nutrition.domain.food.FoodRepository;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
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
 * Proteína estimada e adesão por dia (DEV-0325) com Postgres real: a conta pelas refeições marcadas, o vínculo, o
 * personal recusado (BR-03), o limite do grátis (FR-72) e a auditoria da leitura da nutricionista.
 */
class DailyNutritionApiTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    FoodRepository foods;

    private UUID nutritionist;
    private UUID client;
    private Food chicken;
    private Food egg;
    private Food rice;

    @TestConfiguration
    static class Tokens {

        /** {@code nutri-<sub>}: nutricionista; {@code personal-<sub>}: personal; {@code conta-<sub>}: cliente. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix = Map.of(
                    "nutri-",
                    List.of("client", "nutritionist"),
                    "personal-",
                    List.of("client", "personal"),
                    "conta-",
                    List.of("client"));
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

    private void link(UUID patient, UUID professional) {
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at)
                        values (:id, :client, :professional, 'ACTIVE', now())
                        """)
                .param("id", UUID.randomUUID())
                .param("client", patient)
                .param("professional", professional)
                .update();
    }

    /** O direito como o consumidor do {@code DireitoDoClienteAlterado} o grava: acompanhado até daqui a 30 dias. */
    private void plus(UUID patient) {
        jdbc.sql("""
                        insert into client_entitlement (client_id, linked_until, occurred_at)
                        values (:client, :until, :at)
                        """)
                .param("client", patient)
                .param("until", Date.valueOf(TODAY.plusDays(30)))
                .param("at", Timestamp.from(Instant.now()))
                .update();
    }

    /** Um alimento da TACO com a proteína por 100 g informada. */
    private Food food(String name, String protein) {
        Food food = new Food(
                UUID.randomUUID(),
                Food.Kind.TACO,
                null,
                name,
                Food.BaseUnit.G,
                new Food.Nutrients(
                        new BigDecimal("150"),
                        new BigDecimal(protein),
                        new BigDecimal("10"),
                        new BigDecimal("5"),
                        null),
                false,
                new Food.Source("TACO 4ª edição", UUID.randomUUID().toString()),
                Instant.now(),
                Instant.now());
        foods.save(food);
        return food;
    }

    @BeforeEach
    void setUp() {
        nutritionist = UUID.randomUUID();
        client = UUID.randomUUID();
        link(client, nutritionist);
        chicken = food("Frango, peito, grelhado", "30");
        egg = food("Ovo, galinha, cozido", "13");
        rice = food("Arroz, tipo 1, cozido", "2.5");
    }

    /**
     * Plano de 2 refeições do {@code patient}, publicado há {@code daysAgo} dias: o café tem 100 g de frango com 50 g de
     * ovo de alternativa (30 g ou 6,5 g de proteína); o almoço, 200 g de arroz (5 g).
     */
    private UUID publishedPlan(UUID patient, UUID author, int daysAgo) throws Exception {
        return publishedPlan(
                patient,
                author,
                daysAgo,
                "{\"name\": \"Café\", \"items\": [{\"foodId\": \"" + chicken.id()
                        + "\", \"amount\": 100, \"alternatives\": [{\"foodId\": \"" + egg.id()
                        + "\", \"amount\": 50}]}]},"
                        + " {\"name\": \"Almoço\", \"items\": [{\"foodId\": \"" + rice.id() + "\", \"amount\": 200}]}");
    }

    /** O plano com as refeições informadas em JSON, publicado há {@code daysAgo} dias. */
    private UUID publishedPlan(UUID patient, UUID author, int daysAgo, String meals) throws Exception {
        String body = "{\"name\": \"Plano\", \"startsOn\": \"" + TODAY + "\", \"meals\": [" + meals + "]}";
        String location = mvc.perform(post("/clients/" + patient + "/meal-plans")
                        .header("Authorization", "Bearer nutri-" + author)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getHeader("Location");
        UUID planId = UUID.fromString(location.substring(location.lastIndexOf('/') + 1));
        mvc.perform(post("/meal-plans/" + planId + "/publish").header("Authorization", "Bearer nutri-" + author))
                .andExpect(status().isOk());
        jdbc.sql(
                        "update meal_plan_version set published_at = published_at - make_interval(days => :days) where plan_id = :plan")
                .param("days", daysAgo)
                .param("plan", planId)
                .update();
        return planId;
    }

    /** Um registro há {@code daysAgo} dias, com a alternativa usada no primeiro alimento (ou nenhuma). */
    private UUID logged(UUID patient, UUID planId, int daysAgo, int meal, String status, Integer alternative) {
        return logged(patient, planId, daysAgo, meal, status, alternative, null, null);
    }

    /** O registro com a proporção comida e a quantidade comida do primeiro alimento, na parcial (DEV-0255). */
    private UUID logged(
            UUID patient,
            UUID planId,
            int daysAgo,
            int meal,
            String status,
            Integer alternative,
            String eatenFraction,
            String eatenAmount) {
        UUID log = UUID.randomUUID();
        UUID version = jdbc.sql("select id from meal_plan_version where plan_id = :plan order by number desc limit 1")
                .param("plan", planId)
                .query(UUID.class)
                .single();
        jdbc.sql("""
                        insert into meal_log (id, client_id, plan_id, version_id, version_number, meal_position, logged_on,
                            status, eaten_fraction, deviation, created_at, updated_at)
                        values (:id, :client, :plan, :version, 1, :meal, :day, :status, :fraction, :deviation, now(), now())
                        """)
                .param("id", log)
                .param("client", patient)
                .param("plan", planId)
                .param("version", version)
                .param("meal", meal)
                .param("day", TODAY.minusDays(daysAgo))
                .param("status", status)
                .param("fraction", eatenFraction == null ? null : new BigDecimal(eatenFraction))
                // A refeição livre, fora do plano, só aparece como desvio: não tem alimento.
                .param("deviation", "SKIPPED".equals(status) ? "Comi uma pizza fora do plano" : null)
                .update();
        if (alternative != null) {
            jdbc.sql("insert into meal_log_substitution (log_id, item_position, alternative) values (:log, 0, :alt)")
                    .param("log", log)
                    .param("alt", alternative)
                    .update();
        }
        if (eatenAmount != null) {
            jdbc.sql("insert into meal_log_portion (log_id, item_position, amount) values (:log, 0, :amount)")
                    .param("log", log)
                    .param("amount", new BigDecimal(eatenAmount))
                    .update();
        }
        return log;
    }

    private ResultActions mine(UUID patient, String period) throws Exception {
        return mvc.perform(get("/me/progress/nutrition/daily?period=" + period)
                .header("Authorization", "Bearer conta-" + patient));
    }

    private ResultActions ofClient(String token, UUID patient, String period) throws Exception {
        return mvc.perform(get("/clients/" + patient + "/progress/nutrition/daily?period=" + period)
                .header("Authorization", "Bearer " + token));
    }

    private List<String> accessLog(UUID patient) {
        return jdbc.sql("select resource from professional_access_log where client_id = :c")
                .param("c", patient)
                .query(String.class)
                .list();
    }

    @Test
    void proteinAndAdherenceOfEachDayFromTheMarkedMeals() throws Exception {
        UUID plan = publishedPlan(client, nutritionist, 3);
        // Hoje: o café feito com o ovo (6,5 g) e o almoço parcial, meia porção de arroz (2,5 g).
        logged(client, plan, 0, 0, "DONE", 0);
        logged(client, plan, 0, 1, "PARTIAL", null);
        // Ontem: o café feito com o frango (30 g); o almoço não feito, com a refeição livre no desvio.
        logged(client, plan, 1, 0, "DONE", null);
        logged(client, plan, 1, 1, "SKIPPED", null);
        // Há 2 dias, nada marcado. Há 3 dias, o café parcial com 40 g de frango informados (12 g).
        logged(client, plan, 3, 0, "PARTIAL", null, "0.4", "40");

        mine(client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.grouping").value("DAY"))
                .andExpect(jsonPath("$.from").value(TODAY.minusDays(6).toString()))
                .andExpect(jsonPath("$.to").value(TODAY.toString()))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andExpect(jsonPath("$.days[6].from").value(TODAY.toString()))
                .andExpect(jsonPath("$.days[6].to").value(TODAY.toString()))
                .andExpect(jsonPath("$.days[6].proteinG").value(9.0))
                .andExpect(jsonPath("$.days[6].adherence").value(75.0))
                .andExpect(jsonPath("$.days[5].proteinG").value(30.0))
                .andExpect(jsonPath("$.days[5].adherence").value(50.0))
                // Sem marcação: a adesão é zero e a proteína não vem.
                .andExpect(jsonPath("$.days[4]", not(hasKey("proteinG"))))
                .andExpect(jsonPath("$.days[4].adherence").value(0.0))
                .andExpect(jsonPath("$.days[3].proteinG").value(12.0))
                .andExpect(jsonPath("$.days[3].adherence").value(20.0))
                // Antes do plano: sem adesão e sem proteína.
                .andExpect(jsonPath("$.days[2]", not(hasKey("adherence"))))
                .andExpect(jsonPath("$.days[2]", not(hasKey("proteinG"))));
        assertThat(accessLog(client)).isEmpty();
    }

    @Test
    void theLinkedNutritionistReadsOnlyHerPlansAndTheReadIsRecorded() throws Exception {
        UUID first = publishedPlan(client, nutritionist, 10);
        logged(client, first, 2, 0, "DONE", null);
        // Outra nutricionista publica o dela há 1 dia: o primeiro fica substituído.
        UUID other = UUID.randomUUID();
        link(client, other);
        UUID second = publishedPlan(client, other, 1);
        jdbc.sql("update meal_plan set updated_at = now() - interval '1 day' where id = :id")
                .param("id", first)
                .update();
        logged(client, second, 0, 1, "DONE", null);

        ofClient("nutri-" + nutritionist, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[4].proteinG").value(30.0))
                .andExpect(jsonPath("$.days[6]", not(hasKey("proteinG"))))
                .andExpect(jsonPath("$.days[6]", not(hasKey("adherence"))));
        ofClient("nutri-" + other, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[6].proteinG").value(5.0))
                .andExpect(jsonPath("$.days[4]", not(hasKey("proteinG"))));
        // O cliente vê os dois planos.
        mine(client, "week")
                .andExpect(jsonPath("$.days[4].proteinG").value(30.0))
                .andExpect(jsonPath("$.days[6].proteinG").value(5.0));

        assertThat(jdbc.sql("select professional_id from professional_access_log where client_id = :c")
                        .param("c", client)
                        .query(UUID.class)
                        .list())
                .containsExactlyInAnyOrder(nutritionist, other);
        assertThat(accessLog(client)).containsOnly("DAILY_NUTRITION");
    }

    @Test
    void theMealsOfAnotherClientDoNotCount() throws Exception {
        UUID plan = publishedPlan(client, nutritionist, 3);
        logged(client, plan, 0, 1, "DONE", null);
        UUID someoneElse = UUID.randomUUID();
        link(someoneElse, nutritionist);
        UUID otherPlan = publishedPlan(someoneElse, nutritionist, 3);
        logged(someoneElse, otherPlan, 0, 0, "DONE", null);

        ofClient("nutri-" + nutritionist, client, "week")
                .andExpect(jsonPath("$.days[6].proteinG").value(5.0));
        mine(client, "week").andExpect(jsonPath("$.days[6].proteinG").value(5.0));
    }

    @Test
    void withoutALinkTheNutritionistGetsNotFoundAndNothingIsRecorded() throws Exception {
        UUID stranger = UUID.randomUUID();
        UUID plan = publishedPlan(client, nutritionist, 3);
        logged(client, plan, 0, 0, "DONE", null);

        ofClient("nutri-" + stranger, client, "week")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Não encontrado"));
        // Vinculada a um cliente, mas não a outro.
        ofClient("nutri-" + nutritionist, UUID.randomUUID(), "week").andExpect(status().isNotFound());
        assertThat(accessLog(client)).isEmpty();
    }

    @Test
    void onlyTheChosenAlternativeOfTheSwappedItemCounts() throws Exception {
        // Um café com dois alimentos, cada um com duas alternativas: frango 100 g (30 g de proteína), com ovo 50 g (6,5
        // g)
        // ou arroz 100 g (2,5 g); ovo 100 g (13 g), com arroz 200 g (5 g) ou frango 50 g (15 g).
        String meals = "{\"name\": \"Café\", \"items\": ["
                + "{\"foodId\": \"" + chicken.id() + "\", \"amount\": 100, \"alternatives\": ["
                + "{\"foodId\": \"" + egg.id() + "\", \"amount\": 50}, {\"foodId\": \"" + rice.id()
                + "\", \"amount\": 100}]},"
                + " {\"foodId\": \"" + egg.id() + "\", \"amount\": 100, \"alternatives\": ["
                + "{\"foodId\": \"" + rice.id() + "\", \"amount\": 200}, {\"foodId\": \"" + chicken.id()
                + "\", \"amount\": 50}]}]}";
        UUID plan = publishedPlan(client, nutritionist, 3, meals);
        // Hoje, o frango trocado pela segunda alternativa (arroz, 2,5 g); o ovo fica como está (13 g).
        logged(client, plan, 0, 0, "DONE", 1);
        // Ontem, sem troca: valem os dois principais (30 g + 13 g), mesmo com alternativas cadastradas.
        logged(client, plan, 1, 0, "DONE", null);

        mine(client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[6].proteinG").value(15.5))
                .andExpect(jsonPath("$.days[5].proteinG").value(43.0));
    }

    @Test
    void withoutALinkTheMonthOfAFreeClientIsNotFoundBeforeThePlanLimit() throws Exception {
        // O cliente está no grátis: sem vínculo, a resposta não pode contar isso com o 403 do limite.
        UUID stranger = UUID.randomUUID();

        ofClient("nutri-" + stranger, client, "month")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Não encontrado"));
        ofClient("nutri-" + stranger, client, "12w").andExpect(status().isNotFound());
        assertThat(accessLog(client)).isEmpty();
    }

    @Test
    void anAccountWithoutAClientIdGetsAnEmptyMonthInsteadOfThePlanLimit() throws Exception {
        // Sem id de cliente não há plano a consultar nem dado a mostrar: o período vem vazio.
        mvc.perform(get("/me/progress/nutrition/daily?period=month").header("Authorization", "Bearer conta-nao-e-uuid"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(30))
                .andExpect(jsonPath("$.days[29]", not(hasKey("proteinG"))));
    }

    @Test
    void thePersonalTrainerReceivesNothing() throws Exception {
        UUID personal = UUID.randomUUID();
        link(client, personal);
        UUID plan = publishedPlan(client, nutritionist, 3);
        logged(client, plan, 0, 0, "DONE", null);

        ofClient("personal-" + personal, client, "week").andExpect(status().isForbidden());
        assertThat(accessLog(client)).isEmpty();
    }

    @Test
    void anInvalidPeriodIsRejected() throws Exception {
        mine(client, "WEEK")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("period"));
        ofClient("nutri-" + nutritionist, client, "year")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("period"));
        assertThat(accessLog(client)).isEmpty();
    }

    @Test
    void theFreeClientSeesOnlyTheWeek() throws Exception {
        UUID free = UUID.randomUUID();

        mine(free, "week").andExpect(status().isOk());
        mine(free, "month")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"));
        mine(free, "12w")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"));
    }

    @Test
    void aPlusClientSeesTheMonthAndTwelveWeeks() throws Exception {
        plus(client);

        mine(client, "month")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.grouping").value("DAY"))
                .andExpect(jsonPath("$.days.length()").value(30));
        mine(client, "12w")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.grouping").value("WEEK"))
                .andExpect(jsonPath("$.from").value(TODAY.minusDays(83).toString()))
                .andExpect(jsonPath("$.days.length()").value(12))
                .andExpect(jsonPath("$.days[11].from").value(TODAY.minusDays(6).toString()))
                .andExpect(jsonPath("$.days[11].to").value(TODAY.toString()));
    }

    @Test
    void theNutritionistFollowsThePlanOfTheClient() throws Exception {
        // O vínculo chegou, mas o direito ainda não: pela projeção, o cliente está no grátis.
        ofClient("nutri-" + nutritionist, client, "week").andExpect(status().isOk());
        ofClient("nutri-" + nutritionist, client, "month")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                .andExpect(jsonPath("$.detail")
                        .value("O paciente está no plano grátis: a proteína estimada e a adesão à dieta mostram"
                                + " a última semana. O mês e as 12 semanas fazem parte do Plus."));
        assertThat(accessLog(client)).containsExactly("DAILY_NUTRITION");

        plus(client);
        ofClient("nutri-" + nutritionist, client, "12w")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days.length()").value(12));
    }
}

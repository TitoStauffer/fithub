package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.health.application.AccessLogRetention;
import com.fithub.health.application.EraseDeletedClient;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * O resumo de saúde por período (DEV-0319, ADR-019, itens 6 e 8): cada período do próprio cliente, o limite do grátis
 * para o cliente e para o profissional, o vínculo ativo e o aceite exigidos, o corte da nutricionista, o dado de outro
 * cliente fora do resumo, a auditoria gravada só na leitura do profissional (na exportação, depois da exclusão da conta
 * e com o expurgo de 6 meses) e as restrições da V8 por escrita direta. As datas partem do dia de São Paulo do relógio
 * do serviço, nunca de uma data fixa. Os avisos (DEV-0320) são do Plus (DEV-0344): saem para o cliente em qualquer
 * período, para o personal e para a nutricionista, sem o de frequência cardíaca; no grátis, a lista vem vazia nas duas
 * leituras.
 */
class HealthSummaryApiTest extends ServiceIntegrationTest {

    private static final String FREE_PLAN = "Limite do plano grátis";

    /** O dia de São Paulo calculado a cada uso, para a suíte que cruza a meia-noite seguir o relógio do serviço. */
    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("America/Sao_Paulo"));
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EraseDeletedClient eraseDeletedClient;

    @Autowired
    AccessLogRetention accessLogRetention;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<uuid>}: cliente; {@code personal-<uuid>}: personal; {@code nutri-<uuid>}: nutricionista. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix = Map.of(
                    "conta-", List.of("client"),
                    "personal-", List.of("personal"),
                    "nutri-", List.of("nutritionist"));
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

    // --- Dados semeados como as outras partes do serviço os deixam ---

    private void metric(UUID client, LocalDate day, String metric, String value, Instant syncedAt) {
        jdbc.sql("""
                        insert into health_day_metric (client_id, day, metric, value, synced_at)
                        values (:c, :day, :metric, cast(:value as jsonb), :at)
                        """)
                .param("c", client)
                .param("day", day)
                .param("metric", metric)
                .param("value", value)
                .param("at", Timestamp.from(syncedAt))
                .update();
    }

    /** Um dia com todas as métricas, sincronizado no instante dado. */
    private void fullDay(UUID client, LocalDate day, int steps, Instant syncedAt) {
        metric(client, day, "STEPS", String.valueOf(steps), syncedAt);
        metric(client, day, "DISTANCE", "5200", syncedAt);
        metric(client, day, "ACTIVE_CALORIES", "410", syncedAt);
        metric(client, day, "SLEEP", "{\"totalMinutes\": 420, \"deepMinutes\": 90}", syncedAt);
        metric(
                client,
                day,
                "HEART_RATE",
                "{\"average\": 72, \"minimum\": 51, \"maximum\": 160, \"resting\": 58}",
                syncedAt);
        metric(client, day, "ACTIVITIES", "[{\"type\": \"running\", \"minutes\": 35, \"sessions\": 1}]", syncedAt);
    }

    /** Passos, sono total e frequência cardíaca de repouso de um dia, {@code ago} dias antes de hoje. */
    private void alertDay(UUID client, int ago, int steps, int sleepMinutes, int resting, Instant syncedAt) {
        LocalDate day = today().minusDays(ago);
        metric(client, day, "STEPS", String.valueOf(steps), syncedAt);
        metric(client, day, "SLEEP", "{\"totalMinutes\": " + sleepMinutes + "}", syncedAt);
        metric(client, day, "HEART_RATE", "{\"resting\": " + resting + "}", syncedAt);
    }

    /**
     * Uma semana com os quatro avisos (DEV-0320): a base tem os 14 dias mais antigos que a leitura alcança (do 22º ao
     * 35º antes de hoje), o mínimo, com sono de 400 min, 10.000 passos e repouso de 60 bpm; os 7 dias até ontem têm
     * 300 min, 5.000 passos e 70 bpm; e o último envio foi há 4 dias.
     */
    private void weekWithAllAlerts(UUID client) {
        Instant synced = Instant.now().minus(4, ChronoUnit.DAYS);
        for (int ago = 22; ago <= 35; ago++) {
            alertDay(client, ago, 10000, 400, 60, synced);
        }
        for (int ago = 1; ago <= 7; ago++) {
            alertDay(client, ago, 5000, 300, 70, synced);
        }
    }

    /** Os quatro avisos da {@link #weekWithAllAlerts}, com os valores. */
    private static void expectAllFourAlerts(ResultActions result) throws Exception {
        result.andExpect(jsonPath("$.alerts.length()").value(4))
                .andExpect(jsonPath("$.alerts[0].type").value("SLEEP_BELOW_NORMAL"))
                .andExpect(jsonPath("$.alerts[0].current").value(300))
                .andExpect(jsonPath("$.alerts[0].baseline").value(400))
                .andExpect(jsonPath("$.alerts[1].type").value("ACTIVITY_BELOW_NORMAL"))
                .andExpect(jsonPath("$.alerts[1].current").value(5000))
                .andExpect(jsonPath("$.alerts[1].baseline").value(10000))
                .andExpect(jsonPath("$.alerts[2].type").value("RESTING_HEART_RATE_HIGH"))
                .andExpect(jsonPath("$.alerts[2].current").value(70))
                .andExpect(jsonPath("$.alerts[2].baseline").value(60))
                .andExpect(jsonPath("$.alerts[3].type").value("DATA_STALE"))
                // Dados parados não têm valor: as chaves ficam fora, não nulas.
                .andExpect(jsonPath("$.alerts[3]").value(not(hasKey("current"))))
                .andExpect(jsonPath("$.alerts[3]").value(not(hasKey("baseline"))));
    }

    /** Vínculo ativo na projeção, sem data do acompanhamento; devolve o id do vínculo. */
    private UUID link(UUID client, UUID professional, String type) {
        UUID link = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status,
                            activated_at)
                        values (:id, :c, :p, :type, 'ACTIVE', now())
                        """)
                .param("id", link)
                .param("c", client)
                .param("p", professional)
                .param("type", type)
                .update();
        return link;
    }

    /** O aceite dos dados de saúde do vínculo, como o PUT /me/health/consents o grava. */
    private void consent(UUID link, UUID client, UUID professional, boolean granted) {
        jdbc.sql("""
                        insert into health_consent (link_id, client_id, professional_id, granted, terms_version,
                            changed_at)
                        values (:l, :c, :p, :granted, 'v1', now())
                        """)
                .param("l", link)
                .param("c", client)
                .param("p", professional)
                .param("granted", granted)
                .update();
    }

    /** Vínculo ativo com o aceite ligado. */
    private void linkedWithConsent(UUID client, UUID professional, String type) {
        consent(link(client, professional, type), client, professional, true);
    }

    /** O direito do cliente com o Plus valendo até o instante dado. */
    private void plusUntil(UUID client, Instant until) {
        jdbc.sql("insert into client_entitlement (client_id, plus_until, occurred_at) values (:c, :until, now())")
                .param("c", client)
                .param("until", Timestamp.from(until))
                .update();
    }

    /** O direito do cliente com o vínculo ativo até o dia dado, sem o Plus assinado. */
    private void linkedUntil(UUID client, LocalDate until) {
        jdbc.sql("insert into client_entitlement (client_id, linked_until, occurred_at) values (:c, :until, now())")
                .param("c", client)
                .param("until", until)
                .update();
    }

    private ResultActions mine(UUID client, String period) throws Exception {
        return mvc.perform(
                get("/me/health/summary").param("period", period).header("Authorization", "Bearer conta-" + client));
    }

    private ResultActions asProfessional(String token, UUID client, String period) throws Exception {
        return mvc.perform(get("/clients/" + client + "/health/summary")
                .param("period", period)
                .header("Authorization", "Bearer " + token));
    }

    private ResultActions asPersonal(UUID personal, UUID client, String period) throws Exception {
        return asProfessional("personal-" + personal, client, period);
    }

    private ResultActions asNutritionist(UUID nutritionist, UUID client, String period) throws Exception {
        return asProfessional("nutri-" + nutritionist, client, period);
    }

    /** As leituras auditadas do cliente: profissional, recurso e período de cada uma. */
    private List<String> audited(UUID client) {
        return jdbc.sql("""
                        select professional_id || ' ' || resource || ' ' || period from professional_access_log
                         where client_id = :c order by accessed_at, id
                        """).param("c", client).query(String.class).list();
    }

    // --- Cliente ---

    @Test
    void theClientWeekBringsOneTotalPerDayTheAveragesAndTheLastSync() throws Exception {
        UUID client = UUID.randomUUID();
        Instant synced = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        fullDay(client, today(), 8000, synced.minusSeconds(60));
        metric(client, today().minusDays(2), "STEPS", "4001", synced);
        // Fora da semana e de outro cliente (num dia em que este não tem dado, sincronizado depois): nada disso entra.
        metric(client, today().minusDays(7), "STEPS", "90000", synced.minusSeconds(120));
        fullDay(UUID.randomUUID(), today().minusDays(1), 150000, synced.plusSeconds(60));

        mine(client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("week"))
                .andExpect(jsonPath("$.grouping").value("DAY"))
                .andExpect(jsonPath("$.from").value(today().minusDays(6).toString()))
                .andExpect(jsonPath("$.to").value(today().toString()))
                .andExpect(jsonPath("$.lastSyncedAt").value(synced.toString()))
                .andExpect(jsonPath("$.totals.length()").value(7))
                .andExpect(jsonPath("$.totals[6].from").value(today().toString()))
                .andExpect(jsonPath("$.totals[6].steps").value(8000))
                .andExpect(jsonPath("$.totals[6].distanceMeters").value(5200))
                .andExpect(jsonPath("$.totals[6].sleep.totalMinutes").value(420))
                .andExpect(jsonPath("$.totals[6].heartRate.maximum").value(160))
                .andExpect(jsonPath("$.totals[6].activities[0].type").value("running"))
                .andExpect(jsonPath("$.totals[4].steps").value(4001))
                // O dia sem dado traz só as datas: a métrica ausente fica fora, não nula.
                .andExpect(jsonPath("$.totals[5]").value(not(hasKey("steps"))))
                .andExpect(jsonPath("$.totals[5]").value(not(hasKey("sleep"))))
                // Média só dos dias com passos: (8000 + 4001) / 2 = 6000,5.
                .andExpect(jsonPath("$.averages.steps").value(6001))
                .andExpect(jsonPath("$.averages.distanceMeters").value(5200))
                .andExpect(jsonPath("$.averages.heartRate.minimum").value(51))
                .andExpect(jsonPath("$.averages.activities[0].minutes").value(35));
        // A leitura do próprio cliente não entra na auditoria.
        assertThat(audited(client)).isEmpty();
    }

    @Test
    void aClientThatNeverSyncedGetsEmptyTotalsWithoutLastSyncAndWithoutAverages() throws Exception {
        UUID client = UUID.randomUUID();

        mine(client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").value(not(hasKey("lastSyncedAt"))))
                .andExpect(jsonPath("$.totals.length()").value(7))
                .andExpect(jsonPath("$.averages").value(not(hasKey("steps"))))
                .andExpect(jsonPath("$.averages").value(not(hasKey("heartRate"))))
                // Sem aviso, a lista vem vazia, nunca ausente; quem nunca sincronizou não tem dados parados.
                .andExpect(jsonPath("$", hasKey("alerts")))
                .andExpect(jsonPath("$.alerts.length()").value(0));
    }

    @Test
    void thePlusClientWeekBringsTheFourAlertsFromItsOwnData() throws Exception {
        UUID client = UUID.randomUUID();
        plusUntil(client, Instant.now().plus(30, ChronoUnit.DAYS));
        weekWithAllAlerts(client);
        // Outro cliente do Plus, com a semana normal e sincronizado agora, não muda os avisos deste.
        UUID other = UUID.randomUUID();
        plusUntil(other, Instant.now().plus(30, ChronoUnit.DAYS));
        for (int ago = 0; ago <= 35; ago++) {
            alertDay(other, ago, 20000, 600, 40, Instant.now());
        }

        expectAllFourAlerts(mine(client, "week").andExpect(status().isOk()));
        mine(other, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alerts.length()").value(0));
    }

    @Test
    void theFreeClientWeekComesWithoutAlertsAndTheActiveLinkCountsAsPlus() throws Exception {
        // Grátis: sem direito nenhum, com o Plus vencido e com o vínculo que terminou ontem.
        UUID never = UUID.randomUUID();
        UUID expiredPlus = UUID.randomUUID();
        plusUntil(expiredPlus, Instant.now().minusSeconds(60));
        UUID endedLink = UUID.randomUUID();
        linkedUntil(endedLink, today().minusDays(1));
        // Plus pelo vínculo ativo, no último dia dele.
        UUID linked = UUID.randomUUID();
        linkedUntil(linked, today());
        for (UUID client : List.of(never, expiredPlus, endedLink, linked)) {
            weekWithAllAlerts(client);
        }

        for (UUID free : List.of(never, expiredPlus, endedLink)) {
            mine(free, "week")
                    .andExpect(status().isOk())
                    // O resumo da semana continua; só os avisos saem.
                    .andExpect(jsonPath("$.totals.length()").value(7))
                    .andExpect(jsonPath("$.averages.steps").value(5000))
                    .andExpect(jsonPath("$", hasKey("alerts")))
                    .andExpect(jsonPath("$.alerts.length()").value(0));
        }
        expectAllFourAlerts(mine(linked, "week").andExpect(status().isOk()));
    }

    @Test
    void theAlertsAreAboutTheLastWeekInAnyPeriod() throws Exception {
        UUID client = UUID.randomUUID();
        plusUntil(client, Instant.now().plus(30, ChronoUnit.DAYS));
        weekWithAllAlerts(client);

        for (String period : List.of("week", "month", "12w")) {
            expectAllFourAlerts(mine(client, period).andExpect(status().isOk()));
        }
    }

    @Test
    void theFreePlanOpensOnlyTheWeekToTheClient() throws Exception {
        UUID client = UUID.randomUUID();
        UUID expired = UUID.randomUUID();
        plusUntil(expired, Instant.now().minusSeconds(60));

        for (UUID free : List.of(client, expired)) {
            mine(free, "week").andExpect(status().isOk());
            for (String period : List.of("month", "12w")) {
                mine(free, period)
                        .andExpect(status().isForbidden())
                        .andExpect(jsonPath("$.title").value(FREE_PLAN))
                        .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                        .andExpect(jsonPath("$.detail")
                                .value("No plano grátis, o resumo de saúde mostra a última semana. O mês e as 12"
                                        + " semanas fazem parte do Plus."));
            }
        }
    }

    @Test
    void thePlusClientReadsTheMonthDailyAndTwelveWeeksInBlocksOfSevenDays() throws Exception {
        UUID client = UUID.randomUUID();
        plusUntil(client, Instant.now().plus(30, ChronoUnit.DAYS));
        Instant synced = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        metric(client, today().minusDays(29), "STEPS", "1000", synced);
        metric(client, today().minusDays(83), "STEPS", "2000", synced);
        metric(client, today().minusDays(77), "STEPS", "3000", synced);
        metric(client, today().minusDays(84), "STEPS", "50000", synced);

        mine(client, "month")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.grouping").value("DAY"))
                .andExpect(jsonPath("$.from").value(today().minusDays(29).toString()))
                .andExpect(jsonPath("$.totals.length()").value(30))
                .andExpect(jsonPath("$.totals[0].steps").value(1000));
        mine(client, "12w")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.grouping").value("WEEK"))
                .andExpect(jsonPath("$.from").value(today().minusDays(83).toString()))
                .andExpect(jsonPath("$.totals.length()").value(12))
                .andExpect(
                        jsonPath("$.totals[0].from").value(today().minusDays(83).toString()))
                .andExpect(
                        jsonPath("$.totals[0].to").value(today().minusDays(77).toString()))
                .andExpect(jsonPath("$.totals[0].steps").value(5000))
                .andExpect(jsonPath("$.totals[11].to").value(today().toString()))
                // Média por dia com passos, sem o dia antes da janela: (1000 + 2000 + 3000) / 3.
                .andExpect(jsonPath("$.averages.steps").value(2000));
    }

    @Test
    void anUnknownPeriodIsRefusedWithTheField() throws Exception {
        mine(UUID.randomUUID(), "year")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("period"));
        asPersonal(UUID.randomUUID(), UUID.randomUUID(), "WEEK")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("period"));
    }

    @Test
    void eachSummaryIsOnlyForItsRole() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");

        mvc.perform(get("/clients/" + client + "/health/summary")
                        .param("period", "week")
                        .header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isForbidden());
        mvc.perform(get("/me/health/summary")
                        .param("period", "week")
                        .header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isForbidden());
        mvc.perform(get("/me/health/summary").param("period", "week")).andExpect(status().isUnauthorized());
    }

    // --- Profissional ---

    @Test
    void thePersonalWithLinkAndConsentReadsEverythingAndTheReadIsAudited() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");
        fullDay(client, today(), 9000, Instant.now());

        asPersonal(personal, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals[6].steps").value(9000))
                .andExpect(jsonPath("$.totals[6].distanceMeters").value(5200))
                .andExpect(jsonPath("$.totals[6].heartRate.average").value(72))
                .andExpect(jsonPath("$.totals[6].activities[0].sessions").value(1))
                .andExpect(jsonPath("$.averages.heartRate.resting").value(58))
                .andExpect(jsonPath("$.averages.distanceMeters").value(5200))
                .andExpect(jsonPath("$.averages.activities[0].type").value("running"));

        // Quem leu, o quê e o período; nunca o valor lido.
        assertThat(audited(client)).containsExactly(personal + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void theNutritionistReadsOnlyStepsActiveCaloriesAndSleep() throws Exception {
        UUID client = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        linkedWithConsent(client, nutritionist, "NUTRITIONIST");
        fullDay(client, today(), 7000, Instant.now());

        asNutritionist(nutritionist, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals[6].steps").value(7000))
                .andExpect(jsonPath("$.totals[6].activeCalories").value(410))
                .andExpect(jsonPath("$.totals[6].sleep.totalMinutes").value(420))
                .andExpect(jsonPath("$.totals[6]").value(not(hasKey("distanceMeters"))))
                .andExpect(jsonPath("$.totals[6]").value(not(hasKey("heartRate"))))
                .andExpect(jsonPath("$.totals[6]").value(not(hasKey("activities"))))
                .andExpect(jsonPath("$.averages.steps").value(7000))
                .andExpect(jsonPath("$.averages.activeCalories").value(410))
                .andExpect(jsonPath("$.averages.sleep.totalMinutes").value(420))
                .andExpect(jsonPath("$.averages").value(not(hasKey("distanceMeters"))))
                .andExpect(jsonPath("$.averages").value(not(hasKey("heartRate"))))
                .andExpect(jsonPath("$.averages").value(not(hasKey("activities"))));

        assertThat(audited(client)).containsExactly(nutritionist + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void thePersonalReceivesTheFourAlertsInOneAuditedRead() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");
        linkedUntil(client, today());
        weekWithAllAlerts(client);

        expectAllFourAlerts(asPersonal(personal, client, "week").andExpect(status().isOk()));
        // Uma linha só, sem os valores dos avisos.
        assertThat(audited(client)).containsExactly(personal + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void theNutritionistReceivesTheAlertsWithoutTheHeartRateOne() throws Exception {
        UUID client = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        linkedWithConsent(client, nutritionist, "NUTRITIONIST");
        linkedUntil(client, today());
        weekWithAllAlerts(client);

        asNutritionist(nutritionist, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.alerts.length()").value(3))
                .andExpect(jsonPath("$.alerts[*].type").value(not(hasItem("RESTING_HEART_RATE_HIGH"))))
                .andExpect(jsonPath("$.alerts[0].type").value("SLEEP_BELOW_NORMAL"))
                .andExpect(jsonPath("$.alerts[0].current").value(300))
                .andExpect(jsonPath("$.alerts[0].baseline").value(400))
                .andExpect(jsonPath("$.alerts[1].type").value("ACTIVITY_BELOW_NORMAL"))
                .andExpect(jsonPath("$.alerts[1].current").value(5000))
                .andExpect(jsonPath("$.alerts[2].type").value("DATA_STALE"));
        assertThat(audited(client)).containsExactly(nutritionist + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void theProfessionalReadsAFreeClientWithoutAlerts() throws Exception {
        // O vínculo e o aceite na projeção, mas o direito do cliente no grátis (o Plus venceu).
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");
        linkedWithConsent(client, nutritionist, "NUTRITIONIST");
        plusUntil(client, Instant.now().minusSeconds(60));
        weekWithAllAlerts(client);

        asPersonal(personal, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.averages.steps").value(5000))
                .andExpect(jsonPath("$", hasKey("alerts")))
                .andExpect(jsonPath("$.alerts.length()").value(0));
        asNutritionist(nutritionist, client, "week")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.averages.steps").value(5000))
                .andExpect(jsonPath("$.alerts.length()").value(0));
        assertThat(audited(client))
                .containsExactlyInAnyOrder(personal + " HEALTH_SUMMARY WEEK", nutritionist + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void withoutAnActiveLinkTheClientIsNotFoundAndNothingIsAudited() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        fullDay(client, today(), 5000, Instant.now());
        // Vínculo encerrado e vencido, ambos com o aceite ligado; e o vínculo deste personal com outro cliente.
        UUID ended = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status, ended_at)
                        values (:l, :c, :p, 'PERSONAL_TRAINER', 'ENDED', now())
                        """).param("l", ended).param("c", client).param("p", personal).update();
        consent(ended, client, personal, true);
        UUID expiredPersonal = UUID.randomUUID();
        UUID expired = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status,
                            activated_at, follow_up_until, follow_up_at)
                        values (:l, :c, :p, 'PERSONAL_TRAINER', 'ACTIVE', now(), :until, now())
                        """)
                .param("l", expired)
                .param("c", client)
                .param("p", expiredPersonal)
                .param("until", today().minusDays(1))
                .update();
        consent(expired, client, expiredPersonal, true);
        UUID otherClient = UUID.randomUUID();
        linkedWithConsent(otherClient, personal, "PERSONAL_TRAINER");
        // O vínculo ativo e liberado de outro profissional com este cliente não vale para os de cima.
        linkedWithConsent(client, UUID.randomUUID(), "PERSONAL_TRAINER");

        asPersonal(personal, client, "week")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Aluno ou paciente não encontrado."));
        asPersonal(expiredPersonal, client, "week").andExpect(status().isNotFound());
        asPersonal(UUID.randomUUID(), client, "week").andExpect(status().isNotFound());
        // O cliente que nem existe responde igual.
        asPersonal(personal, UUID.randomUUID(), "week").andExpect(status().isNotFound());
        assertThat(audited(client)).isEmpty();
    }

    @Test
    void anActiveLinkWithTheConsentOffIsForbiddenAndNothingIsAudited() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        // Sem linha de aceite (vínculo novo) e com o aceite desligado pelo cliente.
        link(client, personal, "PERSONAL_TRAINER");
        consent(link(client, nutritionist, "NUTRITIONIST"), client, nutritionist, false);
        // O aceite ligado de outro profissional não vale para estes.
        linkedWithConsent(client, UUID.randomUUID(), "PERSONAL_TRAINER");

        // O termo é o do tipo do vínculo (DEV-0360): aluno para o personal, paciente para a nutricionista.
        asPersonal(personal, client, "week")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Dados de saúde não liberados"))
                .andExpect(jsonPath("$.reason").value("HEALTH_CONSENT_REQUIRED"))
                .andExpect(jsonPath("$.detail")
                        .value("O aluno não liberou os dados de saúde para você. O aceite é ligado no app."));
        asNutritionist(nutritionist, client, "week")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Dados de saúde não liberados"))
                .andExpect(jsonPath("$.reason").value("HEALTH_CONSENT_REQUIRED"))
                .andExpect(jsonPath("$.detail")
                        .value("O paciente não liberou os dados de saúde para você. O aceite é ligado no app."));
        assertThat(audited(client)).isEmpty();
    }

    @Test
    void theFreePlanOfTheClientLimitsWhatTheProfessionalSeesToo() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");
        UUID plusClient = UUID.randomUUID();
        linkedWithConsent(plusClient, personal, "PERSONAL_TRAINER");
        plusUntil(plusClient, Instant.now().plus(30, ChronoUnit.DAYS));

        for (String period : List.of("month", "12w")) {
            asPersonal(personal, client, period)
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.title").value(FREE_PLAN))
                    .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"))
                    .andExpect(jsonPath("$.detail")
                            .value("O aluno está no plano grátis: o resumo de saúde mostra a última semana. O mês"
                                    + " e as 12 semanas fazem parte do Plus."));
        }
        assertThat(audited(client)).isEmpty();
        asPersonal(personal, client, "week").andExpect(status().isOk());
        asPersonal(personal, plusClient, "12w")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals.length()").value(12));
        assertThat(audited(client)).containsExactly(personal + " HEALTH_SUMMARY WEEK");
        assertThat(audited(plusClient)).containsExactly(personal + " HEALTH_SUMMARY TWELVE_WEEKS");
    }

    // --- Auditoria: exportação, exclusão e prazo ---

    @Test
    void theAuditGoesToTheClientExportAndOutlivesTheAccountDeletion() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        linkedWithConsent(client, personal, "PERSONAL_TRAINER");
        asPersonal(personal, client, "week").andExpect(status().isOk());
        // A leitura de outro cliente fica fora da exportação deste.
        audit(UUID.randomUUID(), Instant.now());

        mvc.perform(get("/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessLog.length()").value(1))
                .andExpect(jsonPath("$.accessLog[0].professionalId").value(personal.toString()))
                .andExpect(jsonPath("$.accessLog[0].resource").value("HEALTH_SUMMARY"))
                .andExpect(jsonPath("$.accessLog[0].period").value("WEEK"))
                .andExpect(jsonPath("$.accessLog[0].accessedAt").isNotEmpty());

        // A exclusão da conta não apaga a auditoria antes do prazo (ADR-012, item 6).
        eraseDeletedClient.accountDeleted(client, Instant.now().truncatedTo(ChronoUnit.MICROS));
        assertThat(audited(client)).containsExactly(personal + " HEALTH_SUMMARY WEEK");
    }

    @Test
    void theAuditLeavesAfterSixMonths() {
        UUID client = UUID.randomUUID();
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        UUID old = audit(
                client, now.atZone(ZoneOffset.UTC).minusMonths(6).minusDays(1).toInstant());
        UUID recent = audit(client, now.atZone(ZoneOffset.UTC).minusMonths(5).toInstant());

        accessLogRetention.purge();

        assertThat(jdbc.sql("select id from professional_access_log where client_id = :c")
                        .param("c", client)
                        .query(UUID.class)
                        .list())
                .containsExactly(recent)
                .doesNotContain(old);
    }

    private UUID audit(UUID client, Instant at) {
        UUID id = UUID.randomUUID();
        jdbc.sql("""
                        insert into professional_access_log (id, professional_id, client_id, resource, period,
                            accessed_at)
                        values (:id, gen_random_uuid(), :c, 'HEALTH_SUMMARY', 'WEEK', :at)
                        """)
                .param("id", id)
                .param("c", client)
                .param("at", Timestamp.from(at))
                .update();
        return id;
    }

    /** Cada restrição da V8 por escrita direta no banco. */
    @Test
    void theAuditTableRejectsDuplicateIdsEmptyColumnsAndUnknownValues() {
        UUID id = audit(UUID.randomUUID(), Instant.now());
        String insert = """
                insert into professional_access_log (id, professional_id, client_id, resource, period, accessed_at)
                values (%s, %s, %s, %s, %s, %s)
                """;

        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "'" + id + "'",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "'HEALTH_SUMMARY'",
                                "'WEEK'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("professional_access_log_pkey");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "null",
                                "gen_random_uuid()",
                                "'HEALTH_SUMMARY'",
                                "'WEEK'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("professional_id");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "null",
                                "'HEALTH_SUMMARY'",
                                "'WEEK'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("client_id");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "null",
                                "'WEEK'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("resource");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "'HEALTH_SUMMARY'",
                                "null",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("period");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "'HEALTH_SUMMARY'",
                                "'WEEK'",
                                "null"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("accessed_at");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "'PHOTOS'",
                                "'WEEK'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_access_log_resource");
        assertThatThrownBy(() -> jdbc.sql(insert.formatted(
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "gen_random_uuid()",
                                "'HEALTH_SUMMARY'",
                                "'YEAR'",
                                "now()"))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_professional_access_log_period");
    }
}

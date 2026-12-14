package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Números do negócio do client-service (DEV-0329, ADR-021): só o admin lê, a resposta só tem contagens, e cada número
 * bate com o que foi gravado no banco, com as regras de contagem do ADR-021 (ativo nos últimos 30 dias, vínculo dentro
 * da data e mês de São Paulo). O último acesso do profissional é gravado pela requisição dele. O banco é compartilhado
 * com as outras classes de teste: confere o acréscimo.
 */
@Import(ClientApiFakes.class)
@ExtendWith(OutputCaptureExtension.class)
class AdminMetricsTest extends ServiceIntegrationTest {

    /** O relógio dos testes é fixo em 2026-11-23T12:00:00Z, que em São Paulo ainda é 23/11. */
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    /** O primeiro dia dos 30 dias dos ativos: hoje e os 29 anteriores. */
    private static final LocalDate ACTIVE_SINCE = LocalDate.of(2026, 10, 25);

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    private String metrics() throws Exception {
        return mvc.perform(get("/admin/metrics").header("Authorization", "Bearer admin-" + UUID.randomUUID()))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    /** Os números da resposta, achatados: {@code clients}, {@code activeLinks.nutritionist}, {@code 2026-11.newClients}. */
    private static Map<String, Long> flatten(String json) {
        Map<String, Long> values = new HashMap<>();
        for (String key : List.of("clients", "activeClients", "activeProfessionals")) {
            values.put(key, ((Number) JsonPath.read(json, "$." + key)).longValue());
        }
        Map<String, Number> links = JsonPath.read(json, "$.activeLinks");
        links.forEach((key, value) -> values.put("activeLinks." + key, value.longValue()));
        List<Map<String, Object>> months = JsonPath.read(json, "$.months");
        for (Map<String, Object> month : months) {
            values.put(month.get("month") + ".newClients", ((Number) month.get("newClients")).longValue());
        }
        return values;
    }

    private static Map<String, Long> delta(Map<String, Long> before, Map<String, Long> after) {
        Map<String, Long> changed = new HashMap<>();
        after.forEach((key, value) -> {
            long difference = value - before.getOrDefault(key, 0L);
            if (difference != 0) {
                changed.put(key, difference);
            }
        });
        return changed;
    }

    @Test
    void onlyTheAdminReadsTheMetrics() throws Exception {
        mvc.perform(get("/admin/metrics")).andExpect(status().isUnauthorized());
        mvc.perform(get("/admin/metrics").header("Authorization", "Bearer personal-" + UUID.randomUUID()))
                .andExpect(status().isForbidden());
    }

    /** A resposta só tem os números: nenhum id, nome, e-mail ou dado de saúde, e um mês por item. */
    @Test
    void theResponseCarriesOnlyCountsForTheLastTwelveMonths() throws Exception {
        String json = metrics();

        assertThat((Map<String, Object>) JsonPath.read(json, "$"))
                .containsOnlyKeys(
                        "clients", "activeClients", "activeProfessionals", "activeSince", "activeLinks", "months");
        assertThat((Map<String, Object>) JsonPath.read(json, "$.activeLinks"))
                .containsOnlyKeys("personalTrainer", "nutritionist");
        assertThat((String) JsonPath.read(json, "$.activeSince")).isEqualTo(ACTIVE_SINCE.toString());
        List<Map<String, Object>> months = JsonPath.read(json, "$.months");
        assertThat(months).allSatisfy(month -> assertThat(month).containsOnlyKeys("month", "newClients"));
        assertThat(months)
                .extracting(month -> month.get("month"))
                .containsExactly(
                        "2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07",
                        "2026-08", "2026-09", "2026-10", "2026-11");
    }

    @Test
    void theNumbersMatchTheDatabaseWithTheCountingRules() throws Exception {
        Map<String, Long> before = flatten(metrics());

        // Perfil criado às 01:00 UTC de 01/11, ainda 31/10 em São Paulo: cliente novo de outubro. Acessou no primeiro
        // dia dos 30: ativo.
        lastAccess(profile("2026-11-01T01:00:00Z"), ACTIVE_SINCE);
        // Perfil de novembro que acessou no dia antes dos 30: não é ativo.
        lastAccess(profile("2026-11-20T12:00:00Z"), ACTIVE_SINCE.minusDays(1));
        // Perfil anterior aos 12 meses, sem acesso: conta só no total.
        profile("2025-11-30T12:00:00Z");
        // Acesso de quem não tem perfil (conta excluída): não conta.
        lastAccess(UUID.randomUUID().toString(), TODAY);

        UUID personal = professional("PERSONAL_TRAINER");
        professionalAccess(personal, ACTIVE_SINCE);
        professionalAccess(professional("PERSONAL_TRAINER"), ACTIVE_SINCE.minusDays(1));
        UUID nutritionist = professional("NUTRITIONIST");

        // O vínculo ainda vale no último dia do acompanhamento; o vencido e o encerrado não contam.
        link(personal, "PERSONAL_TRAINER", "ACTIVE", TODAY);
        link(personal, "PERSONAL_TRAINER", "ACTIVE", TODAY.minusDays(1));
        link(personal, "PERSONAL_TRAINER", "ENDED", TODAY.plusDays(30));
        link(nutritionist, "NUTRITIONIST", "ACTIVE", TODAY.plusDays(30));

        assertThat(delta(before, flatten(metrics())))
                .containsOnly(
                        Map.entry("clients", 3L),
                        Map.entry("activeClients", 1L),
                        Map.entry("activeProfessionals", 1L),
                        Map.entry("activeLinks.personalTrainer", 1L),
                        Map.entry("activeLinks.nutritionist", 1L),
                        Map.entry("2026-10.newClients", 1L),
                        Map.entry("2026-11.newClients", 1L));
    }

    @Test
    void aProfessionalRequestRecordsTheProfessionalAccessOncePerDayAndOnlyForward() throws Exception {
        UUID professional = professional("PERSONAL_TRAINER");

        // Como cliente, a mesma conta não conta como profissional.
        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer conta-" + professional));
        assertThat(professionalLastAccess(professional)).isNull();

        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer personal-" + professional))
                .andExpect(status().isOk());
        assertThat(professionalLastAccess(professional)).isEqualTo(TODAY);

        // A data só avança: uma já à frente não volta.
        jdbc.sql("update professional_last_access set last_access_on = :on where professional_id = :id")
                .param("on", TODAY.plusDays(1))
                .param("id", professional)
                .update();
        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer personal-" + professional));
        assertThat(professionalLastAccess(professional)).isEqualTo(TODAY.plusDays(1));

        // Uma data de antes avança para hoje.
        jdbc.sql("update professional_last_access set last_access_on = :on where professional_id = :id")
                .param("on", TODAY.minusDays(3))
                .param("id", professional)
                .update();
        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer personal-" + professional));
        assertThat(professionalLastAccess(professional)).isEqualTo(TODAY);
    }

    @Test
    void aNutritionistRequestRecordsTheProfessionalAccess() throws Exception {
        UUID nutritionist = professional("NUTRITIONIST");

        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer nutri-" + nutritionist))
                .andExpect(status().isOk());

        assertThat(professionalLastAccess(nutritionist)).isEqualTo(TODAY);
    }

    /** Sem o cadastro (o ProfissionalCadastrado ainda não chegou), nada é gravado e nenhuma falha vai para o log. */
    @Test
    void anUnregisteredProfessionalIsNotRecorded(CapturedOutput output) throws Exception {
        UUID account = UUID.randomUUID();

        mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer nutri-" + account));

        assertThat(professionalLastAccess(account)).isNull();
        assertThat(output.getAll()).doesNotContain("Falha ao registrar o último acesso");
    }

    private String profile(String createdAt) {
        String account = UUID.randomUUID().toString();
        jdbc.sql("""
                        insert into client_profile (account_id, name, birth_date, gender, height_cm, goal, created_at,
                            updated_at)
                        values (:account, 'Ana', date '1990-11-24', 'FEMALE', 165, 'HEALTH', :at, :at)
                        """)
                .param("account", account)
                .param("at", Timestamp.from(Instant.parse(createdAt)))
                .update();
        return account;
    }

    private void lastAccess(String client, LocalDate on) {
        jdbc.sql("insert into client_last_access (client_id, last_access_on) values (:id, :on)")
                .param("id", UUID.fromString(client))
                .param("on", on)
                .update();
    }

    private UUID professional(String type) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into professional (id, professional_type, name, invite_code, registered_at, updated_at)"
                        + " values (?, ?, 'Profissional de teste', ?, now(), now())")
                .params(id, type, inviteCode())
                .update();
        return id;
    }

    private void professionalAccess(UUID professional, LocalDate on) {
        jdbc.sql("insert into professional_last_access (professional_id, last_access_on) values (:id, :on)")
                .param("id", professional)
                .param("on", on)
                .update();
    }

    private LocalDate professionalLastAccess(UUID professional) {
        return jdbc.sql("select last_access_on from professional_last_access where professional_id = :id")
                .param("id", professional)
                .query(LocalDate.class)
                .optional()
                .orElse(null);
    }

    private void link(UUID professional, String type, String status, LocalDate followUpUntil) {
        boolean ended = status.equals("ENDED");
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " ended_at, ended_by, follow_up_until, shares_training_history)"
                        + " values (?, ?, ?, ?, ?, now() - interval '10 days', "
                        + (ended ? "now(), 'CLIENT'" : "null, null")
                        + ", ?, ?)")
                .params(
                        UUID.randomUUID(),
                        UUID.randomUUID(),
                        professional,
                        type,
                        status,
                        followUpUntil,
                        type.equals("PERSONAL_TRAINER"))
                .update();
    }

    private static String inviteCode() {
        String alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        StringBuilder code = new StringBuilder();
        for (int index = 0; index < 8; index++) {
            code.append(alphabet.charAt(ThreadLocalRandom.current().nextInt(alphabet.length())));
        }
        return code.toString();
    }
}

package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Vínculo com data de renovação (DEV-0224, FR-63, FR-64, BR-05): a duração no convite, o vencimento na data, o corte do
 * acesso do profissional e a renovação por até 30 dias. O relógio dos testes está em 23/11/2026, 09h de São Paulo.
 */
@Import(ClientApiFakes.class)
class LinkFollowUpTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    private static final String ASSESSMENT = """
            {"measuredOn": "2026-11-20", "weightKg": 72.5, "sexForFormulas": "FEMALE",
             "circumferences": {"neck": 33.0, "waist": 70.5, "hip": 98.0}}
            """;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    @Autowired
    LinkRepository links;

    private String client(String name) throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "%s", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """.formatted(name)))
                .andExpect(status().isCreated());
        return account;
    }

    private String personal(String name) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(account),
                ProfessionalType.PERSONAL_TRAINER,
                name,
                Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private ResultActions invite(String personal, String body) throws Exception {
        return mvc.perform(post("/invitations")
                .header("Authorization", "Bearer personal-" + personal)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions accept(String client, String target) throws Exception {
        return mvc.perform(post("/links")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content(("{%s, " + AcceptBodies.CONSENT + "}").formatted(target)));
    }

    /** Vínculo pelo código pessoal do profissional; devolve o id do vínculo. */
    private String link(String client, String personal) throws Exception {
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(personal))
                .query(String.class)
                .single();
        return read(accept(client, "\"code\": \"%s\"".formatted(code)).andExpect(status().isCreated()))
                .get("id")
                .asString();
    }

    /** Põe a data do acompanhamento do vínculo em outro dia, como se o tempo tivesse passado. */
    private void followUpUntil(String linkId, LocalDate date) {
        jdbc.sql("update client_link set follow_up_until = :date where id = :id")
                .param("date", date)
                .param("id", UUID.fromString(linkId))
                .update();
    }

    private ResultActions renew(String token, String linkId, String date) throws Exception {
        return mvc.perform(put("/links/" + linkId + "/follow-up")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"followUpUntil\": %s}".formatted(date == null ? "null" : "\"" + date + "\"")));
    }

    private ResultActions readClient(String personal, String client, String what) throws Exception {
        return mvc.perform(get("/professionals/me/clients/" + client + "/" + what)
                .header("Authorization", "Bearer personal-" + personal));
    }

    @Test
    void theInvitationCarriesTheDurationAndTheLinkStartsWithTheAcceptanceDatePlusIt() throws Exception {
        String personal = personal("Paulo");
        String client = client("Ana");

        JsonNode invitation = read(invite(personal, "{\"followUpMonths\": 2}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.followUpMonths").value(2)));
        mvc.perform(get("/invitations").header("Authorization", "Bearer personal-" + personal))
                .andExpect(jsonPath("$[0].followUpMonths").value(2));
        // A tela de aceite mostra a duração antes do aceite.
        mvc.perform(post("/invitations/lookup")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"%s\"}"
                                .formatted(invitation.get("code").asString())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.followUpMonths").value(2));

        accept(client, "\"code\": \"%s\"".formatted(invitation.get("code").asString()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.followUpUntil").value("2027-01-23"));
        mvc.perform(get("/links").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$[0].followUpUntil").value("2027-01-23"))
                .andExpect(jsonPath("$[0].expired").value(false));
    }

    @Test
    void withoutDurationTheInvitationGets3MonthsAndOutside1To12IsRejected() throws Exception {
        String personal = personal("Paulo");

        invite(personal, "{}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.followUpMonths").value(3));
        invite(personal, "{\"followUpMonths\": 12}").andExpect(status().isCreated());
        for (String invalid : new String[] {"0", "13", "-1"}) {
            invite(personal, "{\"followUpMonths\": %s}".formatted(invalid))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errors[0].field").value("followUpMonths"));
        }
    }

    @Test
    void byThePersonalCodeTheLinkStartsWith3Months() throws Exception {
        String personal = personal("Paulo");
        String client = client("Ana");
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(personal))
                .query(String.class)
                .single();

        mvc.perform(post("/invitations/lookup")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\": \"%s\"}".formatted(code)))
                .andExpect(jsonPath("$.followUpMonths").value(3));
        accept(client, "\"code\": \"%s\"".formatted(code))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.followUpUntil").value("2027-02-23"));
    }

    @Test
    void onTheFollowUpDateTheProfessionalStillHasAccessAndTheNextDayLosesAll() throws Exception {
        String personal = personal("Paulo");
        String client = client("Ana");
        String linkId = link(client, personal);
        String recorded = read(mvc.perform(post("/professionals/me/clients/" + client + "/assessments")
                                .header("Authorization", "Bearer personal-" + personal)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(ASSESSMENT))
                        .andExpect(status().isCreated()))
                .get("id")
                .asString();

        followUpUntil(linkId, TODAY);
        readClient(personal, client, "profile").andExpect(status().isOk());
        readClient(personal, client, "assessments").andExpect(status().isOk());

        followUpUntil(linkId, TODAY.minusDays(1));
        // Vencido responde como sem vínculo (BR-05): perfil, saúde, avaliações, séries, fotos e o registro presencial.
        readClient(personal, client, "profile").andExpect(status().isNotFound());
        readClient(personal, client, "health").andExpect(status().isNotFound());
        readClient(personal, client, "assessments").andExpect(status().isNotFound());
        readClient(personal, client, "assessments/series").andExpect(status().isNotFound());
        readClient(personal, client, "assessments/" + recorded + "/photos").andExpect(status().isNotFound());
        mvc.perform(post("/professionals/me/clients/" + client + "/assessments")
                        .header("Authorization", "Bearer personal-" + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(ASSESSMENT))
                .andExpect(status().isNotFound());
        // O cliente continua vendo tudo o que é dele.
        mvc.perform(get("/clients/me/assessments").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void theListsShowTheDateAndExpiredAndTheProfessionalOneOnlyHasRenewableLinks() throws Exception {
        String personal = personal("Paulo");
        String ana = client("Ana");
        String bia = client("Bia");
        String caio = client("Caio");
        String active = link(ana, personal);
        String expired = link(bia, personal);
        String tooLate = link(caio, personal);
        followUpUntil(expired, TODAY.minusDays(30));
        followUpUntil(tooLate, TODAY.minusDays(31));

        JsonNode clients = read(
                mvc.perform(get("/professionals/me/clients").header("Authorization", "Bearer personal-" + personal))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.length()").value(2)));
        JsonNode first = clients.get(0).get("linkId").asString().equals(active) ? clients.get(0) : clients.get(1);
        JsonNode second = first == clients.get(0) ? clients.get(1) : clients.get(0);
        assertThat(first.get("followUpUntil").asString()).isEqualTo("2027-02-23");
        assertThat(first.get("expired").asBoolean()).isFalse();
        assertThat(second.get("linkId").asString()).isEqualTo(expired);
        assertThat(second.get("clientName").asString()).isEqualTo("Bia");
        assertThat(second.get("followUpUntil").asString()).isEqualTo("2026-10-24");
        assertThat(second.get("expired").asBoolean()).isTrue();

        mvc.perform(get("/links").header("Authorization", "Bearer conta-" + bia))
                .andExpect(jsonPath("$[0].status").value("ACTIVE"))
                .andExpect(jsonPath("$[0].followUpUntil").value("2026-10-24"))
                .andExpect(jsonPath("$[0].expired").value(true));
    }

    @Test
    void theProfessionalRenewsAnExpiredLinkAndTheAccessComesBack() throws Exception {
        String personal = personal("Paulo");
        String client = client("Ana");
        String linkId = link(client, personal);
        followUpUntil(linkId, TODAY.minusDays(30));
        readClient(personal, client, "profile").andExpect(status().isNotFound());

        renew("personal-" + personal, linkId, "2027-01-31")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(linkId))
                .andExpect(jsonPath("$.followUpUntil").value("2027-01-31"));

        readClient(personal, client, "profile").andExpect(status().isOk());
        mvc.perform(get("/links").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$[0].followUpUntil").value("2027-01-31"))
                .andExpect(jsonPath("$[0].expired").value(false));
    }

    @Test
    void theNewDateGoesFromTodayUpTo12MonthsAhead() throws Exception {
        String personal = personal("Paulo");
        String linkId = link(client("Ana"), personal);

        renew("personal-" + personal, linkId, "2026-11-23").andExpect(status().isOk());
        renew("personal-" + personal, linkId, "2027-11-23").andExpect(status().isOk());
        for (String invalid : new String[] {"2026-11-22", "2027-11-24", null}) {
            renew("personal-" + personal, linkId, invalid)
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errors[0].field").value("followUpUntil"));
        }
        assertThat(jdbc.sql("select follow_up_until from client_link where id = :id")
                        .param("id", UUID.fromString(linkId))
                        .query(LocalDate.class)
                        .single())
                .isEqualTo(LocalDate.of(2027, 11, 23));
    }

    @Test
    void onlyTheProfessionalOfTheLinkChangesTheDate() throws Exception {
        String personal = personal("Paulo");
        String client = client("Ana");
        String linkId = link(client, personal);

        renew("conta-" + client, linkId, "2027-01-31").andExpect(status().isNotFound());
        renew("personal-" + personal("Outro"), linkId, "2027-01-31").andExpect(status().isNotFound());
        renew("personal-" + personal, UUID.randomUUID().toString(), "2027-01-31")
                .andExpect(status().isNotFound());
        mvc.perform(put("/links/" + linkId + "/follow-up")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"followUpUntil\": \"2027-01-31\"}"))
                .andExpect(status().isUnauthorized());
        assertThat(jdbc.sql("select follow_up_until from client_link where id = :id")
                        .param("id", UUID.fromString(linkId))
                        .query(LocalDate.class)
                        .single())
                .isEqualTo(LocalDate.of(2027, 2, 23));
    }

    @Test
    void expiredForMoreThan30DaysOrEndedIsNotRenewed() throws Exception {
        String personal = personal("Paulo");
        String ana = client("Ana");
        String tooLate = link(ana, personal);
        followUpUntil(tooLate, TODAY.minusDays(31));
        String ended = link(client("Bia"), personal);
        mvc.perform(post("/links/" + ended + "/end").header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());

        renew("personal-" + personal, tooLate, "2027-01-31")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Vínculo sem renovação"))
                .andExpect(jsonPath("$.reason").value("LINK_RENEWAL_CLOSED"));
        renew("personal-" + personal, ended, "2027-01-31")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.reason").value("LINK_RENEWAL_CLOSED"));
        readClient(personal, ana, "profile").andExpect(status().isNotFound());
    }

    // Entre a leitura e a gravação o vínculo pode ser encerrado, ou o prazo pode virar: a gravação confere de novo.
    @Test
    void savingTheRenewalRejectsWhatEndedOrLeftTheGracePeriodAfterTheRead() throws Exception {
        String personal = personal("Paulo");
        String ended = link(client("Ana"), personal);
        String tooLate = link(client("Bia"), personal);
        String lastDay = link(client("Clara"), personal);
        LocalDate until = TODAY.plusMonths(1);
        Link endedAfterRead =
                links.findById(UUID.fromString(ended)).orElseThrow().renew(until, TODAY);
        Link lateAfterRead =
                links.findById(UUID.fromString(tooLate)).orElseThrow().renew(until, TODAY);
        Link stillInTime =
                links.findById(UUID.fromString(lastDay)).orElseThrow().renew(until, TODAY);
        mvc.perform(post("/links/" + ended + "/end").header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());
        followUpUntil(tooLate, TODAY.minusDays(31));
        followUpUntil(lastDay, TODAY.minusDays(30));

        assertThat(links.renew(endedAfterRead, TODAY)).isFalse();
        assertThat(links.renew(lateAfterRead, TODAY)).isFalse();
        assertThat(links.renew(stillInTime, TODAY)).isTrue();

        assertThat(storedUntil(ended)).isEqualTo(LocalDate.of(2027, 2, 23));
        assertThat(storedUntil(tooLate)).isEqualTo(TODAY.minusDays(31));
        assertThat(storedUntil(lastDay)).isEqualTo(until);
    }

    private LocalDate storedUntil(String linkId) {
        return jdbc.sql("select follow_up_until from client_link where id = :id")
                .param("id", UUID.fromString(linkId))
                .query(LocalDate.class)
                .single();
    }
}

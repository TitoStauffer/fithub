package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Escolha do histórico de treinos no aceite (DEV-0228, termo v4): obrigatória no convite de personal, ignorada no de
 * nutricionista, gravada no vínculo e levada ao training pelo {@code VinculoAtivado}; e as garantias do banco (V24).
 */
@Import(ClientApiFakes.class)
class TrainingHistoryChoiceTest extends ServiceIntegrationTest {

    private static final String MIGRATION = "/db/migration/V24__historico_de_treinos_no_aceite.sql";

    private static final String PROFILE = """
            {"name": "Ana Cliente", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165, "goal": "HEALTH"}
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
    TransactionTemplate transaction;

    private String client() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(PROFILE))
                .andExpect(status().isCreated());
        return account;
    }

    private String professional(ProfessionalType type) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(UUID.fromString(account), type, "Paula", Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    /** Convite do profissional; devolve o código. */
    private String inviteCode(String professional, ProfessionalType type) throws Exception {
        String prefix = type == ProfessionalType.NUTRITIONIST ? "nutri-" : "personal-";
        JsonNode invitation = json.readTree(mvc.perform(post("/invitations")
                        .header("Authorization", "Bearer " + prefix + professional)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString());
        return invitation.get("code").asString();
    }

    /** O aceite com o campo da escolha como texto ({@code null} omite o campo). */
    private ResultActions accept(String client, String code, String shareTrainingHistory) throws Exception {
        String choice = shareTrainingHistory == null ? "" : ", \"shareTrainingHistory\": " + shareTrainingHistory;
        return mvc.perform(post("/links")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\": \"%s\", \"consent\": true, \"termsVersion\": \"%s\"%s}"
                        .formatted(code, ConsentTerms.CURRENT_VERSION, choice)));
    }

    private List<Boolean> storedChoices(String client) {
        return jdbc.sql("select shares_training_history from client_link where client_id = :client")
                .param("client", UUID.fromString(client))
                .query(Boolean.class)
                .list();
    }

    /** O campo do {@code VinculoAtivado} gravado no outbox, como texto ({@code null} se ausente). */
    private List<String> activatedChoices(String client) {
        return jdbc.sql("""
                        select coalesce(payload ->> 'sharesTrainingHistory', 'ausente') from fithub_outbox_event
                         where routing_key = 'client.link-activated.v1' and payload ->> 'clientId' = :client
                        """).param("client", client).query(String.class).list();
    }

    @Test
    void thePersonalInvitationRequiresTheChoice() throws Exception {
        String client = client();
        String code = inviteCode(professional(ProfessionalType.PERSONAL_TRAINER), ProfessionalType.PERSONAL_TRAINER);

        accept(client, code, null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("shareTrainingHistory"));
        accept(client, code, "null").andExpect(status().isBadRequest());
        assertThat(storedChoices(client)).isEmpty();
        assertThat(activatedChoices(client)).isEmpty();
    }

    @Test
    void notSharingIsStoredAndGoesToTheTrainingService() throws Exception {
        String client = client();
        String code = inviteCode(professional(ProfessionalType.PERSONAL_TRAINER), ProfessionalType.PERSONAL_TRAINER);

        accept(client, code, "false").andExpect(status().isCreated());

        assertThat(storedChoices(client)).containsExactly(false);
        assertThat(activatedChoices(client)).containsExactly("false");
    }

    @Test
    void sharingIsStoredAndGoesToTheTrainingService() throws Exception {
        String client = client();
        String code = inviteCode(professional(ProfessionalType.PERSONAL_TRAINER), ProfessionalType.PERSONAL_TRAINER);

        accept(client, code, "true").andExpect(status().isCreated());

        assertThat(storedChoices(client)).containsExactly(true);
        assertThat(activatedChoices(client)).containsExactly("true");
    }

    @Test
    void theNutritionistInvitationIgnoresTheChoice() throws Exception {
        String client = client();
        String nutritionist = professional(ProfessionalType.NUTRITIONIST);

        accept(client, inviteCode(nutritionist, ProfessionalType.NUTRITIONIST), "true")
                .andExpect(status().isCreated());

        assertThat(storedChoices(client)).containsExactly(false);
        assertThat(activatedChoices(client)).containsExactly("false");
    }

    @Test
    void theNutritionistInvitationAcceptsWithoutTheChoice() throws Exception {
        String client = client();

        accept(client, inviteCode(professional(ProfessionalType.NUTRITIONIST), ProfessionalType.NUTRITIONIST), null)
                .andExpect(status().isCreated());

        assertThat(storedChoices(client)).containsExactly(false);
    }

    private void insertLink(String type, String sharesColumn, String sharesValue) {
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " follow_up_until" + sharesColumn + ") values (:id, :client, :professional, :type, 'ACTIVE',"
                        + " now(), current_date + 90" + sharesValue + ")")
                .param("id", UUID.randomUUID())
                .param("client", UUID.randomUUID())
                .param("professional", UUID.fromString(professional(ProfessionalType.valueOf(type))))
                .param("type", type)
                .update();
    }

    @Test
    void theDatabaseRejectsANutritionistLinkThatSharesTheHistoryEvenByDirectWrite() {
        assertThatThrownBy(() -> insertLink("NUTRITIONIST", ", shares_training_history", ", true"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_training_history");
        insertLink("NUTRITIONIST", ", shares_training_history", ", false");
        insertLink("PERSONAL_TRAINER", ", shares_training_history", ", false");
        insertLink("PERSONAL_TRAINER", ", shares_training_history", ", true");
    }

    @Test
    void theDatabaseRequiresTheChoiceEvenByDirectWrite() {
        assertThatThrownBy(() -> insertLink("PERSONAL_TRAINER", "", ""))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("shares_training_history");
        assertThatThrownBy(() -> insertLink("PERSONAL_TRAINER", ", shares_training_history", ", null"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("shares_training_history");
    }

    /**
     * A V24 sobre vínculos que já existiam: refaz o estado de antes dela numa transação desfeita no fim (o DDL do
     * Postgres é transacional) e roda o arquivo da migration.
     */
    @Test
    void existingPersonalLinksShareTheHistoryAndNutritionistLinksDoNot() throws IOException {
        String migration = migration();
        UUID personalLink = UUID.randomUUID();
        UUID nutritionistLink = UUID.randomUUID();
        String personal = professional(ProfessionalType.PERSONAL_TRAINER);
        String nutritionist = professional(ProfessionalType.NUTRITIONIST);

        List<Boolean> choices = transaction.execute(status -> {
            jdbc.sql("alter table client_link drop constraint ck_client_link_training_history")
                    .update();
            jdbc.sql("alter table client_link drop column shares_training_history")
                    .update();
            oldLink(personalLink, personal, "PERSONAL_TRAINER");
            oldLink(nutritionistLink, nutritionist, "NUTRITIONIST");
            jdbc.sql(migration).update();
            List<Boolean> result = List.of(choiceOf(personalLink), choiceOf(nutritionistLink));
            status.setRollbackOnly();
            return result;
        });

        assertThat(choices).containsExactly(true, false);
    }

    private void oldLink(UUID id, String professional, String type) {
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " follow_up_until) values (:id, :client, :professional, :type, 'ACTIVE', now(),"
                        + " current_date + 90)")
                .param("id", id)
                .param("client", UUID.randomUUID())
                .param("professional", UUID.fromString(professional))
                .param("type", type)
                .update();
    }

    private Boolean choiceOf(UUID link) {
        return jdbc.sql("select shares_training_history from client_link where id = :id")
                .param("id", link)
                .query(Boolean.class)
                .single();
    }

    private String migration() throws IOException {
        try (InputStream in = getClass().getResourceAsStream(MIGRATION)) {
            assertThat(in).as(MIGRATION).isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}

package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * Consumidor do {@code RegistroConferido} (DEV-0268): projeção idempotente da conferência do registro e o selo
 * "registro conferido" no convite, no aceite e em "Meus vínculos".
 */
@Import(ClientApiFakes.class)
class ProfessionalRegistrationReviewedConsumerTest extends ServiceIntegrationTest {

    private static final String EXCHANGE = "fithub.account";
    private static final String ROUTING_KEY = "account.professional-registration-reviewed.v1";
    private static final String DEAD_LETTER_QUEUE = "client.professional-registration-reviewed.dlq";

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    /** Spy: o evento fora do contrato vai para a DLQ sem chegar ao caso de uso (nem nas retentativas). */
    @MockitoSpyBean
    RecordProfessional recordProfessional;

    private void publish(String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(EXCHANGE, ROUTING_KEY, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private static String payload(UUID professionalId, String situation, String occurredAt) {
        return """
                {"professionalId": "%s", "situation": "%s", "occurredAt": "%s"}
                """.formatted(professionalId, situation, occurredAt);
    }

    private UUID personal() {
        UUID account = UUID.randomUUID();
        recordProfessional.registered(
                account, ProfessionalType.PERSONAL_TRAINER, "Paula Personal", Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    private String situation(UUID professionalId) {
        return jdbc.sql("select situation from professional_registration_review where professional_id = :id")
                .param("id", professionalId)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    private int processed(String eventId) {
        return jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                .param("id", UUID.fromString(eventId))
                .query(Integer.class)
                .single();
    }

    private static void await(BooleanSupplier condition, String description) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (condition.getAsBoolean()) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("não aconteceu a tempo: " + description);
    }

    private String inviteToken(UUID professional) throws Exception {
        String link = json.readTree(mvc.perform(post("/invitations")
                                .header("Authorization", "Bearer personal-" + professional)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{}"))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("link")
                .asString();
        return link.substring(link.lastIndexOf('/') + 1);
    }

    /** Prévia do convite, aceite e "Meus vínculos": o selo tem de ser o mesmo nas três telas. */
    private void assertBadge(UUID professional, boolean verified) throws Exception {
        String token = inviteToken(professional);
        String client = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        mvc.perform(post("/invitations/lookup")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"%s\"}".formatted(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.professionalRegistrationVerified").value(verified));
        mvc.perform(post("/links")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"%s\", \"consent\": true, \"termsVersion\": \"v3\"}".formatted(token)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.professionalRegistrationVerified").value(verified));
        mvc.perform(get("/links").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].professionalRegistrationVerified").value(verified));
    }

    @Test
    void verifiedRegistrationShowsTheBadgeInInvitationAcceptanceAndLinks() throws Exception {
        UUID professional = personal();

        publish(UUID.randomUUID().toString(), payload(professional, "VERIFIED", "2026-12-01T10:00:00Z"));

        await(() -> "VERIFIED".equals(situation(professional)), "conferência projetada");
        assertBadge(professional, true);
    }

    @Test
    void withoutReviewOrWithRejectedRegistrationThereIsNoBadge() throws Exception {
        assertBadge(personal(), false);

        UUID rejected = personal();
        publish(UUID.randomUUID().toString(), payload(rejected, "REJECTED", "2026-12-01T10:00:00Z"));
        await(() -> "REJECTED".equals(situation(rejected)), "recusa projetada");
        assertBadge(rejected, false);
    }

    @Test
    void redeliveryOfTheSameEventDoesNotRunTheHandlerAgain() throws Exception {
        UUID professional = personal();
        String eventId = UUID.randomUUID().toString();
        publish(eventId, payload(professional, "VERIFIED", "2026-12-01T10:00:00Z"));
        await(() -> "VERIFIED".equals(situation(professional)), "primeira entrega");

        // Reentrega com o mesmo id e outra situação, mais nova, para provar que o handler não rodou de novo.
        publish(eventId, payload(professional, "REJECTED", "2026-12-02T10:00:00Z"));
        await(() -> processed(eventId) == 1, "evento registrado como processado");
        Thread.sleep(1_500);

        assertThat(situation(professional)).isEqualTo("VERIFIED");
        assertThat(processed(eventId)).isEqualTo(1);
    }

    @Test
    void anOlderReviewArrivingLateDoesNotOverwriteTheNewerOne() throws Exception {
        UUID professional = personal();
        publish(UUID.randomUUID().toString(), payload(professional, "REJECTED", "2026-12-02T10:00:00Z"));
        await(() -> "REJECTED".equals(situation(professional)), "conferência mais nova");

        String late = UUID.randomUUID().toString();
        publish(late, payload(professional, "VERIFIED", "2026-12-01T10:00:00Z"));
        await(() -> processed(late) == 1, "evento antigo processado");

        assertThat(situation(professional)).isEqualTo("REJECTED");

        // Uma conferência mais nova ainda vence.
        publish(UUID.randomUUID().toString(), payload(professional, "VERIFIED", "2026-12-03T10:00:00Z"));
        await(() -> "VERIFIED".equals(situation(professional)), "conferência posterior");
    }

    @Test
    void reviewArrivingBeforeTheProfessionalIsRegisteredStillCounts() throws Exception {
        UUID professional = UUID.randomUUID();
        publish(UUID.randomUUID().toString(), payload(professional, "VERIFIED", "2026-12-01T10:00:00Z"));
        await(() -> "VERIFIED".equals(situation(professional)), "conferência antes do cadastro");

        recordProfessional.registered(
                professional,
                ProfessionalType.PERSONAL_TRAINER,
                "Paula Personal",
                Instant.parse("2026-12-01T11:00:00Z"));

        assertBadge(professional, true);
    }

    /** JSON fora do contrato ou sem campo obrigatório: tentar de novo não resolve. */
    @Test
    void eventOutsideTheContractGoesToTheDeadLetterQueue() {
        for (String template : List.of("""
                {"professionalId": "%s", "situation": "verified", "occurredAt": "2026-12-01T10:00:00Z"}
                """, """
                {"professionalId": "%s", "occurredAt": "2026-12-01T10:00:00Z"}
                """, """
                {"professionalId": "%s", "situation": "VERIFIED"}
                """, """
                {"situation": "VERIFIED", "occurredAt": "2026-12-01T10:00:00Z", "note": "%s"}
                """)) {
            UUID professional = UUID.randomUUID();
            publish(UUID.randomUUID().toString(), template.formatted(professional));

            Message dead = null;
            long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
            while (dead == null && System.nanoTime() < deadline) {
                Message received = rabbit.receive(DEAD_LETTER_QUEUE, 500);
                if (received != null
                        && new String(received.getBody(), StandardCharsets.UTF_8).contains(professional.toString())) {
                    dead = received;
                }
            }
            assertThat(dead).as("mensagem na fila de mensagens mortas").isNotNull();
            assertThat(situation(professional)).isNull();
            // Direto para a DLQ: o caso de uso não roda, nem nas retentativas.
            verify(recordProfessional, never()).registrationReviewed(eq(professional), any(), any());
        }
        verify(recordProfessional, never()).registrationReviewed(isNull(), any(), any());
    }

    /** O exemplo publicado no contrato (ENGENHARIA §9) passa pelo consumidor. */
    @Test
    void theContractExampleIsConsumed() throws Exception {
        String example = EventContracts.example(EventContract.PROFESSIONAL_REGISTRATION_REVIEWED_V1);
        UUID professional =
                UUID.fromString(json.readTree(example).get("professionalId").asString());

        publish(UUID.randomUUID().toString(), example);

        await(() -> situation(professional) != null, "exemplo do contrato projetado");
        assertThat(situation(professional))
                .isEqualTo(json.readTree(example).get("situation").asString());
    }

    /** As constraints da V23, por escrita direta: a PK é o alvo do upsert, e sem data a comparação de ordem dá nulo. */
    @Test
    void databaseRejectsReviewsOutsideTheRules() {
        UUID existing = UUID.randomUUID();
        Instant at = Instant.parse("2026-12-01T10:00:00Z");
        insertReview(existing, "VERIFIED", at, at);

        expectViolation(
                () -> insertReview(UUID.randomUUID(), "PENDING", at, at),
                "ck_professional_registration_review_situation");
        expectViolation(() -> insertReview(existing, "REJECTED", at, at), "professional_registration_review_pkey");
        expectViolation(() -> insertReview(UUID.randomUUID(), null, at, at), "\"situation\"");
        expectViolation(() -> insertReview(UUID.randomUUID(), "VERIFIED", null, at), "\"reviewed_at\"");
        expectViolation(() -> insertReview(UUID.randomUUID(), "VERIFIED", at, null), "\"updated_at\"");
    }

    private void insertReview(UUID professional, String situation, Instant reviewedAt, Instant updatedAt) {
        jdbc.sql("""
                        insert into professional_registration_review (professional_id, situation, reviewed_at, updated_at)
                        values (:id, :situation, :reviewed, :updated)
                        """)
                .param("id", professional)
                .param("situation", situation)
                .param("reviewed", reviewedAt == null ? null : Timestamp.from(reviewedAt))
                .param("updated", updatedAt == null ? null : Timestamp.from(updatedAt))
                .update();
    }

    private static void expectViolation(Runnable insert, String constraint) {
        assertThatThrownBy(insert::run)
                .as(constraint)
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining(constraint);
    }
}

package com.fithub.health;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.health.domain.consent.HealthDataTerms;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
import org.springframework.test.web.servlet.ResultActions;

/**
 * Aceite dos dados de saúde por profissional (DEV-0317, FR-68, ADR-019, item 5): a lista dos vínculos ativos do cliente
 * com o aceite, ligar e desligar só no vínculo ativo do próprio cliente, a versão do termo, o histórico de cada
 * mudança, o desligamento pelo fim do vínculo, o vínculo novo desligado, a exportação só do próprio cliente e as
 * restrições da V5 por escrita direta no banco.
 */
class HealthConsentApiTest extends ServiceIntegrationTest {

    private static final String TERMS = HealthDataTerms.CURRENT_VERSION;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    RabbitTemplate rabbit;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<uuid>} traz o papel de cliente; {@code pro-<uuid>}, só o de personal. */
        @Bean
        JwtDecoder jwtDecoder() {
            Map<String, List<String>> rolesByPrefix =
                    Map.of("conta-", List.of("client"), "pro-", List.of("personal_trainer"));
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

    /** Vínculo ativo gravado direto na projeção, como o consumo dos eventos deixa; devolve o id do vínculo. */
    private UUID link(UUID client, UUID professional, String type, LocalDate followUpUntil) {
        UUID link = UUID.randomUUID();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status,
                            activated_at, follow_up_until, follow_up_at)
                        values (:id, :c, :p, :type, 'ACTIVE', now(), case when :hasUntil then cast(:until as date) end,
                            case when :hasUntil then now() end)
                        """)
                .param("id", link)
                .param("c", client)
                .param("p", professional)
                .param("type", type)
                // Sem parâmetro nulo (o driver não descobre o tipo); a data vazia só é lida com hasUntil.
                .param("until", String.valueOf(followUpUntil == null ? LocalDate.EPOCH : followUpUntil))
                .param("hasUntil", followUpUntil != null)
                .update();
        return link;
    }

    private UUID link(UUID client, UUID professional) {
        return link(client, professional, "PERSONAL_TRAINER", null);
    }

    private ResultActions list(UUID client) throws Exception {
        return mvc.perform(get("/me/health/consents").header("Authorization", "Bearer conta-" + client));
    }

    private ResultActions change(UUID client, UUID professional, String body) throws Exception {
        return mvc.perform(put("/me/health/consents/" + professional)
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions grant(UUID client, UUID professional) throws Exception {
        return change(client, professional, "{\"granted\": true, \"termsVersion\": \"" + TERMS + "\"}");
    }

    private ResultActions revoke(UUID client, UUID professional) throws Exception {
        return change(client, professional, "{\"granted\": false}");
    }

    /** O histórico do vínculo: estado e origem de cada mudança, na ordem. */
    private List<String> history(UUID link) {
        return jdbc.sql("""
                        select granted || ' ' || origin from health_consent_history
                         where link_id = :id order by occurred_at, id
                        """).param("id", link).query(String.class).list();
    }

    private int count(String table, UUID client) {
        // Nome de tabela fixo deste teste, nunca entrada externa.
        return jdbc.sql("select count(*) from " + table + " where client_id = :id")
                .param("id", client)
                .query(Integer.class)
                .single();
    }

    /** Publica um evento de vínculo do client-service, conferido contra o contrato, e espera o consumo. */
    private void linkEvent(String routingKey, EventContract contract, String payload) throws InterruptedException {
        assertThat(EventContracts.validate(contract, payload)).isEmpty();
        String eventId = UUID.randomUUID().toString();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send("fithub.client", routingKey, new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(:id as uuid)")
                            .param("id", eventId)
                            .query(Integer.class)
                            .single()
                    > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O evento não foi processado.");
    }

    private void end(UUID link, UUID client, UUID professional) throws InterruptedException {
        linkEvent("client.link-ended.v1", EventContract.LINK_ENDED_V1, """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "endedBy": "client", "occurredAt": "%s"}
                """.formatted(
                        link, client, professional, Instant.now()));
    }

    // --- Lista ---

    @Test
    void theListBringsTheCurrentTermsAndEveryActiveLinkOfTheClientStartingRevoked() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        UUID personalLink = link(client, personal);
        UUID nutritionistLink =
                link(client, nutritionist, "NUTRITIONIST", LocalDate.now().plusDays(30));
        // Fora da lista: o vínculo encerrado, o vencido e o de outro cliente com o mesmo profissional.
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, professional_type, status, ended_at)
                        values (gen_random_uuid(), :c, gen_random_uuid(), 'PERSONAL_TRAINER', 'ENDED', now())
                        """).param("c", client).update();
        link(client, UUID.randomUUID(), "NUTRITIONIST", LocalDate.now().minusDays(2));
        link(UUID.randomUUID(), personal);

        list(client)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.termsVersion").value(TERMS))
                .andExpect(jsonPath("$.termsText").isNotEmpty())
                .andExpect(jsonPath("$.consents.length()").value(2))
                .andExpect(jsonPath("$.consents[?(@.linkId == '%s')].professionalType", personalLink)
                        .value("PERSONAL_TRAINER"))
                .andExpect(jsonPath("$.consents[?(@.linkId == '%s')].professionalType", nutritionistLink)
                        .value("NUTRITIONIST"))
                .andExpect(jsonPath("$.consents[*].granted").value(everyItem(is(false))));
    }

    // Cada aceite é do próprio vínculo: o ligado de um profissional não aparece no vínculo do outro.
    @Test
    void eachLinkShowsItsOwnConsent() throws Exception {
        UUID client = UUID.randomUUID();
        UUID personal = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        UUID personalLink = link(client, personal);
        UUID nutritionistLink = link(client, nutritionist, "NUTRITIONIST", null);

        grant(client, personal).andExpect(status().isOk());

        list(client)
                .andExpect(jsonPath("$.consents.length()").value(2))
                .andExpect(jsonPath("$.consents[?(@.linkId == '%s')].granted", personalLink)
                        .value(true))
                .andExpect(jsonPath("$.consents[?(@.linkId == '%s')].granted", nutritionistLink)
                        .value(false));
    }

    // --- Ligar e desligar ---

    @Test
    void grantingAndRevokingChangeTheConsentWithoutEndingTheLinkAndAreAudited() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = link(client, professional);

        grant(client, professional)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.linkId").value(link.toString()))
                .andExpect(jsonPath("$.granted").value(true))
                .andExpect(jsonPath("$.termsVersion").value(TERMS))
                .andExpect(jsonPath("$.changedAt").isNotEmpty());
        list(client).andExpect(jsonPath("$.consents[0].granted").value(true));
        revoke(client, professional)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.granted").value(false))
                .andExpect(jsonPath("$.termsVersion").value(TERMS));
        // Repetir o estado atual não é mudança e não vai para o histórico.
        revoke(client, professional).andExpect(status().isOk());

        assertThat(history(link)).containsExactly("true CLIENT", "false CLIENT");
        assertThat(jdbc.sql("""
                        select client_id = :c and professional_id = :p and terms_version = :v
                          from health_consent_history where link_id = :id order by occurred_at limit 1
                        """)
                        .param("c", client)
                        .param("p", professional)
                        .param("v", TERMS)
                        .param("id", link)
                        .query(Boolean.class)
                        .single())
                .isTrue();
        assertThat(jdbc.sql("select status from client_link where link_id = :id")
                        .param("id", link)
                        .query(String.class)
                        .single())
                .isEqualTo("ACTIVE");
    }

    // O vínculo do profissional com outro cliente, o vínculo vencido e o profissional sem vínculo respondem 404, sem
    // gravar nada: a resposta não revela o vínculo de outro cliente.
    @Test
    void onlyAnActiveLinkOfThisClientCanChange() throws Exception {
        UUID client = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID othersLink = link(other, professional);
        UUID expired = UUID.randomUUID();
        UUID expiredLink =
                link(client, expired, "PERSONAL_TRAINER", LocalDate.now().minusDays(2));
        // O vínculo ativo do cliente com outro profissional não serve para este.
        UUID ownLink = link(client, UUID.randomUUID(), "NUTRITIONIST", null);

        grant(client, professional)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Vínculo não encontrado"));
        grant(client, expired).andExpect(status().isNotFound());
        grant(client, UUID.randomUUID()).andExpect(status().isNotFound());

        assertThat(history(othersLink)).isEmpty();
        assertThat(history(expiredLink)).isEmpty();
        assertThat(history(ownLink)).isEmpty();
        assertThat(count("health_consent", other)).isZero();
        assertThat(count("health_consent", client)).isZero();
    }

    @Test
    void grantingNeedsTheCurrentTermsVersionAndAValidBody() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = link(client, professional);

        change(client, professional, "{\"granted\": true, \"termsVersion\": \"v0\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Termo desatualizado"))
                .andExpect(jsonPath("$.reason").value("TERMS_OUTDATED"));
        // A versão anterior do termo (v1, antes da DEV-0328) também é recusada: quem liga lê o texto vigente.
        change(client, professional, "{\"granted\": true, \"termsVersion\": \"v1\"}")
                .andExpect(status().isConflict());
        change(client, professional, "{\"granted\": true}").andExpect(status().isConflict());
        change(client, professional, "{\"termsVersion\": \"" + TERMS + "\"}").andExpect(status().isBadRequest());

        assertThat(history(link)).isEmpty();
        list(client).andExpect(jsonPath("$.consents[0].granted").value(false));
    }

    @Test
    void onlyAnAuthenticatedClientUsesTheConsents() throws Exception {
        UUID professional = UUID.randomUUID();
        mvc.perform(get("/me/health/consents")).andExpect(status().isUnauthorized());
        mvc.perform(get("/me/health/consents").header("Authorization", "Bearer pro-" + professional))
                .andExpect(status().isForbidden());
        mvc.perform(put("/me/health/consents/" + professional)
                        .header("Authorization", "Bearer pro-" + professional)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"granted\": false}"))
                .andExpect(status().isForbidden());
        mvc.perform(get("/me/export").header("Authorization", "Bearer pro-" + professional))
                .andExpect(status().isForbidden());
    }

    // --- Fim do vínculo, renovação e vínculo novo ---

    @Test
    void endingTheLinkRevokesTheConsentAndANewLinkWithTheSameProfessionalStartsRevoked() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = link(client, professional);
        grant(client, professional).andExpect(status().isOk());

        end(link, client, professional);

        assertThat(history(link)).containsExactly("true CLIENT", "false LINK_ENDED");
        assertThat(jdbc.sql("select granted from health_consent where link_id = :id")
                        .param("id", link)
                        .query(Boolean.class)
                        .single())
                .isFalse();
        list(client).andExpect(jsonPath("$.consents.length()").value(0));

        UUID again = link(client, professional);
        list(client)
                .andExpect(jsonPath("$.consents.length()").value(1))
                .andExpect(jsonPath("$.consents[0].linkId").value(again.toString()))
                .andExpect(jsonPath("$.consents[0].granted").value(false));
    }

    // O fim de um vínculo com o aceite já desligado não grava histórico, e não toca no aceite de outro vínculo.
    @Test
    void endingALinkWithoutConsentChangesNothingElse() throws Exception {
        UUID client = UUID.randomUUID();
        UUID ending = UUID.randomUUID();
        UUID staying = UUID.randomUUID();
        UUID endingLink = link(client, ending);
        UUID stayingLink = link(client, staying, "NUTRITIONIST", null);
        grant(client, ending).andExpect(status().isOk());
        revoke(client, ending).andExpect(status().isOk());
        grant(client, staying).andExpect(status().isOk());

        end(endingLink, client, ending);

        assertThat(history(endingLink)).containsExactly("true CLIENT", "false CLIENT");
        assertThat(history(stayingLink)).containsExactly("true CLIENT");
        list(client).andExpect(jsonPath("$.consents[0].granted").value(true));
    }

    // A renovação é o mesmo vínculo: o aceite continua como o cliente o deixou.
    @Test
    void aRenewalKeepsTheConsent() throws Exception {
        UUID client = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link =
                link(client, professional, "PERSONAL_TRAINER", LocalDate.now().plusDays(3));
        grant(client, professional).andExpect(status().isOk());

        linkEvent("client.link-renewed.v1", EventContract.LINK_RENEWED_V1, """
                {"linkId": "%s", "clientId": "%s", "professionalId": "%s", "professionalType": "personal_trainer",
                 "followUpUntil": "%s", "occurredAt": "%s"}
                """.formatted(
                        link, client, professional, LocalDate.now().plusMonths(2), Instant.now()));

        list(client).andExpect(jsonPath("$.consents[0].granted").value(true));
        assertThat(history(link)).containsExactly("true CLIENT");
    }

    // --- Exportação ---

    @Test
    void theExportBringsOnlyTheClientConsentsAndHistory() throws Exception {
        UUID client = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        UUID link = link(client, professional);
        link(other, professional);
        grant(client, professional).andExpect(status().isOk());
        revoke(client, professional).andExpect(status().isOk());
        grant(other, professional).andExpect(status().isOk());

        mvc.perform(get("/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.exportedAt").isNotEmpty())
                .andExpect(jsonPath("$.consents.length()").value(1))
                .andExpect(jsonPath("$.consents[0].linkId").value(link.toString()))
                .andExpect(jsonPath("$.consents[0].professionalType").value("PERSONAL_TRAINER"))
                .andExpect(jsonPath("$.consents[0].granted").value(false))
                .andExpect(jsonPath("$.consentHistory.length()").value(2))
                .andExpect(jsonPath("$.consentHistory[0].granted").value(true))
                .andExpect(jsonPath("$.consentHistory[0].origin").value("CLIENT"))
                .andExpect(jsonPath("$.consentHistory[1].granted").value(false))
                .andExpect(jsonPath("$.consentHistory[*].linkId").value(everyItem(is(link.toString()))));
    }

    // --- Restrições da V5, por escrita direta no banco ---

    /** Cada restrição do aceite: a chave do vínculo, cada coluna obrigatória e o ligado sem a versão do termo. */
    @Test
    void theConsentTableRejectsADuplicateLinkAndEmptyOrInconsistentColumns() {
        UUID link = UUID.randomUUID();
        String insert = """
                insert into health_consent (link_id, client_id, professional_id, granted, terms_version, changed_at)
                values (%s, %s, %s, %s, %s, %s)
                """;
        String id = "gen_random_uuid()";
        jdbc.sql(insert.formatted(":id", id, id, "true", "'v1'", "now()"))
                .param("id", link)
                .update();
        Map<String, String> rejected = new LinkedHashMap<>();
        rejected.put("health_consent_pkey", insert.formatted(":id", id, id, "false", "null", "now()"));
        rejected.put("\"client_id\"", insert.formatted(id, "null", id, "false", "null", "now()"));
        rejected.put("\"professional_id\"", insert.formatted(id, id, "null", "false", "null", "now()"));
        rejected.put("\"granted\"", insert.formatted(id, id, id, "null", "null", "now()"));
        rejected.put("\"changed_at\"", insert.formatted(id, id, id, "false", "null", "null"));
        rejected.put("ck_health_consent_terms", insert.formatted(id, id, id, "true", "null", "now()"));

        rejected.forEach((expected, sql) -> assertThatThrownBy(
                        () -> jdbc.sql(sql).param("id", link).update())
                .as(expected)
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining(expected));
    }

    /** Cada restrição do histórico: a chave, cada coluna obrigatória, a origem fora da lista e o ligado sem versão. */
    @Test
    void theHistoryTableRejectsADuplicateEntryAndEmptyOrInconsistentColumns() {
        UUID entry = UUID.randomUUID();
        String insert = """
                insert into health_consent_history (id, link_id, client_id, professional_id, granted, terms_version,
                    origin, occurred_at)
                values (%s, %s, %s, %s, %s, %s, %s, %s)
                """;
        String id = "gen_random_uuid()";
        jdbc.sql(insert.formatted(":id", id, id, id, "true", "'v1'", "'CLIENT'", "now()"))
                .param("id", entry)
                .update();
        Map<String, String> rejected = new LinkedHashMap<>();
        rejected.put(
                "health_consent_history_pkey",
                insert.formatted(":id", id, id, id, "false", "null", "'CLIENT'", "now()"));
        rejected.put("\"link_id\"", insert.formatted(id, "null", id, id, "false", "null", "'CLIENT'", "now()"));
        rejected.put("\"client_id\"", insert.formatted(id, id, "null", id, "false", "null", "'CLIENT'", "now()"));
        rejected.put("\"professional_id\"", insert.formatted(id, id, id, "null", "false", "null", "'CLIENT'", "now()"));
        rejected.put("\"granted\"", insert.formatted(id, id, id, id, "null", "null", "'CLIENT'", "now()"));
        rejected.put("\"origin\"", insert.formatted(id, id, id, id, "false", "null", "null", "now()"));
        rejected.put("\"occurred_at\"", insert.formatted(id, id, id, id, "false", "null", "'CLIENT'", "null"));
        rejected.put(
                "ck_health_consent_history_origin",
                insert.formatted(id, id, id, id, "false", "null", "'ADMIN'", "now()"));
        rejected.put(
                "ck_health_consent_history_terms",
                insert.formatted(id, id, id, id, "true", "null", "'CLIENT'", "now()"));

        rejected.forEach((expected, sql) -> assertThatThrownBy(
                        () -> jdbc.sql(sql).param("id", entry).update())
                .as(expected)
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining(expected));
    }
}

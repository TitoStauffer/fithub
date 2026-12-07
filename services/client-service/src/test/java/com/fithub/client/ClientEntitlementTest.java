package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.ClientEntitlements;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionOperations;
import tools.jackson.databind.json.JsonMapper;

/**
 * O direito do cliente (DEV-0233, FR-61): com vínculo ativo dentro do acompanhamento, Plus; sem, grátis. Cada mudança de
 * vínculo grava o {@code DireitoDoClienteAlterado}, e a subida republica o de todos uma vez por versão.
 */
@Import(ClientApiFakes.class)
class ClientEntitlementTest extends ServiceIntegrationTest {

    private static final String ENTITLEMENT = "client.entitlement-changed.v1";

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    @Autowired
    ClientEntitlements clientEntitlements;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    Clock clock;

    /** O dia do relógio do serviço (fixo nos testes, ClientApiFakes), no calendário de São Paulo. */
    private LocalDate today() {
        return LocalDate.now(clock.withZone(ZoneId.of("America/Sao_Paulo")));
    }

    private String client() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    private String professional(ProfessionalType type) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(UUID.fromString(account), type, "Rui", Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    /** Aceita pelo código pessoal do profissional e devolve o id do vínculo. */
    private String link(String client, String professional) throws Exception {
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(professional))
                .query(String.class)
                .single();
        return json.readTree(mvc.perform(post("/links")
                                .header("Authorization", "Bearer conta-" + client)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(("{\"code\": \"%s\", " + AcceptBodies.CONSENT + "}").formatted(code)))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
    }

    private List<String> entitlementEvents(String client) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = :key and payload ->> 'clientId' = :client
                         order by sequence
                        """)
                .param("key", ENTITLEMENT)
                .param("client", client)
                .query(String.class)
                .list();
    }

    private String lastEntitlement(String client) {
        List<String> events = entitlementEvents(client);
        assertThat(events).isNotEmpty();
        String last = events.getLast();
        assertThat(EventContracts.validate(EventContract.CLIENT_ENTITLEMENT_CHANGED_V1, last))
                .isEmpty();
        return last;
    }

    private LocalDate followUpOf(String linkId) {
        return jdbc.sql("select follow_up_until from client_link where id = :id")
                .param("id", UUID.fromString(linkId))
                .query(LocalDate.class)
                .single();
    }

    @Test
    void aClientWithoutAnyLinkIsOnTheFreePlan() throws Exception {
        String client = client();

        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.plan").value("FREE"))
                // Chave ausente, não nula: o contrato declara reason e plusUntil só como opcionais (Code Review do
                // #583).
                .andExpect(jsonPath("$").value(Matchers.not(Matchers.hasKey("reason"))))
                .andExpect(jsonPath("$").value(Matchers.not(Matchers.hasKey("plusUntil"))))
                .andExpect(jsonPath("$.linkedUntil").value(Matchers.nullValue()));
        mvc.perform(get("/clients/me/entitlement")).andExpect(status().isUnauthorized());
    }

    @Test
    void acceptingALinkMakesTheClientPlusByTheContract() throws Exception {
        String client = client();
        String linkId = link(client, professional(ProfessionalType.PERSONAL_TRAINER));

        String event = lastEntitlement(client);
        assertThat((Boolean) JsonPath.read(event, "$.linked")).isTrue();
        assertThat((String) JsonPath.read(event, "$.linkedUntil"))
                .isEqualTo(followUpOf(linkId).toString());
        // O vínculo ativo já leva os 30 dias de Plus depois do fim do acompanhamento: o vencimento não gera evento.
        assertThat((String) JsonPath.read(event, "$.plusUntil"))
                .isEqualTo(plusAfterFollowUp(followUpOf(linkId)).toString());
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("LINKED"))
                .andExpect(jsonPath("$.linkedUntil").value(followUpOf(linkId).toString()))
                .andExpect(jsonPath("$.plusUntil")
                        .value(plusAfterFollowUp(followUpOf(linkId)).toString()));
    }

    /** 30 dias depois do fim do último dia de acompanhamento (meia-noite seguinte em São Paulo). */
    private static Instant plusAfterFollowUp(LocalDate followUpUntil) {
        return followUpUntil
                .plusDays(31)
                .atStartOfDay(ZoneId.of("America/Sao_Paulo"))
                .toInstant();
    }

    // Com personal e nutricionista, o direito segue o vínculo que sobra; sem nenhum, ganha 30 dias de Plus a partir do
    // encerramento (DEV-0236). O encerrado antes do fim do acompanhamento conta do encerramento, não da data.
    @Test
    void endingLinksKeepsThePlusWhileAnotherLinkRemainsAndThenGivesThirtyDaysOfPlus() throws Exception {
        String client = client();
        String personalLink = link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        String nutritionistLink = link(client, professional(ProfessionalType.NUTRITIONIST));
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", today().plusMonths(5))
                .param("id", UUID.fromString(nutritionistLink))
                .update();

        mvc.perform(post("/links/" + personalLink + "/end").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        String afterFirst = lastEntitlement(client);
        assertThat((Boolean) JsonPath.read(afterFirst, "$.linked")).isTrue();
        assertThat((String) JsonPath.read(afterFirst, "$.linkedUntil"))
                .isEqualTo(today().plusMonths(5).toString());

        mvc.perform(post("/links/" + nutritionistLink + "/end").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        String afterLast = lastEntitlement(client);
        assertThat((Boolean) JsonPath.read(afterLast, "$.linked")).isFalse();
        assertThat(afterLast).doesNotContain("linkedUntil");
        Instant plusUntil = clock.instant().plus(ClientEntitlement.PLUS_AFTER_LINK);
        assertThat((String) JsonPath.read(afterLast, "$.plusUntil")).isEqualTo(plusUntil.toString());
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("AFTER_LINK"))
                .andExpect(jsonPath("$.plusUntil").value(plusUntil.toString()));
    }

    // Depois dos 30 dias, o cliente fica no grátis; o vínculo mais tardio entre os que terminaram é o que vale.
    @Test
    void afterTheThirtyDaysOfTheLatestLinkTheClientIsFree() throws Exception {
        String client = client();
        String older = link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        String later = link(client, professional(ProfessionalType.NUTRITIONIST));
        endedAt(older, clock.instant().minus(ClientEntitlement.PLUS_AFTER_LINK).minusSeconds(7200));
        endedAt(later, clock.instant().minus(ClientEntitlement.PLUS_AFTER_LINK).plusSeconds(3600));

        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("AFTER_LINK"))
                .andExpect(jsonPath("$.plusUntil")
                        .value(clock.instant().plusSeconds(3600).toString()));

        endedAt(later, clock.instant().minus(ClientEntitlement.PLUS_AFTER_LINK));
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("FREE"))
                .andExpect(jsonPath("$.reason").doesNotExist())
                .andExpect(jsonPath("$.plusUntil").value(clock.instant().toString()));
    }

    /** Encerra o vínculo direto no banco, no instante dado, pelo cliente. */
    private void endedAt(String linkId, Instant at) {
        jdbc.sql("update client_link set status = 'ENDED', ended_at = :at, ended_by = 'CLIENT' where id = :id")
                .param("at", Timestamp.from(at))
                .param("id", UUID.fromString(linkId))
                .update();
    }

    @Test
    void renewingTheFollowUpPublishesTheNewDate() throws Exception {
        String client = client();
        String personal = professional(ProfessionalType.PERSONAL_TRAINER);
        String linkId = link(client, personal);
        LocalDate renewed = today().plusMonths(6);

        mvc.perform(put("/links/" + linkId + "/follow-up")
                        .header("Authorization", "Bearer personal-" + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"followUpUntil\": \"" + renewed + "\"}"))
                .andExpect(status().isOk());

        assertThat((String) JsonPath.read(lastEntitlement(client), "$.linkedUntil"))
                .isEqualTo(renewed.toString());
    }

    // Vencido o acompanhamento, com o vínculo ainda ativo (nos 30 dias de renovação), o cliente tem os 30 dias de Plus
    // contados do fim do último dia de acompanhamento (DEV-0236), sem esperar o encerramento automático.
    @Test
    void anExpiredFollowUpGivesThirtyDaysOfPlusEvenWithTheLinkStillActive() throws Exception {
        String client = client();
        String linkId = link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", today().minusDays(1))
                .param("id", UUID.fromString(linkId))
                .update();

        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("PLUS"))
                .andExpect(jsonPath("$.reason").value("AFTER_LINK"))
                .andExpect(jsonPath("$.plusUntil")
                        .value(plusAfterFollowUp(today().minusDays(1)).toString()))
                .andExpect(jsonPath("$.linkedUntil").value(today().minusDays(1).toString()));
        // Trinta dias depois do fim do acompanhamento, grátis.
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", today().minusDays(31))
                .param("id", UUID.fromString(linkId))
                .update();
        mvc.perform(get("/clients/me/entitlement").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$.plan").value("FREE"));
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", today().minusDays(1))
                .param("id", UUID.fromString(linkId))
                .update();
        // No evento, o vínculo ativo com o acompanhamento vencido sai como não acompanhado, com a data vencida.
        int next = jdbc.sql("select version from client_entitlement_publication")
                        .query(Integer.class)
                        .single()
                + 1;
        assertThat(clientEntitlements.republishIfBehind(next)).isPositive();
        String republished = lastEntitlement(client);
        assertThat((Boolean) JsonPath.read(republished, "$.linked")).isFalse();
        assertThat((String) JsonPath.read(republished, "$.linkedUntil"))
                .isEqualTo(today().minusDays(1).toString());
    }

    // A subida já publicou a versão atual; subir a versão republica o direito de todos, uma vez.
    @Test
    void raisingThePublicationVersionRepublishesEveryClientOnce() throws Exception {
        String client = client();
        link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        int before = entitlementEvents(client).size();
        int next = jdbc.sql("select version from client_entitlement_publication")
                        .query(Integer.class)
                        .single()
                + 1;

        assertThat(clientEntitlements.republishIfBehind(next - 1)).isZero();
        assertThat(clientEntitlements.republishIfBehind(next)).isPositive();
        assertThat(clientEntitlements.republishIfBehind(next)).isZero();

        assertThat(entitlementEvents(client)).hasSize(before + 1);
        assertThat((Boolean) JsonPath.read(lastEntitlement(client), "$.linked")).isTrue();
    }

    // DEV-0236: o plusUntil sai dos vínculos, então o mesmo encerramento publicado de novo não estende o prazo.
    @Test
    void republishingAnEndedLinkKeepsTheSamePlusUntil() throws Exception {
        String client = client();
        String linkId = link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        mvc.perform(post("/links/" + linkId + "/end").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        String ended = JsonPath.read(lastEntitlement(client), "$.plusUntil");
        int next = jdbc.sql("select version from client_entitlement_publication")
                        .query(Integer.class)
                        .single()
                + 1;

        assertThat(clientEntitlements.republishIfBehind(next)).isPositive();

        assertThat((String) JsonPath.read(lastEntitlement(client), "$.plusUntil"))
                .isEqualTo(ended)
                .isEqualTo(
                        clock.instant().plus(ClientEntitlement.PLUS_AFTER_LINK).toString());
    }

    // Code Review do PR #490: com o direito do cliente travado por outra transação, a mudança de vínculo espera, e só
    // lê o direito depois que a outra confirma.
    @Test
    void aLinkChangeWaitsForAnotherChangeOfTheSameClient() throws Exception {
        String client = client();
        String personal = professional(ProfessionalType.PERSONAL_TRAINER);
        String linkId = link(client, personal);
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))")
                        .param("key", "entitlement:" + client)
                        .query((row, index) -> 1)
                        .single();
                locked.countDown();
                try {
                    release.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<?> ending = pool.submit(() -> {
                mvc.perform(post("/links/" + linkId + "/end").header("Authorization", "Bearer conta-" + client))
                        .andExpect(status().is2xxSuccessful());
                return null;
            });
            Thread.sleep(500);
            assertThat(ending.isDone()).isFalse();

            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            ending.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertThat((Boolean) JsonPath.read(lastEntitlement(client), "$.linked")).isFalse();
    }

    // Code Review do PR #490 (rodada 2): a republicação também espera a trava de uma mudança em curso do cliente.
    @Test
    void theRepublicationWaitsForALinkChangeInProgressOfTheSameClient() throws Exception {
        String client = client();
        link(client, professional(ProfessionalType.PERSONAL_TRAINER));
        int next = jdbc.sql("select version from client_entitlement_publication")
                        .query(Integer.class)
                        .single()
                + 1;
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))")
                        .param("key", "entitlement:" + client)
                        .query((row, index) -> 1)
                        .single();
                locked.countDown();
                try {
                    release.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
            Future<Integer> republication = pool.submit(() -> clientEntitlements.republishIfBehind(next));
            Thread.sleep(500);
            assertThat(republication.isDone()).isFalse();

            release.countDown();
            holder.get(10, TimeUnit.SECONDS);
            assertThat(republication.get(10, TimeUnit.SECONDS)).isPositive();
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
    }

    @Test
    void theDatabaseKeepsASinglePublicationRowWithAPositiveVersion() {
        assertThatThrownBy(() -> jdbc.sql(
                                "insert into client_entitlement_publication (id, version, published_at) values (2, 1, now())")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_entitlement_publication_single");
        assertThatThrownBy(() -> jdbc.sql("update client_entitlement_publication set version = 0")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_entitlement_publication_version");
        // A versão nula passaria pela CHECK e travaria a republicação para sempre (Code Review do PR #490).
        assertThatThrownBy(() -> jdbc.sql("update client_entitlement_publication set version = null")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("version");
        assertThatThrownBy(() -> jdbc.sql("update client_entitlement_publication set published_at = null")
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("published_at");
    }
}

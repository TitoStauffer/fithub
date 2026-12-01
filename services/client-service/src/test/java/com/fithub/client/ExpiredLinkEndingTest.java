package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.EndExpiredLinks;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * Encerramento automático do vínculo vencido e não renovado em 30 dias (DEV-0241, FR-64). O relógio dos testes está em
 * 23/11/2026, 09h de São Paulo.
 */
@Import(ClientApiFakes.class)
class ExpiredLinkEndingTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    /**
     * Vencido bem antes de qualquer vínculo de outras classes no banco compartilhado: a rodada encerra os mais antigos
     * primeiro, no máximo {@code EndExpiredLinks.BATCH}, então o vínculo do teste entra sempre na primeira rodada.
     */
    private static final LocalDate LONG_AGO = TODAY.minusYears(10);

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    @Autowired
    EndExpiredLinks endExpiredLinks;

    @Autowired
    LinkRepository links;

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

    private String personal() {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(account),
                ProfessionalType.PERSONAL_TRAINER,
                "Paulo",
                Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    private ResultActions accept(String client, String personal) throws Exception {
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(personal))
                .query(String.class)
                .single();
        return mvc.perform(post("/links")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\": \"%s\", \"consent\": true, \"termsVersion\": \"v3\"}".formatted(code)));
    }

    /** Vínculo pelo código pessoal com a data do acompanhamento neste dia; devolve o id do vínculo. */
    private String linkUntil(String client, String personal, LocalDate until) throws Exception {
        String linkId = json.readTree(accept(client, personal)
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", until)
                .param("id", UUID.fromString(linkId))
                .update();
        return linkId;
    }

    private String state(String linkId) {
        return jdbc.sql("select status || '|' || coalesce(ended_by, '') from client_link where id = :id")
                .param("id", UUID.fromString(linkId))
                .query(String.class)
                .single();
    }

    private List<String> endedEvents(String linkId) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'client.link-ended.v1' and payload ->> 'linkId' = :linkId
                        """).param("linkId", linkId).query(String.class).list();
    }

    @Test
    void aLinkExpiredForMoreThanThirtyDaysIsEndedByTheSystemWithTheEvent() throws Exception {
        String client = client();
        String personal = personal();
        String linkId = linkUntil(client, personal, LONG_AGO);

        assertThat(endExpiredLinks.run()).isPositive();

        assertThat(state(linkId)).isEqualTo("ENDED|SYSTEM");
        List<String> events = endedEvents(linkId);
        assertThat(events).hasSize(1);
        assertThat(EventContracts.validate(EventContract.LINK_ENDED_V1, events.getFirst()))
                .isEmpty();
        assertThat(events.getFirst())
                .contains("\"endedBy\": \"system\"")
                .contains("\"occurredAt\": \"2026-11-23T12:00:00Z\"");
        mvc.perform(get("/links").header("Authorization", "Bearer conta-" + client))
                .andExpect(jsonPath("$[0].status").value("ENDED"))
                .andExpect(jsonPath("$[0].endedBy").value("SYSTEM"));
        // Com o vínculo encerrado, o cliente aceita um convite novo do mesmo tipo de profissional.
        accept(client, personal()).andExpect(status().isCreated());
    }

    @Test
    void aLinkStillRenewableOrNotExpiredIsNotEnded() throws Exception {
        String lastDay = linkUntil(client(), personal(), TODAY.minusDays(30));
        String active = linkUntil(client(), personal(), TODAY.plusDays(10));

        endExpiredLinks.run();

        assertThat(state(lastDay)).isEqualTo("ACTIVE|");
        assertThat(state(active)).isEqualTo("ACTIVE|");
        assertThat(endedEvents(lastDay)).isEmpty();
    }

    // A consulta da rotina traz só o ativo vencido além do prazo.
    @Test
    void theRoutineFindsOnlyActiveLinksPastTheGracePeriod() throws Exception {
        String past = linkUntil(client(), personal(), TODAY.minusDays(31));
        String lastDay = linkUntil(client(), personal(), TODAY.minusDays(30));
        String personal = personal();
        String endedOld = linkUntil(client(), personal, TODAY.minusDays(60));
        mvc.perform(post("/links/" + endedOld + "/end").header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());

        List<String> found = links.findEndingAutomatically(TODAY, 1000).stream()
                .map(link -> link.id().toString())
                .toList();

        assertThat(found).contains(past).doesNotContain(lastDay, endedOld);
    }

    // Renovado ou encerrado entre a leitura e a gravação: a gravação confere de novo e não encerra.
    @Test
    void theWriteRefusesALinkRenewedOrEndedAfterTheRead() throws Exception {
        String renewedId = linkUntil(client(), personal(), TODAY.minusDays(31));
        String personal = personal();
        String endedId = linkUntil(client(), personal, TODAY.minusDays(31));
        Link renewedRead = links.findById(UUID.fromString(renewedId)).orElseThrow();
        Link endedRead = links.findById(UUID.fromString(endedId)).orElseThrow();
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", TODAY.plusMonths(1))
                .param("id", UUID.fromString(renewedId))
                .update();
        mvc.perform(post("/links/" + endedId + "/end").header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());

        assertThat(links.endAutomatically(renewedRead.end(Link.Party.SYSTEM, Instant.now()), TODAY))
                .isFalse();
        assertThat(links.endAutomatically(endedRead.end(Link.Party.SYSTEM, Instant.now()), TODAY))
                .isFalse();
        assertThat(state(renewedId)).isEqualTo("ACTIVE|");
        assertThat(state(endedId)).isEqualTo("ENDED|PROFESSIONAL");
    }

    @Test
    void runningAgainOrInParallelPublishesTheEndingOnce() throws Exception {
        String linkId = linkUntil(client(), personal(), LONG_AGO.minusDays(1));

        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<Integer>> runs =
                    List.of(endExpiredLinks::run, endExpiredLinks::run, endExpiredLinks::run, endExpiredLinks::run);
            for (Future<Integer> run : pool.invokeAll(runs)) {
                run.get();
            }
        } finally {
            pool.shutdown();
        }
        endExpiredLinks.run();

        assertThat(state(linkId)).isEqualTo("ENDED|SYSTEM");
        assertThat(endedEvents(linkId)).hasSize(1);
    }

    @Test
    void theDatabaseAcceptsOnlyTheKnownEndingParties() throws Exception {
        String linkId = linkUntil(client(), personal(), TODAY.plusDays(10));
        String update = "update client_link set status = 'ENDED', ended_at = now(), ended_by = :by where id = :id";
        assertThatThrownBy(() -> jdbc.sql(update)
                        .param("by", "ROBOT")
                        .param("id", UUID.fromString(linkId))
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_client_link_ended_by");
    }
}

package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.AcceptInvitation;
import com.fithub.client.application.ManageInvitations;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.profile.ClientEvents;
import com.fithub.client.domain.profile.ClientProfileRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionOperations;
import tools.jackson.databind.json.JsonMapper;

/**
 * Troca de profissional em um passo (DEV-0227): sem a confirmação, o aceite responde com o nome do profissional atual;
 * com ela, o vínculo atual é encerrado e o novo criado na mesma transação, e o anterior perde o acesso na hora (BR-05).
 */
@Import(ClientApiFakes.class)
class LinkSwitchTest extends ServiceIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    RecordProfessional recordProfessional;

    @Autowired
    InvitationRepository invitations;

    @Autowired
    ProfessionalDirectory professionals;

    @Autowired
    ClientProfileRepository profiles;

    @Autowired
    LinkRepository links;

    @Autowired
    LinkEvents events;

    @Autowired
    ClientEvents clientEvents;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    Clock clock;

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

    private String personal(String name) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(account),
                ProfessionalType.PERSONAL_TRAINER,
                name,
                Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    private String code(String professional) {
        return jdbc.sql("select invite_code from professional where id = :id")
                .param("id", UUID.fromString(professional))
                .query(String.class)
                .single();
    }

    private ResultActions accept(String client, String target, boolean replace) throws Exception {
        return mvc.perform(post("/links")
                .header("Authorization", "Bearer conta-" + client)
                .contentType(MediaType.APPLICATION_JSON)
                .content(("{%s, " + AcceptBodies.CONSENT + "%s}")
                        .formatted(target, replace ? ", \"replaceCurrent\": true" : "")));
    }

    private ResultActions acceptCode(String client, String professional, boolean replace) throws Exception {
        return accept(client, "\"code\": \"%s\"".formatted(code(professional)), replace);
    }

    private String linkOf(String client, String professional) throws Exception {
        return json.readTree(acceptCode(client, professional, false)
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
    }

    private String state(String linkId) {
        return jdbc.sql("select status || '|' || coalesce(ended_by, '') from client_link where id = :id")
                .param("id", UUID.fromString(linkId))
                .query(String.class)
                .single();
    }

    private int activeLinks(String client) {
        return jdbc.sql("select count(*) from client_link where client_id = :c and status = 'ACTIVE'")
                .param("c", UUID.fromString(client))
                .query(Integer.class)
                .single();
    }

    /** Eventos de vínculo do cliente no outbox, na ordem em que foram gravados: routing key e id do vínculo. */
    private List<String> linkEvents(String client) {
        return jdbc.sql("""
                        select routing_key || '|' || (payload ->> 'linkId') from fithub_outbox_event
                         where routing_key in ('client.link-activated.v1', 'client.link-ended.v1')
                           and payload ->> 'clientId' = :client
                         order by sequence
                        """).param("client", client).query(String.class).list();
    }

    private ResultActions readProfile(String professional, String client) throws Exception {
        return mvc.perform(get("/professionals/me/clients/" + client + "/profile")
                .header("Authorization", "Bearer personal-" + professional));
    }

    @Test
    void withoutTheConfirmationTheAcceptanceAnswersWithTheCurrentProfessionalName() throws Exception {
        String client = client();
        String current = linkOf(client, personal("Paula"));

        acceptCode(client, personal("Rui"), false)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Vínculo não permitido"))
                .andExpect(jsonPath("$.reason").value("CURRENT_LINK_EXISTS"))
                .andExpect(jsonPath("$.currentProfessionalName").value("Paula"))
                .andExpect(jsonPath("$.detail")
                        .value("Você já tem um personal ativo. Encerre o vínculo atual antes de aceitar outro."));

        assertThat(state(current)).isEqualTo("ACTIVE|");
        assertThat(activeLinks(client)).isEqualTo(1);
    }

    @Test
    void withTheConfirmationTheCurrentLinkEndsAndTheNewOneStartsInOneStep() throws Exception {
        String client = client();
        String paula = personal("Paula");
        String current = linkOf(client, paula);
        String rui = personal("Rui");

        String created = json.readTree(acceptCode(client, rui, true)
                        .andExpect(status().isCreated())
                        .andExpect(jsonPath("$.professionalName").value("Rui"))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();

        assertThat(state(current)).isEqualTo("ENDED|CLIENT");
        assertThat(state(created)).isEqualTo("ACTIVE|");
        assertThat(activeLinks(client)).isEqualTo(1);
        // O encerramento do atual sai antes da ativação do novo.
        assertThat(linkEvents(client))
                .containsExactly(
                        "client.link-activated.v1|" + current,
                        "client.link-ended.v1|" + current,
                        "client.link-activated.v1|" + created);
        String ended = jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'client.link-ended.v1' and payload ->> 'linkId' = :id
                        """).param("id", current).query(String.class).single();
        assertThat(EventContracts.validate(EventContract.LINK_ENDED_V1, ended)).isEmpty();
        assertThat(ended).contains("\"endedBy\": \"client\"");
        // A anterior perde o acesso na hora; o novo vê o cliente.
        readProfile(paula, client).andExpect(status().isNotFound());
        readProfile(rui, client).andExpect(status().isOk());
    }

    @Test
    void theSameProfessionalIsRefusedEvenWithTheConfirmation() throws Exception {
        String client = client();
        String paula = personal("Paula");
        String current = linkOf(client, paula);

        acceptCode(client, paula, true)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Você já está vinculado a este profissional."))
                .andExpect(jsonPath("$.reason").value("LINK_NOT_ALLOWED"))
                .andExpect(jsonPath("$.currentProfessionalName").doesNotExist());

        assertThat(state(current)).isEqualTo("ACTIVE|");
        assertThat(linkEvents(client)).hasSize(1);
    }

    @Test
    void theConfirmationWithoutACurrentLinkIsAnOrdinaryAcceptance() throws Exception {
        String client = client();

        acceptCode(client, personal("Rui"), true).andExpect(status().isCreated());

        assertThat(activeLinks(client)).isEqualTo(1);
        assertThat(linkEvents(client)).hasSize(1);
    }

    // O convite é válido na leitura, mas outro aceite o usa entre a leitura e a gravação: o markAccepted recusa
    // depois de o vínculo atual já ter sido encerrado na transação. Tudo volta, inclusive o encerramento e o
    // VinculoEncerrado, e o cliente continua com o vínculo atual.
    @Test
    void aFailureInTheMiddleKeepsTheCurrentLink() throws Exception {
        String client = client();
        String current = linkOf(client, personal("Paula"));
        String rui = personal("Rui");
        String invitation = json.readTree(mvc.perform(post("/invitations")
                                .header("Authorization", "Bearer personal-" + rui)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{}"))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("code")
                .asString();
        InvitationRepository usedInTheMeantime = (InvitationRepository) Proxy.newProxyInstance(
                InvitationRepository.class.getClassLoader(),
                new Class<?>[] {InvitationRepository.class},
                (proxy, method, args) ->
                        method.getName().equals("markAccepted") ? Boolean.FALSE : invoke(method, invitations, args));
        AcceptInvitation acceptInvitation = new AcceptInvitation(
                usedInTheMeantime, professionals, profiles, links, events, clientEvents, transaction, clock);

        assertThatThrownBy(() -> acceptInvitation.accept(new AcceptInvitation.Command(
                        client, null, invitation, true, ConsentTerms.CURRENT_VERSION, true, true)))
                .isInstanceOf(ManageInvitations.GoneException.class);

        assertThat(state(current)).isEqualTo("ACTIVE|");
        assertThat(activeLinks(client)).isEqualTo(1);
        assertThat(linkEvents(client)).hasSize(1);
    }

    private static Object invoke(Method method, Object target, Object[] args) throws Throwable {
        try {
            return method.invoke(target, args);
        } catch (InvocationTargetException e) {
            throw e.getCause();
        }
    }

    @Test
    void twoSimultaneousSwitchesLeaveOneActiveLinkOfTheType() throws Exception {
        String client = client();
        linkOf(client, personal("Paula"));
        String rui = personal("Rui");
        String beto = personal("Beto");

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            List<Callable<Integer>> both = List.of(
                    () -> acceptCode(client, rui, true)
                            .andReturn()
                            .getResponse()
                            .getStatus(),
                    () -> acceptCode(client, beto, true)
                            .andReturn()
                            .getResponse()
                            .getStatus());
            pool.invokeAll(both);
        } finally {
            pool.shutdown();
        }

        assertThat(activeLinks(client)).isEqualTo(1);
    }
}

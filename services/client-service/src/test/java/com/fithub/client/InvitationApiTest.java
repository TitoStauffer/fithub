package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.AcceptInvitation;
import com.fithub.client.application.ManageInvitations;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.invitation.InvitationRepository;
import com.fithub.client.domain.invitation.InviteSecrets;
import com.fithub.client.domain.link.ConsentTerms;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.client.domain.professional.ProfessionalDirectory;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.client.domain.profile.ClientEvents;
import com.fithub.client.domain.profile.ClientProfileRepository;
import com.fithub.testing.service.ServiceIntegrationTest;
import com.jayway.jsonpath.JsonPath;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.support.TransactionOperations;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Convites ponta a ponta (DEV-0035): papel, e-mail pelo SMTP de teste, validade, uso único e código pessoal. O reenvio
 * pelo admin (DEV-0364) fica aqui também, para usar o mesmo SMTP de teste sem outro contexto do Spring.
 */
@Import(ClientApiFakes.class)
@ExtendWith(OutputCaptureExtension.class)
class InvitationApiTest extends ServiceIntegrationTest {

    /** SMTP de teste: o mesmo Mailpit do compose de desenvolvimento. */
    static final GenericContainer<?> MAILPIT = new GenericContainer<>("axllent/mailpit:v1.34.0")
            .withExposedPorts(1025, 8025)
            .waitingFor(Wait.forListeningPorts(1025, 8025));

    static {
        MAILPIT.start();
    }

    @DynamicPropertySource
    static void mail(DynamicPropertyRegistry registry) {
        registry.add("spring.mail.host", MAILPIT::getHost);
        registry.add("spring.mail.port", () -> MAILPIT.getMappedPort(1025));
    }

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
    LinkEvents linkEvents;

    @Autowired
    ClientEvents clientEvents;

    @Autowired
    TransactionOperations transaction;

    @Autowired
    Clock clock;

    /** Conta de profissional já na projeção (o ProfissionalCadastrado chegou). */
    private String personal(String name) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(account),
                ProfessionalType.PERSONAL_TRAINER,
                name,
                Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    private ResultActions create(String token, String body) throws Exception {
        return mvc.perform(post("/invitations")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private JsonNode created(String account, String body) throws Exception {
        String response = create("personal-" + account, body)
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return json.readTree(response);
    }

    private ResultActions lookup(String body) throws Exception {
        return mvc.perform(post("/invitations/lookup")
                .header("Authorization", "Bearer conta-" + UUID.randomUUID())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    /** A consulta da tela de entrada, sem login (DEV-0229). */
    private ResultActions publicLookup(String body) throws Exception {
        return mvc.perform(post("/invitations/public-lookup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private static String tokenOf(JsonNode invitation) {
        String link = invitation.get("link").asString();
        return link.substring(link.lastIndexOf('/') + 1);
    }

    private JsonNode mailTo(String address) throws Exception {
        HttpClient http = HttpClient.newHttpClient();
        String api = "http://%s:%d/api/v1/".formatted(MAILPIT.getHost(), MAILPIT.getMappedPort(8025));
        long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
        while (System.nanoTime() < deadline) {
            JsonNode messages = json.readTree(http.send(
                            HttpRequest.newBuilder(URI.create(api + "messages")).build(),
                            HttpResponse.BodyHandlers.ofString())
                    .body());
            for (JsonNode message : messages.get("messages")) {
                if (message.get("To").get(0).get("Address").asString().equals(address)) {
                    return json.readTree(http.send(
                                    HttpRequest.newBuilder(URI.create(api + "message/"
                                                    + message.get("ID").asString()))
                                            .build(),
                                    HttpResponse.BodyHandlers.ofString())
                            .body());
                }
            }
            Thread.sleep(200);
        }
        throw new AssertionError("e-mail não chegou ao SMTP de teste");
    }

    @Test
    void withoutTheProfessionalRoleDoesNotCreateInvitationNorSeeTheCode() throws Exception {
        String account = personal("Paula Personal");

        create("conta-" + account, "{}").andExpect(status().isForbidden());
        mvc.perform(get("/invitations").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isForbidden());
        mvc.perform(get("/professionals/me/invite-code").header("Authorization", "Bearer conta-" + account))
                .andExpect(status().isForbidden());
        mvc.perform(post("/invitations").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aProfessionalNotYetInTheProjectionGets409() throws Exception {
        String account = UUID.randomUUID().toString();
        create("personal-" + account, "{}")
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.title").value("Cadastro em processamento"))
                .andExpect(jsonPath("$.reason").value("PROFESSIONAL_NOT_READY"));
        mvc.perform(get("/professionals/me/invite-code").header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Cadastro em processamento"))
                .andExpect(jsonPath("$.reason").value("PROFESSIONAL_NOT_READY"));
    }

    @Test
    void anInvitationWithEmailSendsLinkAndCodeWithoutClientDataBeyondTheAddress() throws Exception {
        String account = personal("Paula Personal");
        String address = "cliente-" + UUID.randomUUID() + "@exemplo.com";

        JsonNode invitation = created(account, "{\"email\": \"%s\"}".formatted(address));

        assertThat(invitation.get("emailSent").asBoolean()).isTrue();
        assertThat(invitation.get("expiresAt").asString()).isEqualTo("2026-11-30T12:00:00Z");
        JsonNode mail = mailTo(address);
        String text = mail.get("Text").asString();
        assertThat(mail.get("Subject").asString()).isEqualTo("Paula Personal convidou você para o FitHub");
        assertThat(text)
                .contains(invitation.get("link").asString())
                .contains(invitation.get("code").asString())
                .contains("30/11/2026")
                .doesNotContain(address);
    }

    @Test
    void anInvitationWithoutEmailReturnsLinkAndCodeToShare() throws Exception {
        String account = personal("Paula Personal");

        JsonNode invitation = created(account, "{}");

        assertThat(invitation.get("emailSent").asBoolean()).isFalse();
        assertThat(invitation.get("email").isNull()).isTrue();
        assertThat(invitation.get("link").asString()).startsWith("fithub://convite/");
        assertThat(invitation.get("code").asString()).matches("[A-HJ-NP-Z2-9]{8}");
    }

    @Test
    void theDatabaseStoresOnlyTheHashOfTheTokenAndOfTheCode() throws Exception {
        String account = personal("Paula Personal");
        JsonNode invitation = created(account, "{}");

        String stored = jdbc.sql("select token_hash || ':' || code_hash from invitation where id = :id")
                .param("id", UUID.fromString(invitation.get("id").asString()))
                .query(String.class)
                .single();

        assertThat(stored)
                .doesNotContain(tokenOf(invitation))
                .doesNotContain(invitation.get("code").asString())
                .matches("[0-9a-f]{64}:[0-9a-f]{64}");
    }

    @Test
    void anInvalidEmailReturnsWithTheField() throws Exception {
        create("personal-" + personal("Paula Personal"), "{\"email\": \"sem-arroba\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("email"));
    }

    @Test
    void lookupByLinkOrByCodeShowsWhoInvitesAndWhatWillBeShared() throws Exception {
        JsonNode invitation = created(personal("Paula Personal"), "{}");
        String code = invitation.get("code").asString();

        lookup("{\"token\": \"%s\"}".formatted(tokenOf(invitation)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("INVITATION"))
                .andExpect(jsonPath("$.professionalName").value("Paula Personal"))
                .andExpect(jsonPath("$.professionalType").value("PERSONAL_TRAINER"))
                .andExpect(jsonPath("$.sharedData.length()").value(4))
                .andExpect(jsonPath("$.expiresAt").value("2026-11-30T12:00:00Z"));
        // Digitado em minúsculas e com hífen.
        lookup("{\"code\": \"%s-%s\"}".formatted(code.substring(0, 4).toLowerCase(), code.substring(4)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.professionalName").value("Paula Personal"));
        lookup("{\"token\": \"nao-existe\"}").andExpect(status().isNotFound());
        lookup("{\"code\": \"ZZZZ9999\"}").andExpect(status().isNotFound());
    }

    @Test
    void thePublicLookupShowsOnlyWhoInvitesAndTheInvitationEmailWithoutLogin() throws Exception {
        String account = personal("Paula Personal");
        JsonNode byEmail = created(account, "{\"email\": \"convidada@example.com\"}");
        JsonNode shared = created(account, "{}");

        publicLookup("{\"token\": \"%s\"}".formatted(tokenOf(byEmail)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.professionalName").value("Paula Personal"))
                .andExpect(jsonPath("$.professionalType").value("PERSONAL_TRAINER"))
                .andExpect(jsonPath("$.email").value("convidada@example.com"))
                .andExpect(jsonPath("$.kind").doesNotExist())
                .andExpect(jsonPath("$.sharedData").doesNotExist())
                .andExpect(jsonPath("$.followUpMonths").doesNotExist())
                .andExpect(jsonPath("$.expiresAt").doesNotExist())
                .andExpect(jsonPath("$.termsText").doesNotExist())
                .andExpect(jsonPath("$.professionalRegistrationVerified").doesNotExist());
        publicLookup("{\"token\": \"%s\"}".formatted(tokenOf(shared)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").isEmpty());
    }

    /** O código é curto: sem login, só o token do link encontra o convite (DEV-0229). */
    @Test
    void thePublicLookupRefusesTheCodeAndKeepsTheOtherRoutesBehindLogin() throws Exception {
        JsonNode invitation = created(personal("Paula Personal"), "{}");
        String code = invitation.get("code").asString();

        publicLookup("{\"code\": \"%s\"}".formatted(code)).andExpect(status().isNotFound());
        publicLookup("{\"token\": \"%s\"}".formatted(code)).andExpect(status().isNotFound());
        publicLookup("{\"token\": \"nao-existe\"}").andExpect(status().isNotFound());
        mvc.perform(post("/invitations/lookup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"%s\"}".formatted(tokenOf(invitation))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void thePublicLookupOfAnExpiredOrUsedInvitationIsGone() throws Exception {
        String account = personal("Paula Personal");
        JsonNode expired = created(account, "{}");
        JsonNode accepted = created(account, "{}");
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-01T12:00:00Z',
                               expires_at = timestamptz '2026-11-08T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(expired.get("id").asString())).update();
        jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                .param("id", UUID.fromString(accepted.get("id").asString()))
                .update();

        publicLookup("{\"token\": \"%s\"}".formatted(tokenOf(expired))).andExpect(status().isGone());
        publicLookup("{\"token\": \"%s\"}".formatted(tokenOf(accepted))).andExpect(status().isGone());
    }

    @Test
    void anExpiredOrAlreadyAcceptedInvitationReturns410() throws Exception {
        String account = personal("Paula Personal");
        JsonNode expired = created(account, "{}");
        JsonNode accepted = created(account, "{}");
        // Criado há 22 dias: venceu em 08/11 (o relógio do teste é 23/11/2026).
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-01T12:00:00Z',
                               expires_at = timestamptz '2026-11-08T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(expired.get("id").asString())).update();
        jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                .param("id", UUID.fromString(accepted.get("id").asString()))
                .update();

        lookup("{\"token\": \"%s\"}".formatted(tokenOf(expired)))
                .andExpect(status().isGone())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.title").value("Convite sem validade"))
                .andExpect(jsonPath("$.reason").value("INVITATION_EXPIRED"));
        lookup("{\"code\": \"%s\"}".formatted(accepted.get("code").asString())).andExpect(status().isGone());
    }

    @Test
    void aProfessionalListsAndCancelsOwnInvitationsAndDoesNotTouchOthers() throws Exception {
        String account = personal("Paula Personal");
        String other = personal("Pedro Personal");
        JsonNode first = created(account, "{\"email\": \"a-%s@exemplo.com\"}".formatted(UUID.randomUUID()));
        JsonNode second = created(account, "{}");
        created(other, "{}");

        mvc.perform(get("/invitations").header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].state").value("PENDING"));

        String secondId = second.get("id").asString();
        mvc.perform(delete("/invitations/" + secondId).header("Authorization", "Bearer personal-" + other))
                .andExpect(status().isNotFound());
        mvc.perform(delete("/invitations/" + secondId).header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/invitations/" + secondId).header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isNoContent());

        lookup("{\"token\": \"%s\"}".formatted(tokenOf(second))).andExpect(status().isGone());
        lookup("{\"token\": \"%s\"}".formatted(tokenOf(first))).andExpect(status().isOk());
        mvc.perform(get("/invitations").header("Authorization", "Bearer personal-" + account))
                .andExpect(
                        jsonPath("$[?(@.id == '%s')].state".formatted(secondId)).value("CANCELLED"));
    }

    @Test
    void anAcceptedInvitationCannotBeCanceled() throws Exception {
        String account = personal("Paula Personal");
        JsonNode invitation = created(account, "{}");
        jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                .param("id", UUID.fromString(invitation.get("id").asString()))
                .update();

        mvc.perform(delete("/invitations/" + invitation.get("id").asString())
                        .header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.title").value("Convite já aceito"))
                .andExpect(jsonPath("$.reason").value("INVITATION_ALREADY_ACCEPTED"));
    }

    @Test
    void aProfessionalViewsAndChangesThePersonalCodeAndTheOldOneStopsWorking() throws Exception {
        String account = personal("Paula Personal");

        String code = json.readTree(mvc.perform(get("/professionals/me/invite-code")
                                .header("Authorization", "Bearer personal-" + account))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("code")
                .asString();
        lookup("{\"code\": \"%s\"}".formatted(code))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.kind").value("PROFESSIONAL_CODE"))
                .andExpect(jsonPath("$.professionalName").value("Paula Personal"))
                .andExpect(jsonPath("$.expiresAt").doesNotExist());

        String rotated = json.readTree(mvc.perform(post("/professionals/me/invite-code")
                                .header("Authorization", "Bearer personal-" + account))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("code")
                .asString();

        assertThat(rotated).isNotEqualTo(code).matches("[A-HJ-NP-Z2-9]{8}");
        lookup("{\"code\": \"%s\"}".formatted(code)).andExpect(status().isNotFound());
        lookup("{\"code\": \"%s\"}".formatted(rotated)).andExpect(status().isOk());
    }

    @Test
    void tokenAndCodeNeverAppearInTheLog(CapturedOutput output) throws Exception {
        String account = personal("Paula Personal");
        JsonNode invitation = created(account, "{\"email\": \"log-%s@exemplo.com\"}".formatted(UUID.randomUUID()));
        lookup("{\"token\": \"%s\"}".formatted(tokenOf(invitation))).andExpect(status().isOk());
        lookup("{\"code\": \"%s\"}".formatted(invitation.get("code").asString()))
                .andExpect(status().isOk());

        assertThat(output.getAll())
                .doesNotContain(tokenOf(invitation))
                .doesNotContain(invitation.get("code").asString());
    }

    // --- Reenvio pelo admin (DEV-0364) ---

    private final String admin = UUID.randomUUID().toString();

    private ResultActions resend(String token, String professional, String invitation, String body) throws Exception {
        return mvc.perform(post("/admin/accounts/" + professional + "/invitations/" + invitation + "/resend")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions resendByAdmin(String professional, String invitation, String reason) throws Exception {
        return resend("admin-" + admin, professional, invitation, "{\"reason\": \"%s\"}".formatted(reason));
    }

    /** Os hashes e a validade gravados: o que o reenvio troca. */
    private String secrets(String invitation) {
        return jdbc.sql("select token_hash || ':' || code_hash || ':' || expires_at from invitation where id = :id")
                .param("id", UUID.fromString(invitation))
                .query(String.class)
                .single();
    }

    private String statusOf(String invitation) {
        return jdbc.sql("select status from invitation where id = :id")
                .param("id", UUID.fromString(invitation))
                .query(String.class)
                .single();
    }

    /** Os reenvios auditados do profissional: o admin, o valor anterior e o novo. */
    private List<List<String>> resendAudits(String professional) {
        return jdbc.sql("""
                        select admin_id, previous_value, new_value from admin_action_log
                         where action = 'INVITATION_RESENT' and target_id = :target
                        """)
                .param("target", UUID.fromString(professional))
                .query((row, index) -> List.of(row.getString(1), row.getString(2), row.getString(3)))
                .list();
    }

    private JsonNode search(String address) throws Exception {
        String api = "http://%s:%d/api/v1/search?query=".formatted(MAILPIT.getHost(), MAILPIT.getMappedPort(8025));
        String query = URLEncoder.encode("to:\"" + address + "\"", StandardCharsets.UTF_8);
        return json.readTree(HttpClient.newHttpClient()
                .send(HttpRequest.newBuilder(URI.create(api + query)).build(), HttpResponse.BodyHandlers.ofString())
                .body());
    }

    /**
     * Quantos e-mails chegaram ao endereço. Espera o SMTP de teste indexar até {@code expected} e mais um pouco, para um
     * e-mail a mais também ter tempo de aparecer.
     */
    private int mailsTo(String address, int expected) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        int count = search(address).get("messages_count").asInt();
        while (count < expected && System.nanoTime() < deadline) {
            Thread.sleep(200);
            count = search(address).get("messages_count").asInt();
        }
        Thread.sleep(500);
        return search(address).get("messages_count").asInt();
    }

    /** O texto do e-mail mais recente para o endereço. */
    private String lastMailTextTo(String address) throws Exception {
        String id = search(address).get("messages").get(0).get("ID").asString();
        String api = "http://%s:%d/api/v1/message/%s".formatted(MAILPIT.getHost(), MAILPIT.getMappedPort(8025), id);
        return json.readTree(HttpClient.newHttpClient()
                        .send(HttpRequest.newBuilder(URI.create(api)).build(), HttpResponse.BodyHandlers.ofString())
                        .body())
                .get("Text")
                .asString();
    }

    private static String firstGroup(String regex, String text) {
        Matcher matcher = Pattern.compile(regex).matcher(text);
        assertThat(matcher.find()).as(regex).isTrue();
        return matcher.group(1);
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

    private static Object invoke(Method method, Object target, Object[] args) throws Throwable {
        try {
            return method.invoke(target, args);
        } catch (InvocationTargetException e) {
            throw e.getCause();
        }
    }

    @Test
    void anAdminResendsThePendingInvitationWithNewSecretsAndANewValidity() throws Exception {
        String account = personal("Paula Personal");
        String address = "reenvio-" + UUID.randomUUID() + "@exemplo.com";
        JsonNode invitation = created(account, "{\"email\": \"%s\", \"followUpMonths\": 6}".formatted(address));
        String id = invitation.get("id").asString();
        // Criado há 6 dias: vence amanhã (o relógio do teste é 23/11/2026).
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-17T12:00:00Z',
                               expires_at = timestamptz '2026-11-24T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(id)).update();
        assertThat(mailsTo(address, 1)).isEqualTo(1);

        String resent = resendByAdmin(account, id, "  O cliente não recebeu  ")
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat((Boolean) JsonPath.read(resent, "$.emailSent")).isTrue();
        assertThat((Map<String, Object>) JsonPath.read(resent, "$.invitation"))
                .containsOnlyKeys("id", "email", "createdAt", "expiresAt")
                .containsEntry("id", id)
                .containsEntry("email", address)
                .containsEntry("createdAt", "2026-11-17T12:00:00Z")
                .containsEntry("expiresAt", "2026-11-30T12:00:00Z");
        // O mesmo convite: nenhum outro foi criado.
        assertThat(jdbc.sql("select count(*) from invitation where professional_id = :professional")
                        .param("professional", UUID.fromString(account))
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
        // O e-mail saiu de novo, com o link e o código novos e a validade nova.
        assertThat(mailsTo(address, 2)).isEqualTo(2);
        String text = lastMailTextTo(address);
        String token = firstGroup("fithub://convite/([A-Za-z0-9_-]+)", text);
        String code = firstGroup("código no app: ([A-Z2-9]{8})", text);
        assertThat(token).isNotEqualTo(tokenOf(invitation));
        assertThat(code).isNotEqualTo(invitation.get("code").asString());
        assertThat(text).contains("30/11/2026");
        // O banco guarda só o hash dos segredos novos.
        assertThat(secrets(id)).startsWith(InviteSecrets.hash(token) + ":" + InviteSecrets.hash(code) + ":");
        // O link e o código novos valem, com a mesma duração do acompanhamento; os antigos não.
        lookup("{\"token\": \"%s\"}".formatted(token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expiresAt").value("2026-11-30T12:00:00Z"))
                .andExpect(jsonPath("$.followUpMonths").value(6));
        lookup("{\"code\": \"%s\"}".formatted(code)).andExpect(status().isOk());
        lookup("{\"token\": \"%s\"}".formatted(tokenOf(invitation))).andExpect(status().isNotFound());
        lookup("{\"code\": \"%s\"}".formatted(invitation.get("code").asString()))
                .andExpect(status().isNotFound());
        // Auditado com o motivo sem os espaços das pontas e sem o e-mail do convidado.
        assertThat(resendAudits(account))
                .containsExactly(List.of(
                        admin,
                        "invitation=" + id + ";expiresAt=2026-11-24T12:00:00Z",
                        "invitation=" + id + ";expiresAt=2026-11-30T12:00:00Z;reason=O cliente não recebeu"));
    }

    @Test
    void theOldLinkIsRefusedAsAnInvalidTokenAfterTheResend() throws Exception {
        String account = personal("Paula Personal");
        JsonNode invitation = created(account, "{\"email\": \"antigo-%s@exemplo.com\"}".formatted(UUID.randomUUID()));
        String id = invitation.get("id").asString();
        resendByAdmin(account, id, "Não recebeu").andExpect(status().isOk());
        String client = client();

        for (String target : List.of(
                "\"token\": \"%s\"".formatted(tokenOf(invitation)),
                "\"code\": \"%s\"".formatted(invitation.get("code").asString()))) {
            mvc.perform(post("/links")
                            .header("Authorization", "Bearer conta-" + client)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{%s, %s}".formatted(target, AcceptBodies.CONSENT)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.title").value("Convite não encontrado"));
        }

        assertThat(statusOf(id)).isEqualTo("PENDING");
    }

    // O aceite leu o convite pelo link antes do reenvio e grava depois dele: o markAccepted confere o token lido, e o
    // link trocado não vale mais. Sem isso, o convite seria aceito pelo link que o admin acabou de invalidar.
    @Test
    void anAcceptanceThatReadTheLinkBeforeTheResendIsRefused() throws Exception {
        String account = personal("Paula Personal");
        JsonNode invitation = created(account, "{\"email\": \"corrida-%s@exemplo.com\"}".formatted(UUID.randomUUID()));
        String id = invitation.get("id").asString();
        String client = client();
        InvitationRepository resentInTheMeantime = (InvitationRepository) Proxy.newProxyInstance(
                InvitationRepository.class.getClassLoader(),
                new Class<?>[] {InvitationRepository.class},
                (proxy, method, args) -> {
                    Object result = invoke(method, invitations, args);
                    if (method.getName().equals("findByTokenHash")) {
                        resendByAdmin(account, id, "Não recebeu").andExpect(status().isOk());
                    }
                    return result;
                });
        AcceptInvitation acceptInvitation = new AcceptInvitation(
                resentInTheMeantime, professionals, profiles, links, linkEvents, clientEvents, transaction, clock);

        assertThatThrownBy(() -> acceptInvitation.accept(new AcceptInvitation.Command(
                        client, tokenOf(invitation), null, true, ConsentTerms.CURRENT_VERSION, false, true)))
                .isInstanceOf(ManageInvitations.GoneException.class);

        assertThat(statusOf(id)).isEqualTo("PENDING");
        assertThat(jdbc.sql("select count(*) from client_link where client_id = :client")
                        .param("client", UUID.fromString(client))
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    // Um aceite em curso já travou o convite: o reenvio espera o commit e, relendo depois da trava, recusa o convite
    // aceito, sem trocar o segredo nem mandar e-mail.
    @Test
    void aResendWaitsForAnAcceptanceInProgressAndRefusesTheAcceptedInvitation() throws Exception {
        String account = personal("Paula Personal");
        String address = "espera-" + UUID.randomUUID() + "@exemplo.com";
        String id = created(account, "{\"email\": \"%s\"}".formatted(address))
                .get("id")
                .asString();
        String before = secrets(id);
        CountDownLatch locked = new CountDownLatch(1);
        ExecutorService pool = Executors.newSingleThreadExecutor();
        try {
            Future<?> acceptance = pool.submit(() -> transaction.executeWithoutResult(status -> {
                jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                        .param("id", UUID.fromString(id))
                        .update();
                locked.countDown();
                try {
                    Thread.sleep(1000);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();

            resendByAdmin(account, id, "Não recebeu")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.reason").value("INVITATION_NOT_PENDING"));
            acceptance.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        assertThat(secrets(id)).isEqualTo(before);
        assertThat(mailsTo(address, 1)).isEqualTo(1);
        assertThat(resendAudits(account)).isEmpty();
    }

    @Test
    void anInvitationThatIsNoLongerPendingIsNotResentAndNoEmailLeaves() throws Exception {
        String account = personal("Paula Personal");
        String acceptedAddress = "aceito-" + UUID.randomUUID() + "@exemplo.com";
        String cancelledAddress = "cancelado-" + UUID.randomUUID() + "@exemplo.com";
        String expiredAddress = "vencido-" + UUID.randomUUID() + "@exemplo.com";
        String accepted = created(account, "{\"email\": \"%s\"}".formatted(acceptedAddress))
                .get("id")
                .asString();
        String cancelled = created(account, "{\"email\": \"%s\"}".formatted(cancelledAddress))
                .get("id")
                .asString();
        String expired = created(account, "{\"email\": \"%s\"}".formatted(expiredAddress))
                .get("id")
                .asString();
        jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                .param("id", UUID.fromString(accepted))
                .update();
        mvc.perform(delete("/invitations/" + cancelled).header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isNoContent());
        // Vence exatamente agora: já não é pendente.
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-16T12:00:00Z',
                               expires_at = timestamptz '2026-11-23T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(expired)).update();

        for (String id : List.of(accepted, cancelled, expired)) {
            String before = secrets(id);
            resendByAdmin(account, id, "Não recebeu")
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.title").value("Convite não pendente"))
                    .andExpect(jsonPath("$.reason").value("INVITATION_NOT_PENDING"));
            assertThat(secrets(id)).isEqualTo(before);
        }

        assertThat(mailsTo(acceptedAddress, 1)).isEqualTo(1);
        assertThat(mailsTo(cancelledAddress, 1)).isEqualTo(1);
        assertThat(mailsTo(expiredAddress, 1)).isEqualTo(1);
        assertThat(resendAudits(account)).isEmpty();
    }

    @Test
    void anInvitationOfAnotherProfessionalOrWithoutEmailIsNotFound() throws Exception {
        String account = personal("Paula Personal");
        String other = personal("Pedro Personal");
        String otherAddress = "outro-" + UUID.randomUUID() + "@exemplo.com";
        String othersInvitation = created(other, "{\"email\": \"%s\"}".formatted(otherAddress))
                .get("id")
                .asString();
        String shared = created(account, "{}").get("id").asString();
        String othersBefore = secrets(othersInvitation);
        String sharedBefore = secrets(shared);

        for (String id : List.of(othersInvitation, shared, UUID.randomUUID().toString())) {
            resendByAdmin(account, id, "Não recebeu")
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.title").value("Convite não encontrado"));
        }

        assertThat(secrets(othersInvitation)).isEqualTo(othersBefore);
        assertThat(secrets(shared)).isEqualTo(sharedBefore);
        assertThat(mailsTo(otherAddress, 1)).isEqualTo(1);
        assertThat(resendAudits(account)).isEmpty();
        assertThat(resendAudits(other)).isEmpty();
    }

    @Test
    void onlyTheAdminResendsAnInvitation() throws Exception {
        String account = personal("Paula Personal");
        String address = "papel-" + UUID.randomUUID() + "@exemplo.com";
        String id = created(account, "{\"email\": \"%s\"}".formatted(address))
                .get("id")
                .asString();
        String before = secrets(id);

        mvc.perform(post("/admin/accounts/" + account + "/invitations/" + id + "/resend")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reason\": \"Não recebeu\"}"))
                .andExpect(status().isUnauthorized());
        for (String token : List.of("personal-" + account, "conta-" + UUID.randomUUID())) {
            resend(token, account, id, "{\"reason\": \"Não recebeu\"}").andExpect(status().isForbidden());
        }

        assertThat(secrets(id)).isEqualTo(before);
        assertThat(mailsTo(address, 1)).isEqualTo(1);
        assertThat(resendAudits(account)).isEmpty();
    }

    @Test
    void theResendReasonIsRequiredWithUpTo200Characters() throws Exception {
        String account = personal("Paula Personal");
        String id = created(account, "{\"email\": \"motivo-%s@exemplo.com\"}".formatted(UUID.randomUUID()))
                .get("id")
                .asString();
        String before = secrets(id);

        resend("admin-" + admin, account, id, "{}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"))
                .andExpect(jsonPath("$.errors[0].message").value("Escreva o motivo."));
        resendByAdmin(account, id, "   ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"));
        resendByAdmin(account, id, "x".repeat(201))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].field").value("reason"))
                .andExpect(jsonPath("$.errors[0].message").value("O motivo tem no máximo 200 caracteres."));
        assertThat(secrets(id)).isEqualTo(before);
        assertThat(resendAudits(account)).isEmpty();

        // 200 caracteres sem os espaços das pontas.
        resendByAdmin(account, id, " " + "x".repeat(200) + " ").andExpect(status().isOk());
        assertThat(resendAudits(account)).hasSize(1);
    }

    @Test
    void theAdminDetailListsOnlyThePendingInvitationsByEmailOfTheProfessional() throws Exception {
        String account = personal("Paula Personal");
        String other = personal("Pedro Personal");
        String olderAddress = "antigo-" + UUID.randomUUID() + "@exemplo.com";
        String older = created(account, "{\"email\": \"%s\"}".formatted(olderAddress))
                .get("id")
                .asString();
        String newer = created(account, "{\"email\": \"novo-%s@exemplo.com\"}".formatted(UUID.randomUUID()))
                .get("id")
                .asString();
        created(account, "{}");
        String accepted = created(account, "{\"email\": \"aceito-%s@exemplo.com\"}".formatted(UUID.randomUUID()))
                .get("id")
                .asString();
        String cancelled = created(account, "{\"email\": \"cancelado-%s@exemplo.com\"}".formatted(UUID.randomUUID()))
                .get("id")
                .asString();
        String expired = created(account, "{\"email\": \"vencido-%s@exemplo.com\"}".formatted(UUID.randomUUID()))
                .get("id")
                .asString();
        created(other, "{\"email\": \"outro-%s@exemplo.com\"}".formatted(UUID.randomUUID()));
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-20T12:00:00Z',
                               expires_at = timestamptz '2026-11-27T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(older)).update();
        jdbc.sql("update invitation set status = 'ACCEPTED', accepted_at = now() where id = :id")
                .param("id", UUID.fromString(accepted))
                .update();
        mvc.perform(delete("/invitations/" + cancelled).header("Authorization", "Bearer personal-" + account))
                .andExpect(status().isNoContent());
        // Vence exatamente agora.
        jdbc.sql("""
                        update invitation
                           set created_at = timestamptz '2026-11-16T12:00:00Z',
                               expires_at = timestamptz '2026-11-23T12:00:00Z'
                         where id = :id
                        """).param("id", UUID.fromString(expired)).update();

        String detail = mvc.perform(get("/admin/accounts/" + account).header("Authorization", "Bearer admin-" + admin))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        List<Map<String, Object>> pending = JsonPath.read(detail, "$.professional.pendingInvitations");
        assertThat(pending).extracting(entry -> entry.get("id")).containsExactly(newer, older);
        assertThat(pending.get(1))
                .containsOnlyKeys("id", "email", "createdAt", "expiresAt")
                .containsEntry("email", olderAddress)
                .containsEntry("createdAt", "2026-11-20T12:00:00Z")
                .containsEntry("expiresAt", "2026-11-27T12:00:00Z");
        // A lista sai na leitura do detalhe, auditada como ACCOUNT_VIEWED.
        assertThat(jdbc.sql("""
                                select count(*) from admin_action_log
                                 where action = 'ACCOUNT_VIEWED' and target_id = :target and admin_id = :admin
                                """)
                        .param("target", UUID.fromString(account))
                        .param("admin", admin)
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
    }
}

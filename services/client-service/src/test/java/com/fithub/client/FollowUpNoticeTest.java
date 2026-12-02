package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.NotifyFollowUpEnding;
import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.link.FollowUpNotices;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Aviso por e-mail 7 dias antes da data do acompanhamento (DEV-0244, FR-63), com o SMTP de teste: o e-mail das contas
 * vem do token, cada aviso sai uma vez por vínculo, data e destinatário, e o e-mail entra na exportação e sai na
 * exclusão. No teste, hoje é 23/11/2026.
 */
@Import(ClientApiFakes.class)
class FollowUpNoticeTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-11-23");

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
    NotifyFollowUpEnding notifyFollowUpEnding;

    @Autowired
    FollowUpNotices notices;

    private static String emailOf(String account) {
        return account + "@teste.fithub";
    }

    /** Cliente com perfil, criado pela API: o e-mail do token fica guardado. */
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

    /** Personal na projeção, sem ter chamado a API: ainda sem e-mail guardado. */
    private String personal(String name) {
        String account = UUID.randomUUID().toString();
        recordProfessional.registered(
                UUID.fromString(account),
                ProfessionalType.PERSONAL_TRAINER,
                name,
                Instant.parse("2026-11-20T10:00:00Z"));
        return account;
    }

    /** O personal lê o código pessoal; o e-mail do token fica guardado. Devolve o código. */
    private String inviteCode(String personal) throws Exception {
        return json.readTree(mvc.perform(get("/professionals/me/invite-code")
                                .header("Authorization", "Bearer personal-" + personal))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("code")
                .asString();
    }

    /** O cliente aceita pelo código; devolve o id do vínculo. */
    private UUID accept(String client, String code) throws Exception {
        return UUID.fromString(json.readTree(mvc.perform(post("/links")
                                .header("Authorization", "Bearer conta-" + client)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"code\": \"%s\", \"consent\": true, \"termsVersion\": \"v3\"}"
                                        .formatted(code)))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString());
    }

    /** Vínculo com os dois e-mails guardados e a data do acompanhamento em {@code until}. */
    private Linked linked(LocalDate until) throws Exception {
        String client = client("Ana Cliente");
        String personal = personal("Paula Personal");
        UUID link = accept(client, inviteCode(personal));
        followUpUntil(link, until);
        return new Linked(link, client, personal);
    }

    private record Linked(UUID link, String client, String personal) {}

    private void followUpUntil(UUID link, LocalDate until) {
        jdbc.sql("update client_link set follow_up_until = :until where id = :id")
                .param("until", Date.valueOf(until))
                .param("id", link)
                .update();
    }

    private String storedEmail(String account) {
        return jdbc.sql("select email from account_email where account_id = :id")
                .param("id", UUID.fromString(account))
                .query(String.class)
                .optional()
                .orElse(null);
    }

    private JsonNode search(String address) throws Exception {
        String api = "http://%s:%d/api/v1/search?query=".formatted(MAILPIT.getHost(), MAILPIT.getMappedPort(8025));
        String query = URLEncoder.encode("to:\"" + address + "\"", StandardCharsets.UTF_8);
        return json.readTree(HttpClient.newHttpClient()
                .send(HttpRequest.newBuilder(URI.create(api + query)).build(), HttpResponse.BodyHandlers.ofString())
                .body());
    }

    /**
     * Quantos e-mails chegaram ao endereço; o SMTP de teste guarda tudo desde a subida. Espera um pouco o SMTP indexar o
     * que acabou de chegar, até {@code expected}, e devolve a contagem que achou.
     */
    private int mailsTo(String address, int expected) throws Exception {
        long deadline =
                System.nanoTime() + Duration.ofSeconds(expected == 0 ? 1 : 10).toNanos();
        int count = search(address).get("messages_count").asInt();
        while (count < expected && System.nanoTime() < deadline) {
            Thread.sleep(200);
            count = search(address).get("messages_count").asInt();
        }
        // Um e-mail a mais, como o de um aviso repetido, também tem tempo de aparecer.
        Thread.sleep(500);
        return search(address).get("messages_count").asInt();
    }

    /** O texto do e-mail mais recente para o endereço. */
    private JsonNode lastMailTo(String address) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
        while (System.nanoTime() < deadline) {
            JsonNode found = search(address);
            if (found.get("messages_count").asInt() > 0) {
                String id = found.get("messages").get(0).get("ID").asString();
                String api =
                        "http://%s:%d/api/v1/message/%s".formatted(MAILPIT.getHost(), MAILPIT.getMappedPort(8025), id);
                return json.readTree(HttpClient.newHttpClient()
                        .send(HttpRequest.newBuilder(URI.create(api)).build(), HttpResponse.BodyHandlers.ofString())
                        .body());
            }
            Thread.sleep(200);
        }
        throw new AssertionError("e-mail não chegou ao SMTP de teste");
    }

    // --- De onde vem o e-mail ---

    @Test
    void theClientEmailComesFromTheTokenWhenTheProfileIsSaved() throws Exception {
        String client = client("Ana");

        assertThat(storedEmail(client)).isEqualTo(emailOf(client));
    }

    @Test
    void theClientEmailIsRefreshedWhenAcceptingAnInvitation() throws Exception {
        String client = client("Ana");
        String personal = personal("Paula");
        jdbc.sql("update account_email set email = 'antigo@exemplo.com' where account_id = :id")
                .param("id", UUID.fromString(client))
                .update();

        accept(client, inviteCode(personal));

        assertThat(storedEmail(client)).isEqualTo(emailOf(client));
    }

    @Test
    void theProfessionalEmailComesFromTheTokenWhenReadingTheInviteCode() throws Exception {
        String personal = personal("Paula");

        inviteCode(personal);

        assertThat(storedEmail(personal)).isEqualTo(emailOf(personal));
    }

    @Test
    void theProfessionalEmailComesFromTheTokenWhenRotatingTheInviteCode() throws Exception {
        String personal = personal("Paula");

        mvc.perform(post("/professionals/me/invite-code").header("Authorization", "Bearer personal-" + personal))
                .andExpect(status().isOk());

        assertThat(storedEmail(personal)).isEqualTo(emailOf(personal));
    }

    @Test
    void theProfessionalEmailComesFromTheTokenWhenCreatingAnInvitation() throws Exception {
        String personal = personal("Paula");

        mvc.perform(post("/invitations")
                        .header("Authorization", "Bearer personal-" + personal)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isCreated());

        assertThat(storedEmail(personal)).isEqualTo(emailOf(personal));
    }

    /** O mesmo e-mail a cada leitura do código não regrava a linha. */
    @Test
    void theSameEmailIsNotWrittenAgain() throws Exception {
        String personal = personal("Paula");
        inviteCode(personal);
        jdbc.sql("update account_email set updated_at = :at where account_id = :id")
                .param("at", Timestamp.from(Instant.parse("2026-01-01T00:00:00Z")))
                .param("id", UUID.fromString(personal))
                .update();

        inviteCode(personal);

        assertThat(jdbc.sql("select updated_at from account_email where account_id = :id")
                        .param("id", UUID.fromString(personal))
                        .query(Timestamp.class)
                        .single()
                        .toInstant())
                .isEqualTo(Instant.parse("2026-01-01T00:00:00Z"));
    }

    // --- O aviso ---

    @Test
    void sevenDaysBeforeTheDateTheClientAndTheProfessionalGetTheNoticeOnce() throws Exception {
        Linked linked = linked(TODAY.plusDays(7));

        assertThat(notifyFollowUpEnding.run()).isGreaterThanOrEqualTo(2);

        JsonNode toClient = lastMailTo(emailOf(linked.client()));
        assertThat(toClient.get("Subject").asString())
                .isEqualTo("Seu acompanhamento com Paula Personal vai até 30/11/2026");
        assertThat(toClient.get("Text").asString())
                .contains("Paula Personal, personal trainer, vai até 30/11/2026")
                .doesNotContain(emailOf(linked.client()));
        JsonNode toProfessional = lastMailTo(emailOf(linked.personal()));
        assertThat(toProfessional.get("Subject").asString())
                .isEqualTo("O acompanhamento de Ana Cliente vai até 30/11/2026");
        assertThat(toProfessional.get("Text").asString()).contains("Olá, Paula Personal!");

        notifyFollowUpEnding.run();
        assertThat(mailsTo(emailOf(linked.client()), 1)).isEqualTo(1);
        assertThat(mailsTo(emailOf(linked.personal()), 1)).isEqualTo(1);
    }

    @Test
    void theLastDayItselfStillGetsTheNotice() throws Exception {
        Linked linked = linked(TODAY);

        notifyFollowUpEnding.run();

        assertThat(lastMailTo(emailOf(linked.client())).get("Subject").asString())
                .contains("23/11/2026");
    }

    @Test
    void aDateMoreThanSevenDaysAheadOrAlreadyPastGetsNoNotice() throws Exception {
        Linked ahead = linked(TODAY.plusDays(8));
        Linked past = linked(TODAY.minusDays(1));

        notifyFollowUpEnding.run();

        assertThat(mailsTo(emailOf(ahead.client()), 0)).isZero();
        assertThat(mailsTo(emailOf(past.client()), 0)).isZero();
    }

    @Test
    void anEndedLinkGetsNoNotice() throws Exception {
        Linked linked = linked(TODAY.plusDays(3));
        jdbc.sql("update client_link set status = 'ENDED', ended_at = now(), ended_by = 'CLIENT' where id = :id")
                .param("id", linked.link())
                .update();

        notifyFollowUpEnding.run();

        assertThat(mailsTo(emailOf(linked.client()), 0)).isZero();
    }

    /** A renovação traz uma data nova e, com ela, um aviso novo. */
    @Test
    void aRenewalWithANewDateGetsANewNotice() throws Exception {
        Linked linked = linked(TODAY.plusDays(2));
        notifyFollowUpEnding.run();
        assertThat(mailsTo(emailOf(linked.client()), 1)).isEqualTo(1);

        followUpUntil(linked.link(), TODAY.plusDays(6));
        notifyFollowUpEnding.run();

        assertThat(mailsTo(emailOf(linked.client()), 2)).isEqualTo(2);
        assertThat(mailsTo(emailOf(linked.personal()), 2)).isEqualTo(2);
    }

    /** Sem o e-mail do profissional guardado, só o cliente recebe; o do profissional sai quando o e-mail chegar. */
    @Test
    void anAccountWithoutAStoredEmailGetsNoNoticeUntilTheEmailArrives() throws Exception {
        Linked linked = linked(TODAY.plusDays(4));
        jdbc.sql("delete from account_email where account_id = :id")
                .param("id", UUID.fromString(linked.personal()))
                .update();

        notifyFollowUpEnding.run();
        assertThat(mailsTo(emailOf(linked.client()), 1)).isEqualTo(1);
        assertThat(mailsTo(emailOf(linked.personal()), 0)).isZero();

        inviteCode(linked.personal());
        notifyFollowUpEnding.run();
        assertThat(mailsTo(emailOf(linked.personal()), 1)).isEqualTo(1);
    }

    /** Com duas instâncias, só quem reservou o aviso envia. */
    @Test
    void aNoticeIsClaimedOnlyOnce() throws Exception {
        Linked linked = linked(TODAY.plusDays(30));
        LocalDate until = TODAY.plusDays(30);
        Instant now = Instant.parse("2026-11-23T12:00:00Z");
        Instant later = now.plus(Duration.ofHours(2));

        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.CLIENT, now, now))
                .isTrue();
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.CLIENT, now, later))
                .isFalse();
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.PROFESSIONAL, now, now))
                .isTrue();
        notices.fail(linked.link(), until, FollowUpNotices.Recipient.CLIENT, now);
        // A falha só pode ser reservada de novo depois da espera, inclusive no instante exato, e por uma rodada só.
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.CLIENT, later, now.minusSeconds(1)))
                .isFalse();
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.CLIENT, later, now))
                .isTrue();
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.CLIENT, later, later))
                .isFalse();
        // Marcar a do cliente não marca a do profissional.
        assertThat(notices.claim(linked.link(), until, FollowUpNotices.Recipient.PROFESSIONAL, later, later))
                .isFalse();
    }

    /**
     * O aviso que falhou volta para a lista só depois da espera, atrás dos avisos nunca tentados, e sai dela de novo quando
     * é reservado (Code Review do PR #496): um aviso que falha sempre não toma o lugar dos novos.
     */
    @Test
    void aFailedNoticeReturnsAfterTheWaitBehindTheNewOnes() throws Exception {
        Linked failed = linked(TODAY.plusDays(28));
        Linked fresh = linked(TODAY.plusDays(29));
        Instant failedAt = Instant.parse("2026-11-23T10:00:00Z");
        notices.claim(failed.link(), TODAY.plusDays(28), FollowUpNotices.Recipient.CLIENT, failedAt, failedAt);
        notices.claim(failed.link(), TODAY.plusDays(28), FollowUpNotices.Recipient.PROFESSIONAL, failedAt, failedAt);
        notices.fail(failed.link(), TODAY.plusDays(28), FollowUpNotices.Recipient.CLIENT, failedAt);

        assertThat(dueOf(failedAt.minusSeconds(1), failed, fresh))
                .containsExactly(fresh.link() + " CLIENT", fresh.link() + " PROFESSIONAL");
        assertThat(dueOf(failedAt, failed, fresh))
                .containsExactly(fresh.link() + " CLIENT", fresh.link() + " PROFESSIONAL", failed.link() + " CLIENT");

        notices.claim(
                failed.link(),
                TODAY.plusDays(28),
                FollowUpNotices.Recipient.CLIENT,
                failedAt.plusSeconds(3600),
                failedAt);
        assertThat(dueOf(failedAt, failed, fresh))
                .containsExactly(fresh.link() + " CLIENT", fresh.link() + " PROFESSIONAL");
    }

    /** Os avisos devidos dos vínculos dados, na ordem da lista, como "vínculo DESTINATÁRIO". */
    private List<String> dueOf(Instant retryBefore, Linked... links) {
        Set<UUID> ids = Arrays.stream(links).map(Linked::link).collect(Collectors.toSet());
        return notices.due(TODAY.plusDays(28), TODAY.plusDays(29), retryBefore, 1000).stream()
                .filter(due -> ids.contains(due.linkId()))
                .map(due -> due.linkId() + " " + due.recipient())
                .toList();
    }

    /**
     * O aviso reservado sai da lista dos devidos, e só ele: sem isso, um lote cheio de avisos já reservados voltaria a
     * cada rodada, e os novos nunca entrariam.
     */
    @Test
    void aClaimedNoticeLeavesTheDueList() throws Exception {
        Linked linked = linked(TODAY.plusDays(30));
        Instant now = Instant.parse("2026-11-23T12:00:00Z");
        notices.claim(linked.link(), TODAY.plusDays(30), FollowUpNotices.Recipient.CLIENT, now, now);

        assertThat(notices.due(TODAY.plusDays(30), TODAY.plusDays(30), now, 1000).stream()
                        .filter(due -> due.linkId().equals(linked.link()))
                        .map(FollowUpNotices.Due::recipient))
                .containsExactly(FollowUpNotices.Recipient.PROFESSIONAL);
    }

    /** O aviso já enviado de outro vínculo com a mesma data não segura o deste. */
    @Test
    void theNoticeOfAnotherLinkWithTheSameDateDoesNotHoldThisOne() throws Exception {
        linked(TODAY.plusDays(5));
        notifyFollowUpEnding.run();
        Linked later = linked(TODAY.plusDays(5));

        notifyFollowUpEnding.run();

        assertThat(mailsTo(emailOf(later.client()), 1)).isEqualTo(1);
    }

    // --- Exportação e exclusão ---

    @Test
    void theStoredEmailIsInTheExportAndLeavesWithTheAccount() throws Exception {
        Linked linked = linked(TODAY.plusDays(30));
        Instant now = Instant.parse("2026-11-23T12:00:00Z");
        notices.claim(linked.link(), TODAY.plusDays(30), FollowUpNotices.Recipient.CLIENT, now, now);
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + linked.client()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(emailOf(linked.client())));

        mvc.perform(delete("/clients/me").header("Authorization", "Bearer conta-" + linked.client()))
                .andExpect(status().is2xxSuccessful());

        assertThat(storedEmail(linked.client())).isNull();
        assertThat(jdbc.sql("select count(*) from follow_up_notice where link_id = :id")
                        .param("id", linked.link())
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    // --- O banco ---

    @Test
    void theDatabaseKeepsOneNonBlankEmailPerAccountWithItsDate() {
        UUID account = UUID.randomUUID();
        String insert = "insert into account_email (account_id, email, updated_at) values (:id, :email, :at)";
        Timestamp at = Timestamp.from(Instant.now());

        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", account)
                        .param("email", "  ")
                        .param("at", at)
                        .update())
                .hasMessageContaining("ck_account_email_not_blank");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", account)
                        .param("email", null)
                        .param("at", at)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("email");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", account)
                        .param("email", "a@exemplo.com")
                        .param("at", null)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("updated_at");
        jdbc.sql(insert)
                .param("id", account)
                .param("email", "a@exemplo.com")
                .param("at", at)
                .update();
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", account)
                        .param("email", "b@exemplo.com")
                        .param("at", at)
                        .update())
                .hasMessageContaining("account_email_pkey");
    }

    @Test
    void theDatabaseKeepsNoticesOnlyForExistingLinksWithAKnownRecipientAndInstant() throws Exception {
        Linked linked = linked(TODAY.plusDays(30));
        String insert = """
                insert into follow_up_notice (link_id, follow_up_until, recipient, claimed_at)
                values (:link, :until, :recipient, :at)
                """;
        Date until = Date.valueOf(TODAY.plusDays(30));
        Timestamp at = Timestamp.from(Instant.now());

        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("link", UUID.randomUUID())
                        .param("until", until)
                        .param("recipient", "CLIENT")
                        .param("at", at)
                        .update())
                .hasMessageContaining("follow_up_notice_link_id_fkey");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("link", linked.link())
                        .param("until", until)
                        .param("recipient", "OTHER")
                        .param("at", at)
                        .update())
                .hasMessageContaining("ck_follow_up_notice_recipient");
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("link", linked.link())
                        .param("until", until)
                        .param("recipient", "CLIENT")
                        .param("at", null)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("claimed_at");
        jdbc.sql(insert)
                .param("link", linked.link())
                .param("until", until)
                .param("recipient", "CLIENT")
                .param("at", at)
                .update();
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("link", linked.link())
                        .param("until", until)
                        .param("recipient", "CLIENT")
                        .param("at", at)
                        .update())
                .hasMessageContaining("pk_follow_up_notice");

        jdbc.sql("delete from consent where link_id = :id")
                .param("id", linked.link())
                .update();
        jdbc.sql("delete from client_link where id = :id")
                .param("id", linked.link())
                .update();
        assertThat(jdbc.sql("select count(*) from follow_up_notice where link_id = :id")
                        .param("id", linked.link())
                        .query(Integer.class)
                        .single())
                .isZero();
    }
}

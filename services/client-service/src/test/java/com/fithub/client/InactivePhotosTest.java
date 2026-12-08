package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.EraseInactivePhotos;
import com.fithub.client.domain.assessment.InactivePhotos;
import com.fithub.client.domain.assessment.InactivePhotosEvents;
import com.fithub.client.domain.assessment.InactivePhotosMailer;
import com.fithub.client.domain.assessment.PhotoStorage;
import com.fithub.client.domain.link.LinkRepository;
import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fotos de evolução de quem está no grátis e não entra no app (DEV-0298, ADR-012 item 7): o aviso aos 5 meses, uma vez
 * por período, e a exclusão no dia informado, só das fotos. O caso de uso é montado com os beans reais (banco, outbox,
 * direito, transação) e com o e-mail, o bucket e o relógio de teste, no mesmo contexto das outras classes (aprendizado
 * pool-de-conexoes-por-contexto). O último acesso do cliente é 01/06/2026, e o aviso sai em 23/11/2026: as fotos saem
 * em 23/12/2026, 30 dias depois do aviso, já que os 6 meses (01/12) viriam antes disso.
 */
@Import(ClientApiFakes.class)
class InactivePhotosTest extends ServiceIntegrationTest {

    private static final String ERASED = "client.inactive-photos-erased.v1";
    private static final LocalDate LAST_ACCESS = LocalDate.parse("2026-06-01");
    private static final String NOTICE_AT = "2026-11-23T12:00:00Z";
    private static final LocalDate ERASE_ON = LocalDate.parse("2026-12-23");

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JsonMapper json;

    @Autowired
    InactivePhotos inactive;

    @Autowired
    InactivePhotosEvents events;

    @Autowired
    LinkRepository links;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    RabbitTemplate rabbit;

    private final RecordingMailer mailer = new RecordingMailer();
    private final RecordingStorage storage = new RecordingStorage();

    /** E-mail de mentira: registra os avisos e pode falhar. */
    static class RecordingMailer implements InactivePhotosMailer {

        record Sent(UUID clientId, LocalDate lastAccessOn, String email, String clientName, LocalDate eraseOn) {}

        final List<Sent> sent = new CopyOnWriteArrayList<>();
        final List<UUID> attempts = new CopyOnWriteArrayList<>();
        volatile boolean failing;
        volatile boolean throwing;

        @Override
        public boolean send(InactivePhotos.NoticeDue notice, LocalDate eraseOn) {
            attempts.add(notice.clientId());
            if (throwing) {
                throw new IllegalArgumentException("falha inesperada no envio");
            }
            if (failing) {
                return false;
            }
            sent.add(new Sent(notice.clientId(), notice.lastAccessOn(), notice.email(), notice.clientName(), eraseOn));
            return true;
        }

        List<Sent> to(String client) {
            return sent.stream()
                    .filter(found -> found.clientId().toString().equals(client))
                    .toList();
        }

        long attemptsTo(String client) {
            return attempts.stream()
                    .filter(found -> found.toString().equals(client))
                    .count();
        }
    }

    /** Bucket de mentira: registra os objetos apagados. */
    static class RecordingStorage implements PhotoStorage {

        final List<String> deleted = new CopyOnWriteArrayList<>();

        @Override
        public void delete(String objectKey) {
            deleted.add(objectKey);
        }

        @Override
        public URI presignUpload(String objectKey, String contentType) {
            throw new UnsupportedOperationException();
        }

        @Override
        public URI presignDownload(String objectKey) {
            return URI.create("http://bucket.test/" + objectKey);
        }

        @Override
        public Optional<StoredObject> describe(String objectKey) {
            return Optional.empty();
        }

        @Override
        public boolean copy(String fromKey, String toKey) {
            return false;
        }

        @Override
        public void deleteAll(String prefix) {
            throw new UnsupportedOperationException("a exclusão por inatividade apaga objeto por objeto");
        }

        @Override
        public List<StoredKey> list(String prefix) {
            return List.of();
        }
    }

    /**
     * O repositório real, com um passo extra logo depois de listar quem pode perder as fotos: simula o que chega entre a
     * lista e a transação da exclusão (um acesso, um Plus).
     */
    static class RacingInactivePhotos implements InactivePhotos {

        private final InactivePhotos real;
        private final Runnable afterErasuresDue;

        RacingInactivePhotos(InactivePhotos real, Runnable afterErasuresDue) {
            this.real = real;
            this.afterErasuresDue = afterErasuresDue;
        }

        @Override
        public List<NoticeDue> noticesDue(LocalDate lastAccessUpTo, Instant retryBefore, UUID after, int limit) {
            return real.noticesDue(lastAccessUpTo, retryBefore, after, limit);
        }

        @Override
        public boolean claimNotice(
                UUID clientId, LocalDate lastAccessOn, LocalDate eraseOn, Instant at, Instant retryBefore) {
            return real.claimNotice(clientId, lastAccessOn, eraseOn, at, retryBefore);
        }

        @Override
        public void noticeSent(UUID clientId, LocalDate lastAccessOn, Instant at) {
            real.noticeSent(clientId, lastAccessOn, at);
        }

        @Override
        public List<ErasureDue> erasuresDue(LocalDate today, UUID after, int limit) {
            List<ErasureDue> due = real.erasuresDue(today, after, limit);
            afterErasuresDue.run();
            return due;
        }

        @Override
        public Optional<LocalDate> lockLastAccess(UUID clientId) {
            return real.lockLastAccess(clientId);
        }

        @Override
        public List<String> erasePhotos(UUID clientId, Instant at) {
            return real.erasePhotos(clientId, at);
        }

        @Override
        public void recordMealPhotos(UUID clientId, boolean hasPhotos, Instant occurredAt) {
            real.recordMealPhotos(clientId, hasPhotos, occurredAt);
        }

        @Override
        public Optional<Boolean> mealPhotosOf(UUID clientId) {
            return real.mealPhotosOf(clientId);
        }

        @Override
        public List<Notice> noticesOf(UUID clientId) {
            return real.noticesOf(clientId);
        }
    }

    /** Publica o FotosDoPratoAlteradas do nutrition (DEV-0312) e espera o consumidor gravar a projeção. */
    private void mealPhotos(String client, boolean hasPhotos) throws InterruptedException {
        String payload = """
                {"clientId": "%s", "hasPhotos": %s, "occurredAt": "2026-06-01T12:00:00Z"}
                """.formatted(client, hasPhotos);
        assertThat(EventContracts.validate(EventContract.MEAL_PHOTOS_CHANGED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.nutrition",
                "nutrition.meal-photos-changed.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
        await(
                () -> jdbc.sql("select count(*) from fithub_processed_event where event_id = :id")
                                .param("id", UUID.fromString(eventId))
                                .query(Integer.class)
                                .single()
                        == 1,
                "evento processado");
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

    private EraseInactivePhotos at(String instant) {
        return at(instant, inactive);
    }

    private EraseInactivePhotos at(String instant, InactivePhotos repository) {
        return new EraseInactivePhotos(
                repository,
                mailer,
                events,
                links,
                storage,
                transaction,
                Clock.fixed(Instant.parse(instant), ZoneOffset.UTC));
    }

    /** Cliente com perfil e e-mail guardado, criado pela API, sem entrar desde {@code lastAccess}. */
    private String client(String name, LocalDate lastAccess) throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "%s", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """.formatted(name)))
                .andExpect(status().isCreated());
        lastAccess(account, lastAccess);
        return account;
    }

    private void lastAccess(String client, LocalDate on) {
        jdbc.sql("update client_last_access set last_access_on = :on where client_id = :id")
                .param("on", on)
                .param("id", UUID.fromString(client))
                .update();
    }

    /** Uma avaliação online com as fotos das poses dadas; o último acesso volta ao que era. */
    private String assessmentWithPhotos(String client, String... poses) throws Exception {
        LocalDate before = lastAccessOf(client);
        String body = mvc.perform(post("/clients/me/assessments")
                        .header("Authorization", "Bearer conta-" + client)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"measuredOn\": \"2026-05-30\", \"weightKg\": 64.0}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String assessment = json.readTree(body).get("id").asString();
        for (String pose : poses) {
            jdbc.sql("""
                            insert into assessment_photo (assessment_id, client_id, pose, object_key, uploaded_at)
                            values (:assessment, :client, :pose, :key, :at)
                            """)
                    .param("assessment", UUID.fromString(assessment))
                    .param("client", UUID.fromString(client))
                    .param("pose", pose)
                    .param("key", objectKey(client, assessment, pose))
                    .param("at", Timestamp.from(Instant.parse("2026-05-30T12:00:00Z")))
                    .update();
        }
        lastAccess(client, before);
        return assessment;
    }

    private static String objectKey(String client, String assessment, String pose) {
        return "clients/%s/assessments/%s/%s-photo-1".formatted(client, assessment, pose);
    }

    private LocalDate lastAccessOf(String client) {
        return jdbc.sql("select last_access_on from client_last_access where client_id = :id")
                .param("id", UUID.fromString(client))
                .query(LocalDate.class)
                .single();
    }

    private int photos(String client) {
        return jdbc.sql("select count(*) from assessment_photo where client_id = :id")
                .param("id", UUID.fromString(client))
                .query(Integer.class)
                .single();
    }

    private List<String> erasedEvents(String client) {
        return jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = :routingKey and payload ->> 'clientId' = :client
                        """)
                .param("routingKey", ERASED)
                .param("client", client)
                .query(String.class)
                .list();
    }

    private void paidPlusUntil(String client, String until) {
        jdbc.sql("""
                        insert into client_paid_plus (client_id, paid_until, occurred_at) values (:id, :until, :at)
                        on conflict (client_id) do update set paid_until = excluded.paid_until
                        """)
                .param("id", UUID.fromString(client))
                .param("until", Timestamp.from(Instant.parse(until)))
                .param("at", Timestamp.from(Instant.parse("2026-11-01T12:00:00Z")))
                .update();
    }

    private Optional<Instant> sentAt(String client, LocalDate period) {
        return jdbc.sql("select sent_at from inactive_photos_notice where client_id = :id and last_access_on = :on")
                .param("id", UUID.fromString(client))
                .param("on", period)
                .query((row, index) ->
                        Optional.ofNullable(row.getTimestamp("sent_at")).map(Timestamp::toInstant))
                .optional()
                .flatMap(found -> found);
    }

    @Test
    void theNoticeGoesOnceAtFiveMonthsOnlyToFreeClientsWithPhotos() throws Exception {
        String due = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(due, "FRONT", "SIDE");
        // Cinco meses depois de 25/06 é 25/11: em 24/11, ainda não.
        String recent = client("Bia", LocalDate.parse("2026-06-25"));
        assessmentWithPhotos(recent, "FRONT");
        String withoutPhotos = client("Caio", LAST_ACCESS);
        assessmentWithPhotos(withoutPhotos);
        String plus = client("Duda", LAST_ACCESS);
        assessmentWithPhotos(plus, "FRONT");
        paidPlusUntil(plus, "2027-03-01T03:00:00Z");

        at(NOTICE_AT).notifyDue();
        at("2026-11-24T12:00:00Z").notifyDue();

        assertThat(mailer.to(due))
                .containsExactly(new RecordingMailer.Sent(
                        UUID.fromString(due), LAST_ACCESS, due + "@teste.fithub", "Ana", ERASE_ON));
        assertThat(sentAt(due, LAST_ACCESS)).contains(Instant.parse(NOTICE_AT));
        assertThat(mailer.to(recent)).isEmpty();
        assertThat(mailer.to(withoutPhotos)).isEmpty();
        assertThat(mailer.to(plus)).isEmpty();
        assertThat(mailer.attemptsTo(plus)).isZero();
    }

    @Test
    void thePhotosLeaveOnTheInformedDayAndNothingElse() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        String assessment = assessmentWithPhotos(client, "FRONT", "BACK");
        String other = assessmentWithPhotos(client);
        at(NOTICE_AT).notifyDue();

        // Na véspera do dia informado, nada sai.
        at("2026-12-23T02:59:00Z").eraseDue();
        assertThat(photos(client)).isEqualTo(2);
        assertThat(erasedEvents(client)).isEmpty();

        at("2026-12-23T03:00:00Z").eraseDue();
        at("2026-12-24T12:00:00Z").eraseDue();

        assertThat(photos(client)).isZero();
        assertThat(storage.deleted)
                .contains(objectKey(client, assessment, "FRONT"), objectKey(client, assessment, "BACK"));
        List<String> payloads = erasedEvents(client);
        assertThat(payloads).hasSize(1);
        assertThat(EventContracts.validate(EventContract.INACTIVE_PHOTOS_ERASED_V1, payloads.getFirst()))
                .isEmpty();
        assertThat(json.readTree(payloads.getFirst()).get("occurredAt").asString())
                .isEqualTo("2026-12-23T03:00:00Z");
        // As avaliações continuam; só a que tinha fotos ganha a marca, para o aviso no lugar delas.
        mvc.perform(get("/clients/me/assessments").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.id == '%s')].photosErasedForInactivityAt".formatted(assessment))
                        .value("2026-12-23T03:00:00Z"))
                .andExpect(jsonPath("$[?(@.id == '%s')].photosErasedForInactivityAt".formatted(other))
                        .value(org.hamcrest.Matchers.contains(org.hamcrest.Matchers.nullValue())));
    }

    @Test
    void enteringTheAppBeforeTheDayKeepsThePhotos() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        at(NOTICE_AT).notifyDue();

        lastAccess(client, LocalDate.parse("2026-12-10"));
        at("2026-12-24T12:00:00Z").eraseDue();

        assertThat(photos(client)).isEqualTo(1);
        assertThat(erasedEvents(client)).isEmpty();
        // O período novo começa do zero: sem aviso antes de mais 5 meses.
        at("2027-05-09T12:00:00Z").notifyDue();
        assertThat(mailer.to(client)).hasSize(1);
        at("2027-05-10T12:00:00Z").notifyDue();
        assertThat(mailer.to(client)).hasSize(2);
        assertThat(mailer.to(client).getLast().lastAccessOn()).isEqualTo(LocalDate.parse("2026-12-10"));
    }

    @Test
    void anAccessThatArrivesAfterTheListStillKeepsThePhotos() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        at(NOTICE_AT).notifyDue();

        at(
                        "2026-12-24T12:00:00Z",
                        new RacingInactivePhotos(inactive, () -> lastAccess(client, LocalDate.parse("2026-12-24"))))
                .eraseDue();

        assertThat(photos(client)).isEqualTo(1);
        assertThat(erasedEvents(client)).isEmpty();
    }

    @Test
    void gainingPlusBeforeTheDayKeepsThePhotos() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        String racing = client("Bia", LAST_ACCESS);
        assessmentWithPhotos(racing, "FRONT");
        at(NOTICE_AT).notifyDue();

        paidPlusUntil(client, "2027-01-24T03:00:00Z");
        // A lista não olha o plano e traz os dois; o Plus de um já estava gravado, e o do outro chega entre a lista e
        // a exclusão. Nos dois casos, as fotos ficam.
        at(
                        "2026-12-24T12:00:00Z",
                        new RacingInactivePhotos(inactive, () -> paidPlusUntil(racing, "2027-01-24T03:00:00Z")))
                .eraseDue();

        assertThat(photos(client)).isEqualTo(1);
        assertThat(photos(racing)).isEqualTo(1);
        assertThat(erasedEvents(client)).isEmpty();
        assertThat(erasedEvents(racing)).isEmpty();
    }

    @Test
    void withoutAConfirmedNoticeThePhotosStayAndTheNoticeIsRetriedLater() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        mailer.failing = true;
        at(NOTICE_AT).notifyDue();
        assertThat(sentAt(client, LAST_ACCESS)).isEmpty();

        at("2026-12-24T12:00:00Z").eraseDue();
        assertThat(photos(client)).isEqualTo(1);

        // Antes de uma hora, nem tenta de novo; depois, tenta.
        mailer.failing = false;
        at("2026-11-23T12:59:00Z").notifyDue();
        assertThat(mailer.attemptsTo(client)).isEqualTo(1);
        // O aviso que só sai em 01/12 dá mais 30 dias: as fotos saem em 31/12, não nos 6 meses (01/12).
        at("2026-12-01T12:00:00Z").notifyDue();
        assertThat(mailer.to(client))
                .singleElement()
                .extracting(RecordingMailer.Sent::eraseOn)
                .isEqualTo(LocalDate.parse("2026-12-31"));

        at("2026-12-30T12:00:00Z").eraseDue();
        assertThat(photos(client)).isEqualTo(1);
        at("2026-12-31T12:00:00Z").eraseDue();
        assertThat(photos(client)).isZero();
    }

    @Test
    void aClientWithoutStoredEmailIsNeitherNotifiedNorErased() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        jdbc.sql("delete from account_email where account_id = :id")
                .param("id", UUID.fromString(client))
                .update();

        at(NOTICE_AT).notifyDue();
        at("2027-06-01T12:00:00Z").eraseDue();

        assertThat(mailer.attemptsTo(client)).isZero();
        assertThat(photos(client)).isEqualTo(1);
    }

    /** Os filtros das duas listas, chamando o repositório: o cursor, a reserva recente, o enviado e quem já perdeu as fotos. */
    @Test
    void theListsMoveFromTheCursorAndLeaveOutWhatIsNotDue() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        UUID id = UUID.fromString(client);
        UUID first = new UUID(0, 0);
        LocalDate upTo = LAST_ACCESS.plusMonths(1);
        Instant now = Instant.parse(NOTICE_AT);
        Instant retryBefore = now.minus(EraseInactivePhotos.RETRY_AFTER);

        assertThat(noticed(inactive.noticesDue(upTo, retryBefore, first, 1000))).contains(id);
        assertThat(noticed(inactive.noticesDue(upTo, retryBefore, id, 1000))).doesNotContain(id);

        // Reservado agora: fora da lista até passar o RETRY_AFTER.
        assertThat(inactive.claimNotice(id, LAST_ACCESS, ERASE_ON, now, retryBefore))
                .isTrue();
        assertThat(noticed(inactive.noticesDue(upTo, retryBefore, first, 1000))).doesNotContain(id);
        Instant later = now.plus(EraseInactivePhotos.RETRY_AFTER);
        assertThat(noticed(inactive.noticesDue(upTo, later, first, 1000))).contains(id);

        // Enviado: fora da lista do aviso de vez, e na da exclusão a partir do dia informado.
        inactive.noticeSent(id, LAST_ACCESS, now);
        assertThat(noticed(inactive.noticesDue(upTo, later, first, 1000))).doesNotContain(id);
        assertThat(due(inactive.erasuresDue(ERASE_ON, first, 1000))).contains(id);
        assertThat(due(inactive.erasuresDue(ERASE_ON, id, 1000))).doesNotContain(id);

        // Sem foto, ninguém volta à lista da exclusão.
        inactive.erasePhotos(id, now);
        assertThat(due(inactive.erasuresDue(ERASE_ON, first, 1000))).doesNotContain(id);
    }

    private static List<UUID> noticed(List<InactivePhotos.NoticeDue> notices) {
        return notices.stream().map(InactivePhotos.NoticeDue::clientId).toList();
    }

    private static List<UUID> due(List<InactivePhotos.ErasureDue> erasures) {
        return erasures.stream().map(InactivePhotos.ErasureDue::clientId).toList();
    }

    @Test
    void aClaimTakenByAnotherInstanceSendsNothing() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        InactivePhotos claimedElsewhere = new RacingInactivePhotos(inactive, () -> {}) {
            @Override
            public boolean claimNotice(
                    UUID clientId, LocalDate lastAccessOn, LocalDate eraseOn, Instant at, Instant retryBefore) {
                return false;
            }
        };

        at(NOTICE_AT, claimedElsewhere).notifyDue();

        assertThat(mailer.attemptsTo(client)).isZero();
    }

    @Test
    void anUnexpectedMailerFailureCountsAsNotSentAndTheRoundGoesOn() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        mailer.throwing = true;

        at(NOTICE_AT).notifyDue();

        assertThat(mailer.attemptsTo(client)).isEqualTo(1);
        assertThat(sentAt(client, LAST_ACCESS)).isEmpty();
    }

    @Test
    void withoutAPhotoErasedInTheTransactionNoEventIsWritten() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        at(NOTICE_AT).notifyDue();
        // As fotos saíram por outro caminho entre a lista e a transação: nada a apagar, nada a publicar.
        InactivePhotos nothingLeft = new RacingInactivePhotos(inactive, () -> {}) {
            @Override
            public List<String> erasePhotos(UUID clientId, Instant at) {
                return List.of();
            }
        };

        at("2026-12-24T12:00:00Z", nothingLeft).eraseDue();

        assertThat(erasedEvents(client)).isEmpty();
    }

    @Test
    void aSentNoticeIsNeitherListedNorClaimedAgain() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        UUID id = UUID.fromString(client);
        Instant claimedAt = Instant.parse(NOTICE_AT);

        assertThat(inactive.claimNotice(id, LAST_ACCESS, ERASE_ON, claimedAt, claimedAt.minusSeconds(3600)))
                .isTrue();
        // Outra rodada ao mesmo tempo não reserva de novo.
        assertThat(inactive.claimNotice(id, LAST_ACCESS, ERASE_ON, claimedAt, claimedAt.minusSeconds(3600)))
                .isFalse();
        inactive.noticeSent(id, LAST_ACCESS, claimedAt);

        Instant muchLater = Instant.parse("2027-01-01T12:00:00Z");
        assertThat(inactive.claimNotice(id, LAST_ACCESS, ERASE_ON, muchLater, muchLater.minusSeconds(3600)))
                .isFalse();
        assertThat(inactive.noticesDue(LAST_ACCESS, muchLater, new UUID(0, 0), 1000))
                .extracting(InactivePhotos.NoticeDue::clientId)
                .doesNotContain(id);
        // Com outro período (o cliente entrou), o aviso antigo não autoriza a exclusão.
        assertThat(inactive.erasuresDue(LocalDate.parse("2027-01-01"), new UUID(0, 0), 1000))
                .extracting(InactivePhotos.ErasureDue::clientId)
                .contains(id);
        lastAccess(client, LocalDate.parse("2026-12-10"));
        assertThat(inactive.erasuresDue(LocalDate.parse("2027-01-01"), new UUID(0, 0), 1000))
                .extracting(InactivePhotos.ErasureDue::clientId)
                .doesNotContain(id);
    }

    @Test
    void aFreeClientWithOnlyMealPhotosIsNotifiedAndTheEventGoesOnTheDay() throws Exception {
        String onlyMeal = client("Eva", LAST_ACCESS);
        assessmentWithPhotos(onlyMeal);
        mealPhotos(onlyMeal, true);
        String noneLeft = client("Fê", LAST_ACCESS);
        mealPhotos(noneLeft, false);
        String entered = client("Gil", LAST_ACCESS);
        mealPhotos(entered, true);
        String plus = client("Hugo", LAST_ACCESS);
        mealPhotos(plus, true);
        String gone = client("Ivo", LAST_ACCESS);
        mealPhotos(gone, true);

        at(NOTICE_AT).notifyDue();
        // Depois do aviso, a última foto do prato sai pelo app: não sobra o que apagar.
        mealPhotos(gone, false);

        assertThat(mailer.to(onlyMeal)).hasSize(1);
        assertThat(mailer.to(entered)).hasSize(1);
        assertThat(mailer.to(plus)).hasSize(1);
        assertThat(mailer.to(gone)).hasSize(1);
        assertThat(mailer.to(noneLeft)).isEmpty();
        assertThat(inactive.erasuresDue(ERASE_ON, new UUID(0, 0), 1000))
                .extracting(InactivePhotos.ErasureDue::clientId)
                .contains(UUID.fromString(onlyMeal), UUID.fromString(entered), UUID.fromString(plus))
                .doesNotContain(UUID.fromString(gone));

        // Entrar no app ou ganhar o Plus antes do dia cancela, como na DEV-0298.
        lastAccess(entered, LocalDate.parse("2026-12-10"));
        paidPlusUntil(plus, "2027-03-01T03:00:00Z");
        at("2026-12-23T03:00:00Z").eraseDue();

        // Sem foto de evolução, nada sai do bucket aqui; o evento leva as fotos do prato no nutrition.
        List<String> payloads = erasedEvents(onlyMeal);
        assertThat(payloads).hasSize(1);
        assertThat(EventContracts.validate(EventContract.INACTIVE_PHOTOS_ERASED_V1, payloads.getFirst()))
                .isEmpty();
        assertThat(storage.deleted).noneMatch(key -> key.contains(onlyMeal));
        assertThat(erasedEvents(entered)).isEmpty();
        assertThat(erasedEvents(plus)).isEmpty();
        assertThat(erasedEvents(noneLeft)).isEmpty();
        assertThat(erasedEvents(gone)).isEmpty();
    }

    @Test
    void theMealPhotosProjectionKeepsTheNewestStateAndDoesNotReviveADeletedAccount() {
        UUID client = UUID.randomUUID();
        // Relativo ao relógio: o expurgo da lista deleted_account (30 dias) roda com o relógio real (Code Review do
        // PR #606).
        Instant first = Instant.now().truncatedTo(ChronoUnit.MICROS);

        inactive.recordMealPhotos(client, true, first);
        inactive.recordMealPhotos(client, false, first.minusSeconds(60));
        assertThat(inactive.mealPhotosOf(client)).contains(true);
        // Com o mesmo instante, vale o que chegou por último.
        inactive.recordMealPhotos(client, false, first);
        assertThat(inactive.mealPhotosOf(client)).contains(false);
        assertThat(inactive.mealPhotosOf(UUID.randomUUID())).isEmpty();

        UUID deleted = UUID.randomUUID();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, :at)")
                .param("id", deleted)
                .param("at", Timestamp.from(first))
                .update();
        inactive.recordMealPhotos(deleted, true, first);
        assertThat(inactive.mealPhotosOf(deleted)).isEmpty();
        // O evento posterior à exclusão vale: o id pode voltar como conta nova.
        inactive.recordMealPhotos(deleted, true, first.plusSeconds(1));
        assertThat(inactive.mealPhotosOf(deleted)).contains(true);
    }

    @Test
    void theMealPhotosTableRejectsADuplicateClientAndEmptyColumns() {
        UUID client = UUID.randomUUID();
        Timestamp now = Timestamp.from(Instant.now());
        String insert = "insert into client_meal_photos (client_id, has_photos, occurred_at) values (:id, :has, :at)";
        jdbc.sql(insert).param("id", client).param("has", true).param("at", now).update();

        // Uma linha por cliente: é o alvo do on conflict do upsert.
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", client)
                        .param("has", false)
                        .param("at", now)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("client_meal_photos_pkey");
        // Sem o estado, o cliente sumiria das listas do aviso e da exclusão sem erro.
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("has", null)
                        .param("at", now)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("has_photos");
        // Sem o instante, a comparação do upsert daria nulo, e a linha nunca mais seria atualizada.
        assertThatThrownBy(() -> jdbc.sql(insert)
                        .param("id", UUID.randomUUID())
                        .param("has", true)
                        .param("at", null)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("occurred_at");
    }

    @Test
    void theExportCarriesTheNoticesAndDeletingTheAccountErasesThem() throws Exception {
        String client = client("Ana", LAST_ACCESS);
        assessmentWithPhotos(client, "FRONT");
        mealPhotos(client, true);
        at(NOTICE_AT).notifyDue();

        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inactivePhotosNotices.length()").value(1))
                .andExpect(jsonPath("$.inactivePhotosNotices[0].lastAccessOn").value(LAST_ACCESS.toString()))
                .andExpect(jsonPath("$.inactivePhotosNotices[0].eraseOn").value(ERASE_ON.toString()))
                .andExpect(jsonPath("$.inactivePhotosNotices[0].sentAt").value(NOTICE_AT))
                .andExpect(jsonPath("$.hasMealPhotos").value(true));
        // Sem estado recebido do nutrition, a chave não vem (nem como nulo).
        String unknown = client("Lia", LAST_ACCESS);
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + unknown))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasKey("hasMealPhotos"))));

        mvc.perform(delete("/clients/me").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());

        assertThat(jdbc.sql("select count(*) from inactive_photos_notice where client_id = :id")
                        .param("id", UUID.fromString(client))
                        .query(Integer.class)
                        .single())
                .isZero();
        assertThat(jdbc.sql("select count(*) from client_meal_photos where client_id = :id")
                        .param("id", UUID.fromString(client))
                        .query(Integer.class)
                        .single())
                .isZero();
    }

    @Test
    void theErasureAndTheReadsTouchOnlyThatClient() throws Exception {
        String erased = client("Ana", LAST_ACCESS);
        String assessment = assessmentWithPhotos(erased, "FRONT");
        // Outro cliente com foto e com aviso, que ainda não chegou ao dia: nada dele sai nem aparece no outro.
        LocalDate otherPeriod = LocalDate.parse("2026-10-01");
        String other = client("Bia", otherPeriod);
        String otherAssessment = assessmentWithPhotos(other, "FRONT");
        notice(UUID.fromString(other), otherPeriod, LocalDate.parse("2027-04-01"));

        at(NOTICE_AT).notifyDue();
        at("2026-12-24T12:00:00Z").eraseDue();

        assertThat(photos(erased)).isZero();
        assertThat(storage.deleted).contains(objectKey(erased, assessment, "FRONT"));
        assertThat(photos(other)).isEqualTo(1);
        assertThat(storage.deleted).doesNotContain(objectKey(other, otherAssessment, "FRONT"));
        mvc.perform(get("/clients/me/assessments").header("Authorization", "Bearer conta-" + other))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].photosErasedForInactivityAt").value(org.hamcrest.Matchers.nullValue()));
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + erased))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inactivePhotosNotices.length()").value(1))
                .andExpect(jsonPath("$.inactivePhotosNotices[0].lastAccessOn").value(LAST_ACCESS.toString()));
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + other))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inactivePhotosNotices.length()").value(1))
                .andExpect(jsonPath("$.inactivePhotosNotices[0].lastAccessOn").value(otherPeriod.toString()));
    }

    /** As constraints da V27, por escrita direta. */
    @Test
    void theDatabaseRejectsANoticeOutsideTheRules() {
        UUID client = UUID.randomUUID();
        assertThatThrownBy(() -> notice(client, LAST_ACCESS, LAST_ACCESS))
                .isInstanceOf(DataIntegrityViolationException.class);
        notice(client, LAST_ACCESS, ERASE_ON);
        assertThatThrownBy(() -> notice(client, LAST_ACCESS, ERASE_ON))
                .isInstanceOf(DataIntegrityViolationException.class);
        // Sem o dia da exclusão, o aviso sumiria da lista em silêncio (erase_on <= hoje dá nulo).
        assertThatThrownBy(() -> jdbc.sql("""
                                insert into inactive_photos_notice (client_id, last_access_on, claimed_at)
                                values (:id, :lastAccess, now())
                                """)
                        .param("id", UUID.randomUUID())
                        .param("lastAccess", LAST_ACCESS)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("erase_on");
        assertThatThrownBy(() -> jdbc.sql("""
                                insert into inactive_photos_notice (client_id, last_access_on, erase_on)
                                values (:id, :lastAccess, :eraseOn)
                                """)
                        .param("id", UUID.randomUUID())
                        .param("lastAccess", LAST_ACCESS)
                        .param("eraseOn", ERASE_ON)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("claimed_at");
    }

    private void notice(UUID client, LocalDate lastAccessOn, LocalDate eraseOn) {
        jdbc.sql("""
                        insert into inactive_photos_notice (client_id, last_access_on, erase_on, claimed_at)
                        values (:id, :lastAccess, :eraseOn, now())
                        """)
                .param("id", client)
                .param("lastAccess", lastAccessOn)
                .param("eraseOn", eraseOn)
                .update();
    }
}

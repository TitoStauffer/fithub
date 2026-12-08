package com.fithub.nutrition;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.eventcontracts.EventContract;
import com.fithub.eventcontracts.EventContracts;
import com.fithub.nutrition.application.EraseDeletedClient;
import com.fithub.nutrition.domain.log.MealPhotoStorage;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.JwtDecoder;

/**
 * Consumo do {@code ContaExcluida} no nutrition (DEV-0163, ADR-012): o que é do cliente sai, inclusive as fotos do
 * prato no bucket; os planos da nutricionista ficam sem o id dele; o dado de outro cliente fica intacto; a reentrega
 * não falha; a lista de contas excluídas tem expurgo de 30 dias. Na mesma fila e no mesmo contexto, o
 * {@code FotosApagadasPorInatividade} (DEV-0299): saem só as fotos do prato, e os registros ficam.
 */
class AccountDeletionConsumerTest extends ServiceIntegrationTest {

    @Autowired
    RabbitTemplate rabbit;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EraseDeletedClient eraseDeletedClient;

    @Autowired
    RecordingStorage storage;

    @TestConfiguration
    static class Fakes {

        /** Este teste não chama a API: nenhum token é aceito. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                throw new BadJwtException("token inválido");
            };
        }

        @Bean
        @Primary
        RecordingStorage recordingStorage() {
            return new RecordingStorage();
        }
    }

    /** Bucket de mentira: guarda as chaves gravadas e as apagadas. */
    static class RecordingStorage implements MealPhotoStorage {

        final Set<String> stored = ConcurrentHashMap.newKeySet();
        final Set<String> deleted = ConcurrentHashMap.newKeySet();

        @Override
        public void delete(String objectKey) {
            stored.remove(objectKey);
            deleted.add(objectKey);
        }

        @Override
        public List<StoredKey> list(String prefix) {
            return stored.stream()
                    .filter(key -> key.startsWith(prefix))
                    .map(key -> new StoredKey(key, Instant.now()))
                    .toList();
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
    }

    /** Ids do que foi semeado para um cliente. */
    record Seeded(UUID client, UUID plan, String photoKey) {}

    private Seeded seed() {
        UUID client = UUID.randomUUID();
        UUID nutritionist = UUID.randomUUID();
        UUID plan = UUID.randomUUID();
        UUID version = UUID.randomUUID();
        jdbc.sql("""
                        insert into meal_plan (id, client_id, nutritionist_id, status, created_at, updated_at)
                        values (:id, :c, :n, 'PUBLISHED', now(), now())
                        """)
                .param("id", plan)
                .param("c", client)
                .param("n", nutritionist)
                .update();
        jdbc.sql("""
                        insert into meal_plan_version (id, plan_id, number, name, starts_on, published_at, created_at)
                        values (:id, :plan, 1, 'Plano A', date '2026-11-01', now(), now())
                        """).param("id", version).param("plan", plan).update();
        UUID log = UUID.randomUUID();
        String photoKey = "meal-logs/%s/%s/photo-%s".formatted(client, log, UUID.randomUUID());
        jdbc.sql("""
                        insert into meal_log (id, client_id, plan_id, version_id, version_number, meal_position,
                                              logged_on, status, created_at, updated_at, deviation, photo_key,
                                              photo_uploaded_at)
                        values (:id, :c, :plan, :v, 1, 0, date '2026-11-20', 'PARTIAL', now(), now(), 'comi pizza',
                                :key, now())
                        """)
                .param("id", log)
                .param("c", client)
                .param("plan", plan)
                .param("v", version)
                .param("key", photoKey)
                .update();
        jdbc.sql("insert into meal_log_substitution (log_id, item_position, alternative) values (:log, 0, 0)")
                .param("log", log)
                .update();
        jdbc.sql("""
                        insert into food_restriction (id, client_id, kind, description, terms, recorded_by, created_at,
                                                      updated_at)
                        values (:id, :c, 'ALLERGY', 'amendoim', array['amendoim'], :n, now(), now())
                        """)
                .param("id", UUID.randomUUID())
                .param("c", client)
                .param("n", nutritionist)
                .update();
        jdbc.sql("""
                        insert into client_link (link_id, client_id, professional_id, status, activated_at)
                        values (:id, :c, :n, 'ACTIVE', now())
                        """)
                .param("id", UUID.randomUUID())
                .param("c", client)
                .param("n", nutritionist)
                .update();
        jdbc.sql("insert into client (client_id, name, updated_at) values (:c, 'Ana Paciente', now())")
                .param("c", client)
                .update();
        storage.stored.add(photoKey);
        return new Seeded(client, plan, photoKey);
    }

    private int count(String sql, UUID id) {
        return jdbc.sql(sql).param("id", id).query(Integer.class).single();
    }

    /** Linhas do cliente em cada tabela que a exclusão deve esvaziar. */
    private List<Integer> leftovers(UUID client) {
        return List.of(
                count(
                        "select count(*) from meal_log_substitution where log_id in"
                                + " (select id from meal_log where client_id = :id)",
                        client),
                count("select count(*) from meal_log where client_id = :id", client),
                count("select count(*) from food_restriction where client_id = :id", client),
                count("select count(*) from meal_plan where client_id = :id", client),
                count("select count(*) from client_link where client_id = :id", client),
                count("select count(*) from client where client_id = :id", client));
    }

    private void publish(String eventId, UUID client) {
        String payload = """
                {"clientId": "%s", "occurredAt": "2026-11-25T12:00:00Z"}
                """.formatted(client);
        assertThat(EventContracts.validate(EventContract.ACCOUNT_DELETED_V1, payload))
                .isEmpty();
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.client",
                "client.account-deleted.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    private void publishInactivePhotos(String eventId, String payload) {
        MessageProperties properties = new MessageProperties();
        properties.setMessageId(eventId);
        properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
        rabbit.send(
                "fithub.client",
                "client.inactive-photos-erased.v1",
                new Message(payload.getBytes(StandardCharsets.UTF_8), properties));
    }

    /** A chave da foto do registro do dia, nula quando a foto saiu (o {@code single()} recusa o nulo). */
    private String photoKeyOf(UUID client, String day) {
        List<String> keys = jdbc.sql(
                        "select photo_key from meal_log where client_id = :c and logged_on = cast(:day as date)")
                .param("c", client)
                .param("day", day)
                .query(String.class)
                .list();
        assertThat(keys).hasSize(1);
        return keys.getFirst();
    }

    /** A marca da foto apagada por inatividade no registro do dia, nula sem ela. */
    private Instant erasedAtOf(UUID client, String day) {
        List<Timestamp> marks = jdbc.sql("""
                        select photo_erased_for_inactivity_at from meal_log
                         where client_id = :c and logged_on = cast(:day as date)
                        """)
                .param("c", client)
                .param("day", day)
                .query((row, index) -> row.getTimestamp(1))
                .list();
        assertThat(marks).hasSize(1);
        return marks.getFirst() == null ? null : marks.getFirst().toInstant();
    }

    /** Um segundo registro do cliente, com a foto confirmada em {@code uploadedAt}. */
    private String addLogWithPhoto(UUID client, UUID plan, Instant uploadedAt) {
        UUID version = jdbc.sql("select id from meal_plan_version where plan_id = :p")
                .param("p", plan)
                .query(UUID.class)
                .single();
        UUID log = UUID.randomUUID();
        String key = "meal-logs/%s/%s/photo-%s".formatted(client, log, UUID.randomUUID());
        jdbc.sql("""
                        insert into meal_log (id, client_id, plan_id, version_id, version_number, meal_position,
                                              logged_on, status, created_at, updated_at, photo_key, photo_uploaded_at)
                        values (:id, :c, :plan, :v, 1, 0, date '2026-11-21', 'DONE', now(), now(), :key, :at)
                        """)
                .param("id", log)
                .param("c", client)
                .param("plan", plan)
                .param("v", version)
                .param("key", key)
                .param("at", Timestamp.from(uploadedAt))
                .update();
        storage.stored.add(key);
        return key;
    }

    private void awaitProcessed(String eventId) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            Integer count = jdbc.sql("select count(*) from fithub_processed_event where event_id = cast(:id as uuid)")
                    .param("id", eventId)
                    .query(Integer.class)
                    .single();
            if (count > 0) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("O evento não foi processado.");
    }

    private void awaitDeleted(String key) throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
        while (System.nanoTime() < deadline) {
            if (storage.deleted.contains(key)) {
                return;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("A foto do prato não saiu do bucket.");
    }

    @Test
    void deletesAllClientDataIncludingPhotosAndThePlansLoseTheClientId() throws Exception {
        Seeded deleted = seed();
        Seeded other = seed();
        assertThat(leftovers(deleted.client())).containsExactly(1, 1, 1, 1, 1, 1);
        String eventId = UUID.randomUUID().toString();

        publish(eventId, deleted.client());
        awaitProcessed(eventId);
        awaitDeleted(deleted.photoKey());

        assertThat(leftovers(deleted.client())).containsOnly(0);
        assertThat(leftovers(other.client())).containsExactly(1, 1, 1, 1, 1, 1);
        assertThat(storage.stored).contains(other.photoKey());
        assertThat(storage.deleted).doesNotContain(other.photoKey());
        // O plano da nutricionista fica, com a versão, e o id do paciente trocado por outro que não é o de ninguém.
        UUID anonymous = jdbc.sql("select client_id from meal_plan where id = :id")
                .param("id", deleted.plan())
                .query(UUID.class)
                .single();
        assertThat(anonymous).isNotEqualTo(deleted.client()).isNotEqualTo(other.client());
        assertThat(count("select count(*) from meal_plan_version where plan_id = :id", deleted.plan()))
                .isEqualTo(1);
        assertThat(count("select count(*) from deleted_account where client_id = :id", deleted.client()))
                .isEqualTo(1);
    }

    @Test
    void aRedeliveryAndAnotherEventFromTheSameAccountDoNotFail() throws Exception {
        Seeded deleted = seed();
        String first = UUID.randomUUID().toString();
        String second = UUID.randomUUID().toString();

        publish(first, deleted.client());
        publish(first, deleted.client());
        publish(second, deleted.client());
        awaitProcessed(second);

        assertThat(leftovers(deleted.client())).containsOnly(0);
        assertThat(count("select count(*) from deleted_account where client_id = :id", deleted.client()))
                .isEqualTo(1);
    }

    @Test
    void theInactivityEventErasesOnlyTheMealPhotosOfThatClientUpToTheEventAndKeepsTheLogs() throws Exception {
        Seeded inactive = seed();
        Seeded other = seed();
        Instant occurredAt = Instant.now().plus(Duration.ofMinutes(1)).truncatedTo(ChronoUnit.SECONDS);
        // A foto mandada depois do evento é de quem voltou ao app.
        String newer = addLogWithPhoto(inactive.client(), inactive.plan(), occurredAt.plus(Duration.ofHours(1)));
        String payload = """
                {"clientId": "%s", "occurredAt": "%s"}
                """.formatted(inactive.client(), occurredAt);
        assertThat(EventContracts.validate(EventContract.INACTIVE_PHOTOS_ERASED_V1, payload))
                .isEmpty();
        String eventId = UUID.randomUUID().toString();

        publishInactivePhotos(eventId, payload);
        publishInactivePhotos(eventId, payload);
        awaitProcessed(eventId);
        awaitDeleted(inactive.photoKey());

        assertThat(photoKeyOf(inactive.client(), "2026-11-20")).isNull();
        assertThat(count(
                        "select count(*) from meal_log where client_id = :id and photo_uploaded_at is not null"
                                + " and photo_key is null",
                        inactive.client()))
                .isZero();
        assertThat(photoKeyOf(inactive.client(), "2026-11-21")).isEqualTo(newer);
        assertThat(photoKeyOf(other.client(), "2026-11-20")).isEqualTo(other.photoKey());
        // Só o registro que perdeu a foto ganha a marca, com o instante do evento (DEV-0311).
        assertThat(erasedAtOf(inactive.client(), "2026-11-20")).isEqualTo(occurredAt);
        assertThat(erasedAtOf(inactive.client(), "2026-11-21")).isNull();
        assertThat(erasedAtOf(other.client(), "2026-11-20")).isNull();
        // Os registros continuam, com o desvio e as trocas; nada mais do cliente sai.
        assertThat(count(
                        "select count(*) from meal_log where client_id = :id and deviation = 'comi pizza'",
                        inactive.client()))
                .isEqualTo(1);
        assertThat(leftovers(inactive.client())).containsExactly(1, 2, 1, 1, 1, 1);
        assertThat(storage.stored).contains(newer, other.photoKey()).doesNotContain(inactive.photoKey());
        assertThat(storage.deleted).doesNotContain(newer, other.photoKey());
        // O estado novo das fotos do prato vai para o outbox (DEV-0312): a foto mandada depois do evento continua.
        List<String> changes = jdbc.sql("""
                        select payload::text from fithub_outbox_event
                         where routing_key = 'nutrition.meal-photos-changed.v1' and payload ->> 'clientId' = :client
                        """)
                .param("client", inactive.client().toString())
                .query(String.class)
                .list();
        assertThat(changes).hasSize(1);
        assertThat(EventContracts.validate(EventContract.MEAL_PHOTOS_CHANGED_V1, changes.getFirst()))
                .isEmpty();
        assertThat(changes.getFirst()).contains("\"hasPhotos\": true");
    }

    @Test
    void thePurgeRemovesFromTheListOnlyThoseErasedMoreThan30DaysAgo() {
        Instant now = Instant.now();
        UUID old = insertDeleted(now.minus(Duration.ofDays(31)));
        UUID recent = insertDeleted(now.minus(Duration.ofDays(29)));

        eraseDeletedClient.purgeDeletedAccounts();

        assertThat(count("select count(*) from deleted_account where client_id = :id", old))
                .isZero();
        assertThat(count("select count(*) from deleted_account where client_id = :id", recent))
                .isEqualTo(1);
    }

    private UUID insertDeleted(Instant at) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into deleted_account (client_id, deleted_at) values (:id, :at)")
                .param("id", id)
                .param("at", Timestamp.from(at))
                .update();
        return id;
    }
}

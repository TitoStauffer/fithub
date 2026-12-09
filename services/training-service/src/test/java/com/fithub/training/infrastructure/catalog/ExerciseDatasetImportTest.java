package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.testing.service.ServiceIntegrationTest;
import com.fithub.training.application.ExerciseMediaStorage;
import com.fithub.training.application.ExerciseSourceUnavailableException;
import com.fithub.training.application.ImportExerciseDataset;
import com.fithub.training.domain.exercise.Attribution;
import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.exercise.ExerciseSearch;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;

/**
 * Importação do exercises-dataset (DEV-0207, ADR-018) contra o Postgres e o SeaweedFS reais, com uma amostra
 * fictícia escrita aqui (nenhum dado nem GIF do conjunto): importação, reimportação, mapeamento, mídia desligada, falha
 * no meio e o wger aposentado. A importação é montada à mão, sem configuração própria do Spring, para não subir outro
 * contexto (aprendizado pool-de-conexoes-por-contexto).
 */
class ExerciseDatasetImportTest extends ServiceIntegrationTest {

    private static final Instant FIRST_RUN = Instant.parse("2026-12-09T10:00:00Z");
    private static final Instant SECOND_RUN = Instant.parse("2026-12-10T10:00:00Z");
    private static final String HOSTED =
            "/fithub-exercise-media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.gif";

    static final GenericContainer<?> SEAWEEDFS = new GenericContainer<>("chrislusf/seaweedfs:4.54")
            .withCommand("server -s3 -dir=/data -master.telemetry=false")
            .withEnv("AWS_ACCESS_KEY_ID", "fithub-test")
            .withEnv("AWS_SECRET_ACCESS_KEY", "fithub-test-secret")
            .withExposedPorts(8333)
            .waitingFor(Wait.forHttp("/healthz").forPort(8333));

    static {
        SEAWEEDFS.start();
    }

    @Autowired
    ExerciseRepository exercises;

    @Autowired
    JdbcClient jdbc;

    @TempDir
    Path work;

    private Path clone;
    private Path translations;

    /** Ids externos únicos por teste: o banco é compartilhado entre as classes de teste. */
    private long base;

    @BeforeEach
    void createClone() throws IOException {
        base = ThreadLocalRandom.current().nextLong(1_000_000, 1_000_000_000L) * 10;
        clone = Files.createDirectories(work.resolve("clone"));
        Files.createDirectories(clone.resolve("data"));
        Files.createDirectories(clone.resolve("videos"));
        translations = Files.createDirectories(work.resolve("traducao"));
    }

    private static String endpoint() {
        return "http://%s:%d".formatted(SEAWEEDFS.getHost(), SEAWEEDFS.getMappedPort(8333));
    }

    private static S3ExerciseMediaStorage bucket() {
        return new S3ExerciseMediaStorage(endpoint(), "us-east-1", "fithub-test", "fithub-test-secret");
    }

    private ImportExerciseDataset importer(Instant now, ExerciseMediaStorage storage) {
        ExerciseDatasetSettings settings =
                new ExerciseDatasetSettings(true, clone.toString(), true, translations.toUri() + "pt-BR.*.json");
        return new ImportExerciseDataset(
                exercises, new ExerciseDatasetFiles(settings), storage, Clock.fixed(now, ZoneOffset.UTC));
    }

    private ImportExerciseDataset importer(Instant now) {
        return importer(now, bucket());
    }

    private String id(int n) {
        return Long.toString(base + n);
    }

    private Exercise imported(int n) {
        return exercises.findByExternalId("exercises-dataset", id(n)).orElseThrow();
    }

    /** Um item no formato do {@code data/exercises.json}, com campos fictícios. */
    private String item(int n, String equipment, String target) {
        return """
                {"id": "%s", "name": "fictional move %d", "category": "chest", "body_part": "chest",
                 "equipment": "%s", "target": "%s", "muscle_group": "triceps", "secondary_muscles": ["triceps"],
                 "instructions": {"en": "Do it."}, "instruction_steps": {"en": ["Do it."]},
                 "image": "images/%s.jpg", "gif_url": "videos/%s.gif", "media_id": "abc",
                 "attribution": "fictional"}
                """.formatted(id(n), n, equipment, target, id(n), id(n));
    }

    private void dataset(String... items) throws IOException {
        Files.writeString(
                clone.resolve("data/exercises.json"), "[" + String.join(",", items) + "]", StandardCharsets.UTF_8);
    }

    private String translation(int n, String name, String... steps) {
        StringBuilder json = new StringBuilder();
        for (String step : steps) {
            json.append(json.isEmpty() ? "" : ",").append('"').append(step).append('"');
        }
        return "{\"id\": \"%s\", \"nameEn\": \"fictional move %d\", \"name\": \"%s\", \"steps\": [%s]}"
                .formatted(id(n), n, name, json);
    }

    private void portuguese(String... translated) throws IOException {
        Files.writeString(
                translations.resolve("pt-BR.1.json"),
                "[\n" + String.join(",\n", translated) + "\n]",
                StandardCharsets.UTF_8);
    }

    private byte[] gif(int n) throws IOException {
        byte[] bytes = ExerciseDatasetFilesTest.GIF.clone();
        bytes[bytes.length - 2] = (byte) n;
        Files.write(clone.resolve("videos/" + id(n) + ".gif"), bytes);
        return bytes;
    }

    private static byte[] stored(String path) {
        try (S3Client client = S3Client.builder()
                .endpointOverride(URI.create(endpoint()))
                .region(Region.US_EAST_1)
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create("fithub-test", "fithub-test-secret")))
                .serviceConfiguration(
                        S3Configuration.builder().pathStyleAccessEnabled(true).build())
                .httpClient(UrlConnectionHttpClient.create())
                .build()) {
            ResponseBytes<GetObjectResponse> object = client.getObjectAsBytes(GetObjectRequest.builder()
                    .bucket(S3ExerciseMediaStorage.BUCKET)
                    .key(path.substring(path.lastIndexOf('/') + 1))
                    .build());
            assertThat(object.response().contentType()).isEqualTo("image/gif");
            return object.asByteArray();
        }
    }

    @Test
    void importsEachItemWithThePortugueseTextTheMappingAndTheCredit() throws IOException {
        dataset(
                item(1, "barbell", "pectorals"),
                item(2, "stability ball", "abs"),
                // Sem tradução e com um alvo fora da tabela: os dois são pulados.
                item(3, "cable", "lats"),
                item(4, "dumbbell", "hip flexors"));
        portuguese(
                translation(1, "Supino fictício", "Deite no banco.", "Empurre a barra."),
                translation(2, "Abdominal fictício na bola", "Contraia."),
                translation(4, "Elevação fictícia", "Suba."));

        ImportExerciseDataset.Result result = importer(FIRST_RUN).run(false);

        assertThat(result.created()).isEqualTo(2);
        assertThat(result.skipped()).isEqualTo(2);
        assertThat(result.mediaStored()).isZero();
        Exercise bench = imported(1);
        assertThat(bench.kind()).isEqualTo(Exercise.Kind.CATALOG);
        assertThat(bench.name()).isEqualTo("Supino fictício");
        assertThat(bench.instructions()).isEqualTo("1. Deite no banco.\n2. Empurre a barra.");
        assertThat(bench.muscleGroups()).containsExactly(MuscleGroup.CHEST);
        assertThat(bench.equipment()).isEqualTo(Equipment.BARBELL);
        assertThat(bench.attribution())
                .isEqualTo(new Attribution("exercises-dataset", id(1), "MIT", "Hasan Emir Yıldırım"));
        assertThat(bench.createdAt()).isEqualTo(FIRST_RUN);
        assertThat(imported(2).equipment()).isEqualTo(Equipment.OTHER);
        assertThat(imported(2).muscleGroups()).containsExactly(MuscleGroup.ABS);
        assertThat(exercises.findByExternalId("exercises-dataset", id(3))).isEmpty();
        assertThat(exercises.findByExternalId("exercises-dataset", id(4))).isEmpty();
    }

    @Test
    void withTheMediaOnTheGifGoesToTheBucketAndTheExerciseKeepsItsPath() throws IOException {
        dataset(item(1, "barbell", "pectorals"), item(2, "dumbbell", "biceps"));
        portuguese(translation(1, "Supino fictício", "Empurre."), translation(2, "Rosca fictícia", "Suba."));
        byte[] benchGif = gif(1);
        // O GIF do item 2 falta no clone: ele entra sem mídia.

        ImportExerciseDataset.Result result = importer(FIRST_RUN).run(true);

        assertThat(result.mediaStored()).isEqualTo(1);
        Exercise bench = imported(1);
        assertThat(bench.mediaUrl()).matches(HOSTED);
        assertThat(stored(bench.mediaUrl())).isEqualTo(benchGif);
        assertThat(bench.attribution().mediaLicense()).isEqualTo("Gym visual");
        assertThat(bench.attribution().mediaAuthor()).isEqualTo("© Gym visual — https://gymvisual.com/");
        assertThat(imported(2).mediaUrl()).isNull();
        assertThat(imported(2).attribution().hasMediaCredit()).isFalse();
    }

    @Test
    void withTheMediaOffTheTextEntersAndNoGifIsSent() throws IOException {
        dataset(item(1, "barbell", "pectorals"));
        portuguese(translation(1, "Supino fictício", "Empurre."));
        gif(1);
        AtomicInteger sent = new AtomicInteger();

        importer(FIRST_RUN, file -> {
                    sent.incrementAndGet();
                    return bucket().store(file);
                })
                .run(false);

        assertThat(sent).hasValue(0);
        assertThat(imported(1).mediaUrl()).isNull();
        assertThat(imported(1).attribution().hasMediaCredit()).isFalse();

        // Ligada depois, a mídia entra no exercício que já existia, sem duplicá-lo.
        ImportExerciseDataset.Result later = importer(SECOND_RUN).run(true);
        assertThat(later.updated()).isEqualTo(1);
        assertThat(imported(1).mediaUrl()).matches(HOSTED);
    }

    @Test
    void runningAgainDoesNotDuplicateKeepsTheGifAndUpdatesOnlyWhatChanged() throws IOException {
        dataset(item(1, "barbell", "pectorals"), item(2, "dumbbell", "biceps"));
        portuguese(translation(1, "Supino fictício", "Empurre."), translation(2, "Rosca fictícia", "Suba."));
        gif(1);
        gif(2);
        importer(FIRST_RUN).run(true);
        Exercise bench = imported(1);
        String curlMedia = imported(2).mediaUrl();

        portuguese(translation(1, "Supino reto fictício", "Empurre."), translation(2, "Rosca fictícia", "Suba."));
        ImportExerciseDataset.Result second = importer(SECOND_RUN).run(true);

        assertThat(second.created()).isZero();
        assertThat(second.updated()).isEqualTo(1);
        assertThat(second.unchanged()).isEqualTo(1);
        // O GIF sobe uma vez só: nada novo no bucket, e o caminho é o mesmo.
        assertThat(second.mediaStored()).isZero();
        Exercise updated = imported(1);
        assertThat(updated.id()).isEqualTo(bench.id());
        assertThat(updated.name()).isEqualTo("Supino reto fictício");
        assertThat(updated.mediaUrl()).isEqualTo(bench.mediaUrl());
        assertThat(updated.createdAt()).isEqualTo(FIRST_RUN);
        assertThat(updated.updatedAt()).isEqualTo(SECOND_RUN);
        assertThat(imported(2).updatedAt()).isEqualTo(FIRST_RUN);
        assertThat(imported(2).mediaUrl()).isEqualTo(curlMedia);

        // Com a mídia desligada, a que já foi gravada continua; e o item que sai do conjunto não é apagado.
        dataset(item(2, "dumbbell", "biceps"));
        importer(SECOND_RUN).run(false);
        assertThat(imported(1).name()).isEqualTo("Supino reto fictício");
        assertThat(imported(2).mediaUrl()).isEqualTo(curlMedia);
    }

    @Test
    void aFailureInTheMiddleKeepsWhatWasImportedAndDoesNotRetireTheWger() throws IOException {
        Exercise wger = wger("Remada do wger");
        dataset(item(1, "barbell", "pectorals"), item(2, "dumbbell", "biceps"), item(3, "cable", "lats"));
        portuguese(
                translation(1, "Supino fictício", "Empurre."),
                translation(2, "Rosca fictícia", "Suba."),
                translation(3, "Puxada fictícia", "Puxe."));
        gif(1);
        gif(2);
        gif(3);
        // O armazenamento cai no segundo GIF, depois de o primeiro exercício já estar gravado.
        AtomicInteger calls = new AtomicInteger();
        ExerciseMediaStorage failsOnTheSecond = file -> {
            if (calls.incrementAndGet() == 2) {
                throw new IllegalStateException("armazenamento fora do ar");
            }
            return bucket().store(file);
        };

        assertThatThrownBy(() -> importer(FIRST_RUN, failsOnTheSecond).run(true))
                .isInstanceOf(IllegalStateException.class);

        assertThat(imported(1).mediaUrl()).matches(HOSTED);
        // O exercício do GIF que falhou não foi gravado, nem com um caminho que não existe no bucket.
        assertThat(exercises.findByExternalId("exercises-dataset", id(2))).isEmpty();
        assertThat(exercises.findByExternalId("exercises-dataset", id(3))).isEmpty();
        // Sem o conjunto inteiro, o wger continua no catálogo.
        assertThat(exercises.findById(wger.id()).orElseThrow().archived()).isFalse();

        ImportExerciseDataset.Result again = importer(SECOND_RUN).run(true);
        assertThat(again.created()).isEqualTo(2);
        assertThat(again.unchanged()).isEqualTo(1);
        assertThat(again.mediaStored()).isEqualTo(2);
        assertThat(imported(2).mediaUrl()).matches(HOSTED);
        assertThat(exercises.findById(wger.id()).orElseThrow().archivedAt()).isEqualTo(SECOND_RUN);
    }

    @Test
    void aBrokenDatasetStopsBeforeChangingAnything() throws IOException {
        Exercise wger = wger("Remada do wger");
        Files.writeString(clone.resolve("data/exercises.json"), "[{\"id\": ", StandardCharsets.UTF_8);
        portuguese(translation(1, "Supino fictício", "Empurre."));

        assertThatThrownBy(() -> importer(FIRST_RUN).run(true)).isInstanceOf(ExerciseSourceUnavailableException.class);
        assertThat(exercises.findById(wger.id()).orElseThrow().archived()).isFalse();
    }

    @Test
    void whenEveryItemIsSkippedTheWgerStaysInTheCatalog() throws IOException {
        Exercise wger = wger("Crucifixo do wger");
        // A tradução não bate com o id do clone (outro commit do conjunto): o único item é pulado.
        dataset(item(1, "barbell", "pectorals"));
        portuguese(translation(9, "Supino fictício", "Empurre."));

        ImportExerciseDataset.Result result = importer(FIRST_RUN).run(false);

        assertThat(result.skipped()).isEqualTo(1);
        assertThat(result.retired()).isZero();
        assertThat(exercises.findById(wger.id()).orElseThrow().archived()).isFalse();
    }

    @Test
    void theWgerExercisesOutsideAnyPlanAreArchivedAndTheOnesInAPlanStay() throws IOException {
        Exercise unused = wger("Supino do wger");
        Exercise inAPlan = wger("Agachamento do wger");
        Exercise asAlternative = wger("Leg press do wger");
        Exercise otherSource = catalog("outra-base", "Remada de outra base");
        Exercise own = Exercise.newOwn(
                UUID.randomUUID(),
                "Rosca própria",
                Set.of(MuscleGroup.BICEPS),
                Equipment.DUMBBELL,
                null,
                null,
                FIRST_RUN);
        exercises.save(own);
        planWith(inAPlan.id(), asAlternative.id());
        dataset(item(1, "barbell", "pectorals"));
        portuguese(translation(1, "Supino fictício", "Empurre."));

        ImportExerciseDataset.Result first = importer(FIRST_RUN).run(false);

        assertThat(first.retired()).isPositive();
        Exercise archived = exercises.findById(unused.id()).orElseThrow();
        assertThat(archived.archivedAt()).isEqualTo(FIRST_RUN);
        // Arquivado sai da busca, mas continua legível por id.
        assertThat(exercises
                        .search(new ExerciseSearch("Supino do wger", null, null, 0, 20), null)
                        .items())
                .extracting(Exercise::id)
                .doesNotContain(unused.id());
        assertThat(exercises.findById(inAPlan.id()).orElseThrow().archived()).isFalse();
        assertThat(exercises.findById(asAlternative.id()).orElseThrow().archived())
                .isFalse();
        assertThat(exercises.findById(otherSource.id()).orElseThrow().archived())
                .isFalse();
        assertThat(exercises.findById(own.id()).orElseThrow().archived()).isFalse();
        assertThat(imported(1).archived()).isFalse();

        // De novo: ninguém mais é arquivado, e a data de quem já foi continua a da primeira vez.
        ImportExerciseDataset.Result second = importer(SECOND_RUN).run(false);
        assertThat(second.retired()).isZero();
        assertThat(exercises.findById(unused.id()).orElseThrow().archivedAt()).isEqualTo(FIRST_RUN);
    }

    @Test
    void theJobRunsTheImportWithTheConfiguredMedia() throws IOException {
        dataset(item(1, "barbell", "pectorals"));
        portuguese(translation(1, "Supino fictício", "Empurre."));
        gif(1);
        ExerciseDatasetSettings settings =
                new ExerciseDatasetSettings(true, clone.toString(), false, translations.toUri() + "pt-BR.*.json");

        assertThat(new ExerciseDatasetImportJob(importer(FIRST_RUN), settings).runSafely())
                .isTrue();
        assertThat(imported(1).mediaUrl()).isNull();
    }

    /** As CHECKs da V25 recusam sem passar pelo domínio. */
    @Test
    void theDatabaseAcceptsAHostedGifAndArchivingOnlyOnAnImportedExercise() {
        String path = "/fithub-exercise-media/0b4c7a52-6f1e-4a3e-9d2b-3c8e5f7a9b10.gif";
        for (Row row : new Row[] {
            // O caminho do bucket só no item importado, e só no formato <uuid>.gif.
            new Row("OWN", path, false, false, "ck_exercise_media_https"),
            new Row("CATALOG", "/fithub-exercise-media/supino.gif", true, false, "ck_exercise_media_https"),
            new Row(
                    "CATALOG",
                    "/fithub-photos/0b4c7a52-6f1e-4a3e-9d2b-3c8e5f7a9b10.gif",
                    true,
                    false,
                    "ck_exercise_media_https"),
            // O catálogo sem origem não se arquiva.
            new Row("CATALOG", null, false, true, "ck_exercise_archived_own"),
            // Aceitos: GIF do bucket no importado, importado arquivado e próprio arquivado.
            new Row("CATALOG", path, true, false, null),
            new Row("CATALOG", null, true, true, null),
            new Row("OWN", null, false, true, null)
        }) {
            JdbcClient.StatementSpec statement = directInsert(row);
            if (row.constraint() == null) {
                assertThat(statement.update()).as(row.toString()).isEqualTo(1);
            } else {
                assertThatThrownBy(statement::update)
                        .as(row.toString())
                        .isInstanceOf(DataIntegrityViolationException.class)
                        .hasMessageContaining(row.constraint());
            }
        }
    }

    /** Uma linha gravada direto na tabela, sem passar pelo domínio, e a constraint que deve recusá-la (ou nenhuma). */
    private record Row(String kind, String media, boolean imported, boolean archived, String constraint) {}

    private JdbcClient.StatementSpec directInsert(Row row) {
        boolean mediaCredit = row.imported() && row.media() != null;
        return jdbc.sql("""
                        insert into exercise (id, kind, owner_id, name, equipment, media_url, external_source,
                            external_id, license, license_author, media_license, media_author, created_at, updated_at,
                            archived_at)
                        values (:id, :kind, :owner, 'Supino', 'BARBELL', :media, :source, :externalId, :license,
                            :author, :mediaLicense, :mediaAuthor, now(), now(), :archived)
                        """)
                .param("id", UUID.randomUUID())
                .param("kind", row.kind())
                .param("owner", "OWN".equals(row.kind()) ? UUID.randomUUID() : null)
                .param("media", row.media())
                .param("source", row.imported() ? "exercises-dataset" : null)
                .param("externalId", row.imported() ? UUID.randomUUID().toString() : null)
                .param("license", row.imported() ? "MIT" : null)
                .param("author", row.imported() ? "autor" : null)
                .param("mediaLicense", mediaCredit ? "Gym visual" : null)
                .param("mediaAuthor", mediaCredit ? "Gym visual" : null)
                .param("archived", row.archived() ? Timestamp.from(FIRST_RUN) : null);
    }

    private Exercise wger(String name) {
        return catalog("wger", name);
    }

    private Exercise catalog(String source, String name) {
        Exercise exercise = new Exercise(
                UUID.randomUUID(),
                Exercise.Kind.CATALOG,
                null,
                name,
                Set.of(MuscleGroup.BACK),
                Equipment.BARBELL,
                null,
                null,
                new Attribution(source, UUID.randomUUID().toString(), "CC-BY-SA 4", "wger.de"),
                FIRST_RUN,
                FIRST_RUN);
        exercises.save(exercise);
        return exercise;
    }

    /** Uma ficha com um item e uma alternativa dele, gravada direto no banco. */
    private void planWith(UUID itemExercise, UUID alternativeExercise) {
        UUID plan = UUID.randomUUID();
        UUID version = UUID.randomUUID();
        jdbc.sql("""
                        insert into workout_plan (id, client_id, personal_id, status, created_at, updated_at)
                        values (:id, :client, :personal, 'DRAFT', now(), now())
                        """)
                .param("id", plan)
                .param("client", UUID.randomUUID())
                .param("personal", UUID.randomUUID())
                .update();
        jdbc.sql("""
                        insert into workout_plan_version (id, plan_id, number, name, starts_on, validity_weeks,
                            created_at)
                        values (:id, :plan, 1, 'Ficha', current_date, 4, now())
                        """).param("id", version).param("plan", plan).update();
        jdbc.sql("insert into workout_division (version_id, position, letter) values (:version, 0, 'A')")
                .param("version", version)
                .update();
        jdbc.sql("""
                        insert into workout_item (version_id, division_position, position, exercise_id, sets,
                            reps_min, reps_max)
                        values (:version, 0, 0, :exercise, 3, 10, 10)
                        """).param("version", version).param("exercise", itemExercise).update();
        jdbc.sql("""
                        insert into workout_item_alternative (version_id, division_position, item_position, position,
                            exercise_id)
                        values (:version, 0, 0, 0, :exercise)
                        """)
                .param("version", version)
                .param("exercise", alternativeExercise)
                .update();
    }
}

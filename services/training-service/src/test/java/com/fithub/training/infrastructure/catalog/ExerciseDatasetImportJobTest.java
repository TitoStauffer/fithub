package com.fithub.training.infrastructure.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.training.application.ExerciseDatasetSource;
import com.fithub.training.application.ExerciseSourceUnavailableException;
import com.fithub.training.application.ImportExerciseDataset;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * Job da importação do exercises-dataset (DEV-0207), sem Spring: desligado não lê nada; ligado, roda numa thread à
 * parte; a falha vai para o log sem escapar. A importação de verdade está no {@code ExerciseDatasetImportTest}.
 */
class ExerciseDatasetImportJobTest {

    private final AtomicInteger reads = new AtomicInteger();

    /** Uma importação cuja fonte só conta a leitura e falha como um clone ausente. */
    private ImportExerciseDataset failingImport() {
        ExerciseDatasetSource source = new ExerciseDatasetSource() {
            @Override
            public String name() {
                return "teste";
            }

            @Override
            public void forEach(Consumer<Entry> consumer) {
                reads.incrementAndGet();
                throw new ExerciseSourceUnavailableException("Informe a pasta do clone do exercises-dataset.");
            }
        };
        return new ImportExerciseDataset(
                null,
                source,
                gif -> {
                    throw new AssertionError("nada sobe sem item");
                },
                Clock.systemUTC());
    }

    private ExerciseDatasetImportJob job(boolean enabled) {
        return new ExerciseDatasetImportJob(
                failingImport(), new ExerciseDatasetSettings(enabled, null, false, "classpath*:catalog/nada.*.json"));
    }

    @Test
    void theDisabledJobReadsNothingAndTheEnabledOneRunsInTheBackground() throws InterruptedException {
        job(false).onReady();
        Thread.sleep(300);
        assertThat(reads).hasValue(0);

        job(true).onReady();
        Instant deadline = Instant.now().plus(Duration.ofSeconds(5));
        while (reads.get() == 0 && Instant.now().isBefore(deadline)) {
            Thread.sleep(20);
        }
        assertThat(reads).hasValue(1);
    }

    @Test
    void aFailureGoesToTheLogWithoutEscaping() {
        assertThat(job(true).runSafely()).isFalse();
        assertThat(reads).hasValue(1);
    }
}

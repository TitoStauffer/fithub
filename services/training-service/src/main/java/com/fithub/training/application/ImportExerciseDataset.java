package com.fithub.training.application;

import com.fithub.training.domain.exercise.Attribution;
import com.fithub.training.domain.exercise.Exercise;
import com.fithub.training.domain.exercise.ExerciseRepository;
import com.fithub.training.domain.exercise.InvalidExerciseException;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Copia o exercises-dataset para o catálogo local, com o texto em português e o GIF no bucket das mídias (DEV-0207,
 * ADR-018). Pode rodar de novo: atualiza pelo id externo (fonte + id), não duplica e não apaga exercício.
 *
 * <p>Depois de importar o conjunto inteiro, aposenta o wger na mesma execução: os exercícios dele que não estão em
 * ficha são arquivados (saem da busca), e os que estão continuam. Se a importação falha no meio, o wger fica como
 * estava, para o catálogo nunca ficar vazio.
 *
 * <p>Decisões do Agent na ausência do Tito, para revisão: o GIF sobe uma vez só (um exercício que já tem a mídia a
 * mantém, mesmo com a mídia desligada); o item que o domínio recusa é pulado e só contado, sem enviar o GIF dele.
 */
@Service
public class ImportExerciseDataset {

    /** A base aposentada pelo conjunto (ADR-018). */
    static final String RETIRED_SOURCE = "wger";

    private final ExerciseRepository exercises;
    private final ExerciseDatasetSource source;
    private final ExerciseMediaStorage media;
    private final Clock clock;

    public ImportExerciseDataset(
            ExerciseRepository exercises, ExerciseDatasetSource source, ExerciseMediaStorage media, Clock clock) {
        this.exercises = exercises;
        this.source = source;
        this.media = media;
        this.clock = clock;
    }

    /** Contagem de uma execução, para o log (sem dado pessoal). */
    public record Result(int created, int updated, int unchanged, int skipped, int mediaStored, int retired) {}

    /**
     * Importa o conjunto inteiro e arquiva o que sobrou do wger.
     *
     * @param mediaEnabled se os GIFs sobem para o bucket; desligado, o texto entra sem a mídia
     * @throws ExerciseSourceUnavailableException quando o conjunto falta ou está fora do formato
     * @throws RuntimeException quando o armazenamento ou o banco falham; o que foi gravado antes continua valendo
     */
    public Result run(boolean mediaEnabled) {
        int[] counts = new int[Outcome.values().length];
        int[] stored = {0};
        source.forEach(entry -> counts[importOne(entry, mediaEnabled, stored).ordinal()]++);
        // Com tudo pulado (clone de outro commit, tradução que não bate com os ids), o wger fica: arquivá-lo deixaria
        // o catálogo vazio para o personal.
        boolean anyImported = counts[Outcome.CREATED.ordinal()]
                        + counts[Outcome.UPDATED.ordinal()]
                        + counts[Outcome.UNCHANGED.ordinal()]
                > 0;
        int retired = anyImported ? exercises.archiveUnusedFrom(RETIRED_SOURCE, clock.instant()) : 0;
        return new Result(
                counts[Outcome.CREATED.ordinal()],
                counts[Outcome.UPDATED.ordinal()],
                counts[Outcome.UNCHANGED.ordinal()],
                counts[Outcome.SKIPPED.ordinal()],
                stored[0],
                retired);
    }

    private enum Outcome {
        CREATED,
        UPDATED,
        UNCHANGED,
        SKIPPED
    }

    private Outcome importOne(ExerciseDatasetSource.Entry entry, boolean mediaEnabled, int[] stored) {
        // Sem id externo, a atribuição recusa o item abaixo, e ele é pulado.
        Instant now = clock.instant();
        Optional<Exercise> existing = exercises.findByExternalId(source.name(), entry.externalId());
        // A mídia já gravada continua: cada envio ganha um nome novo, e reenviar só deixaria arquivos órfãos.
        String mediaPath = existing.map(Exercise::mediaUrl).orElse(null);
        Exercise candidate;
        try {
            candidate = exercise(entry, existing, mediaPath, now);
        } catch (InvalidExerciseException invalid) {
            return Outcome.SKIPPED;
        }
        if (mediaPath == null && mediaEnabled && entry.gif() != null) {
            // O caminho só entra no exercício depois do envio confirmado: a borda guarda em cache até a resposta de
            // erro, e o app nunca pode pedir um GIF que ainda não existe (ADR-018).
            candidate = exercise(entry, existing, media.store(entry.gif()), now);
            stored[0]++;
        }
        if (existing.isEmpty()) {
            exercises.save(candidate);
            return Outcome.CREATED;
        }
        // Mesmo conteúdo (com as datas de antes): nada muda, nem a data de atualização.
        if (candidate.equals(existing.get())) {
            return Outcome.UNCHANGED;
        }
        exercises.save(exercise(entry, existing, candidate.mediaUrl(), now, now));
        return Outcome.UPDATED;
    }

    private Exercise exercise(
            ExerciseDatasetSource.Entry entry, Optional<Exercise> existing, String mediaPath, Instant now) {
        return exercise(
                entry,
                existing,
                mediaPath,
                now,
                existing.map(Exercise::updatedAt).orElse(now));
    }

    private Exercise exercise(
            ExerciseDatasetSource.Entry entry,
            Optional<Exercise> existing,
            String mediaPath,
            Instant now,
            Instant updatedAt) {
        boolean withMedia = mediaPath != null;
        return new Exercise(
                existing.map(Exercise::id).orElseGet(UUID::randomUUID),
                Exercise.Kind.CATALOG,
                null,
                entry.name(),
                entry.muscleGroups(),
                entry.equipment(),
                entry.instructions(),
                mediaPath,
                new Attribution(
                        source.name(),
                        entry.externalId(),
                        entry.license(),
                        entry.author(),
                        withMedia ? entry.mediaLicense() : null,
                        withMedia ? entry.mediaAuthor() : null),
                existing.map(Exercise::createdAt).orElse(now),
                updatedAt,
                existing.map(Exercise::archivedAt).orElse(null));
    }
}

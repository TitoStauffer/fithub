package com.fithub.training.infrastructure.catalog;

import com.fithub.training.application.ExerciseSourceUnavailableException;
import com.fithub.training.application.ImportExerciseDataset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Dispara a importação do exercises-dataset na subida do serviço, quando ligada (DEV-0207). Roda numa thread à parte,
 * depois que o serviço já está no ar, como a do wger (DEV-0054): a falha não impede a subida nem apaga o que foi
 * importado antes.
 */
@Component
class ExerciseDatasetImportJob {

    private static final Logger log = LoggerFactory.getLogger(ExerciseDatasetImportJob.class);

    private final ImportExerciseDataset importDataset;
    private final ExerciseDatasetSettings settings;

    ExerciseDatasetImportJob(ImportExerciseDataset importDataset, ExerciseDatasetSettings settings) {
        this.importDataset = importDataset;
        this.settings = settings;
    }

    @EventListener(ApplicationReadyEvent.class)
    void onReady() {
        if (settings.enabled()) {
            Thread.ofVirtual().name("exercise-dataset-import").start(this::runSafely);
        }
    }

    /** Nunca lança: a falha vai para o log, só com o tipo do erro e a mensagem nossa. */
    boolean runSafely() {
        try {
            ImportExerciseDataset.Result result = importDataset.run(settings.mediaEnabled());
            log.info(
                    "Importação do exercises-dataset concluída (mídia {}): {} novos, {} atualizados, {} sem mudança,"
                            + " {} pulados, {} GIFs enviados, {} exercícios do wger arquivados.",
                    settings.mediaEnabled() ? "ligada" : "desligada",
                    result.created(),
                    result.updated(),
                    result.unchanged(),
                    result.skipped(),
                    result.mediaStored(),
                    result.retired());
            return true;
        } catch (RuntimeException failure) {
            log.warn(
                    "Importação do exercises-dataset interrompida ({}): {}. O que já estava importado continua.",
                    failure.getClass().getSimpleName(),
                    // Só a mensagem que nós escrevemos; a do banco ou do S3 pode trazer dados da linha ou a chave.
                    failure instanceof ExerciseSourceUnavailableException ? failure.getMessage() : "erro inesperado");
            return false;
        }
    }
}

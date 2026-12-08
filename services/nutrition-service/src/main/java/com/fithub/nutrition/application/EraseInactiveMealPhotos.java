package com.fithub.nutrition.application;

import com.fithub.nutrition.domain.log.MealLogRepository;
import com.fithub.nutrition.domain.log.MealPhotoStorage;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * As fotos de evolução do cliente saíram por inatividade no plano grátis (DEV-0299, evento
 * {@code FotosApagadasPorInatividade} da DEV-0298, ADR-012 item 7): o nutrition apaga as fotos do prato dele e mantém os
 * registros de refeição. Roda dentro da transação do consumo idempotente. Só saem as fotos confirmadas até o instante do
 * evento: a que o cliente mandou depois, ao voltar ao app, fica. Os objetos saem do bucket depois do commit, para nenhum
 * arquivo sair se a transação for desfeita; um objeto que falhar fica sem registro, e o expurgo dos envios não
 * confirmados ({@link MealLogPhotos#purgeUnconfirmed}) o leva.
 */
@Service
public class EraseInactiveMealPhotos {

    private static final Logger log = LoggerFactory.getLogger(EraseInactiveMealPhotos.class);

    private final MealLogRepository logs;
    private final MealLogPhotos photos;
    private final MealPhotoStorage storage;

    public EraseInactiveMealPhotos(MealLogRepository logs, MealLogPhotos photos, MealPhotoStorage storage) {
        this.logs = logs;
        this.photos = photos;
        this.storage = storage;
    }

    public void photosErased(UUID clientId, Instant occurredAt) {
        // Sob a trava das fotos do cliente; com alguma foto apagada, o estado novo vai para o outbox (DEV-0312).
        List<String> objectKeys = photos.changing(
                clientId, () -> logs.clearPhotosOfClient(clientId, occurredAt), cleared -> !cleared.isEmpty());
        if (objectKeys.isEmpty()) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                objectKeys.forEach(EraseInactiveMealPhotos.this::delete);
            }
        });
    }

    private void delete(String objectKey) {
        try {
            storage.delete(objectKey);
        } catch (RuntimeException failure) {
            // Só o tipo da falha: a mensagem do S3 pode trazer a chave do objeto.
            log.warn(
                    "Foto do prato apagada por inatividade fica para o expurgo ({})",
                    failure.getClass().getSimpleName());
        }
    }
}

package com.fithub.nutrition.domain.log;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Registros de refeição do paciente (DEV-0087). */
public interface MealLogRepository {

    /** Grava o registro novo; a refeição já registrada no dia bate na unicidade do banco. */
    void add(MealLog log);

    /** Grava a correção do estado, das alternativas e do desvio; a foto tem gravação própria. */
    void update(MealLog log);

    /** Grava só a foto do registro (ou a falta dela): a correção que chega junto não a desfaz. */
    void savePhoto(MealLog log);

    /**
     * Tira dos registros do cliente as fotos do prato confirmadas até {@code upTo} (DEV-0299, fotos apagadas por
     * inatividade no grátis) e devolve as chaves dos objetos que saíram. Os registros continuam.
     */
    List<String> clearPhotosOfClient(UUID clientId, Instant upTo);

    /**
     * Trava, até o fim da transação, as mudanças das fotos do prato do cliente (DEV-0312): duas mudanças ao mesmo tempo
     * publicam o estado uma depois da outra, e a última vê a primeira.
     */
    void lockPhotosOf(UUID clientId);

    /** Se o cliente tem alguma foto do prato confirmada. */
    boolean hasPhotos(UUID clientId);

    /** Se a chave é da foto confirmada de algum registro. */
    boolean existsByPhotoKey(String objectKey);

    Optional<MealLog> findById(UUID id);

    /** Os registros do paciente no plano, num dia, pela ordem das refeições. */
    List<MealLog> findByPlanAndDay(UUID clientId, UUID planId, LocalDate day);

    /** Os registros do paciente no período, nos planos da nutricionista (DEV-0276), por dia e pela ordem das refeições. */
    List<MealLog> findByClientInPeriod(UUID clientId, UUID nutritionistId, LocalDate from, LocalDate to);

    /** Apaga o registro e diz se ele tinha foto do prato ao sair (DEV-0312); falso se ele não existia. */
    boolean delete(UUID id);
}

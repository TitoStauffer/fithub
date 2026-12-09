package com.fithub.training.infrastructure.catalog;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Importação do exercises-dataset ({@code fithub.exercises.dataset.*}, DEV-0207). Desligada por padrão: liga com
 * {@code FITHUB_EXERCISES_DATASET_ENABLED=true} e roda uma vez na subida do serviço.
 *
 * @param directory raiz de um clone do conjunto, fora do repositório (tem {@code data/exercises.json} e os GIFs)
 * @param mediaEnabled se os GIFs sobem para o bucket das mídias; desligado (o padrão, enquanto a licença da mídia não
 *     chega, DEV-0205), o texto entra sem a mídia
 * @param translations padrão das partes versionadas da tradução para o português (DEV-0313), como recurso do Spring
 */
@ConfigurationProperties("fithub.exercises.dataset")
record ExerciseDatasetSettings(boolean enabled, String directory, boolean mediaEnabled, String translations) {}

package com.fithub.training.application;

import com.fithub.training.domain.exercise.Equipment;
import com.fithub.training.domain.exercise.MuscleGroup;
import java.nio.file.Path;
import java.util.Set;
import java.util.function.Consumer;

/**
 * Conjunto de exercícios lido de um clone local, com o texto em português e um GIF por exercício (DEV-0207,
 * ADR-018). Ao contrário da base do wger, a mídia é um arquivo que a importação grava no bucket das mídias.
 */
public interface ExerciseDatasetSource {

    /** Nome do conjunto, gravado como fonte de cada exercício importado. */
    String name();

    /**
     * Entrega cada exercício do conjunto, na ordem do arquivo.
     *
     * @throws ExerciseSourceUnavailableException quando o clone ou a tradução faltam ou estão fora do formato; nada é
     *     entregue nesse caso
     */
    void forEach(Consumer<Entry> consumer);

    /**
     * Um exercício já traduzido para os grupos e equipamentos do FitHub. Os campos podem vir vazios: a importação pula
     * o item que o domínio recusar.
     *
     * @param license licença do texto
     * @param author autor do texto, a quem a licença manda dar crédito
     * @param gif o GIF do exercício dentro do clone, ou {@code null} quando ele falta
     * @param mediaLicense licença da mídia, gravada só quando o exercício tem o GIF
     * @param mediaAuthor autor da mídia, gravado só quando o exercício tem o GIF
     */
    record Entry(
            String externalId,
            String name,
            Set<MuscleGroup> muscleGroups,
            Equipment equipment,
            String instructions,
            String license,
            String author,
            Path gif,
            String mediaLicense,
            String mediaAuthor) {}
}

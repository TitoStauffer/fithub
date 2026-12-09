package com.fithub.training.application;

import java.nio.file.Path;

/** Bucket público das mídias de exercício (DEV-0206, ADR-018): só a importação grava nele. */
@FunctionalInterface
public interface ExerciseMediaStorage {

    /**
     * Grava o GIF com um nome novo e aleatório e devolve o caminho dele na borda.
     *
     * @return o caminho {@code /fithub-exercise-media/<uuid>.gif}, só depois de o armazenamento confirmar a gravação
     * @throws RuntimeException quando o armazenamento falha; nada é devolvido nesse caso
     */
    String store(Path gif);
}

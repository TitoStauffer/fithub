package com.fithub.training.domain.exercise;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Exercício (DEV-0053, FR-22): nome, grupos musculares, equipamento, instruções e mídia por URL. O do catálogo é
 * comum a todos os personais; o próprio só é visível para o dono (BR-13).
 *
 * <p>Decisões do Agent na ausência do Tito, para revisão: os enums de grupo muscular e de equipamento, os limites
 * de tamanho e a mídia só por URL {@code https} (o FitHub não hospeda o arquivo).
 *
 * @param ownerId o {@code sub} do personal dono (ADR-009); {@code null} no catálogo
 * <p>Desde a DEV-0207, o item importado pode guardar, no lugar do link, o caminho do GIF no bucket das mídias de
 * exercício (ADR-018), servido no mesmo domínio da API.
 *
 * @param ownerId o {@code sub} do personal dono (ADR-009); {@code null} no catálogo
 * @param mediaUrl vídeo ou imagem da execução por link {@code https}; no item importado, também o caminho do GIF no
 *     bucket ({@code /fithub-exercise-media/<uuid>.gif}); ou {@code null}
 * @param attribution origem e licença do item importado (ADR-010), ou {@code null}
 * @param archivedAt quando o exercício foi arquivado, ou {@code null}: o próprio, pelo dono (DEV-0056); o importado,
 *     quando a fonte dele é aposentada (DEV-0207). Arquivado continua legível por id, para as fichas antigas, mas sai
 *     da busca e não muda mais
 */
public record Exercise(
        UUID id,
        Kind kind,
        UUID ownerId,
        String name,
        Set<MuscleGroup> muscleGroups,
        Equipment equipment,
        String instructions,
        String mediaUrl,
        Attribution attribution,
        Instant createdAt,
        Instant updatedAt,
        Instant archivedAt) {

    /** Catálogo comum ou exercício próprio de um personal. */
    public enum Kind {
        CATALOG,
        OWN
    }

    public static final int MIN_NAME_LENGTH = 2;
    public static final int MAX_NAME_LENGTH = 120;
    public static final int MAX_INSTRUCTIONS_LENGTH = 4000;
    public static final int MAX_MEDIA_URL_LENGTH = 500;

    /** Caminho de um GIF no bucket público das mídias de exercício (ADR-018): o nome é um UUID aleatório. */
    private static final Pattern HOSTED_MEDIA = Pattern.compile(
            "/fithub-exercise-media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.gif");

    public Exercise {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(kind, "kind");
        Objects.requireNonNull(createdAt, "createdAt");
        Objects.requireNonNull(updatedAt, "updatedAt");
        if ((kind == Kind.OWN) != (ownerId != null)) {
            throw new InvalidExerciseException("ownerId", "Exercício próprio tem dono; o do catálogo não tem.");
        }
        name = name == null ? "" : name.strip();
        if (name.length() < MIN_NAME_LENGTH || name.length() > MAX_NAME_LENGTH) {
            throw new InvalidExerciseException("name", "O nome precisa ter de 2 a 120 caracteres.");
        }
        if (muscleGroups == null || muscleGroups.isEmpty()) {
            throw new InvalidExerciseException("muscleGroups", "Informe ao menos um grupo muscular.");
        }
        muscleGroups = Set.copyOf(muscleGroups);
        if (equipment == null) {
            throw new InvalidExerciseException("equipment", "Informe o equipamento.");
        }
        instructions = blankToNull(instructions);
        if (instructions != null && instructions.length() > MAX_INSTRUCTIONS_LENGTH) {
            throw new InvalidExerciseException("instructions", "As instruções podem ter até 4000 caracteres.");
        }
        mediaUrl = checkedMedia(blankToNull(mediaUrl), attribution);
        requireArchivable(kind, attribution, archivedAt);
    }

    /** Exercício ativo (sem arquivamento). */
    public Exercise(
            UUID id,
            Kind kind,
            UUID ownerId,
            String name,
            Set<MuscleGroup> muscleGroups,
            Equipment equipment,
            String instructions,
            String mediaUrl,
            Attribution attribution,
            Instant createdAt,
            Instant updatedAt) {
        this(
                id,
                kind,
                ownerId,
                name,
                muscleGroups,
                equipment,
                instructions,
                mediaUrl,
                attribution,
                createdAt,
                updatedAt,
                null);
    }

    /** Novo exercício próprio do personal (DEV-0056, FR-24). */
    public static Exercise newOwn(
            UUID ownerId,
            String name,
            Set<MuscleGroup> muscleGroups,
            Equipment equipment,
            String instructions,
            String mediaUrl,
            Instant now) {
        return new Exercise(
                UUID.randomUUID(),
                Kind.OWN,
                ownerId,
                name,
                muscleGroups,
                equipment,
                instructions,
                mediaUrl,
                null,
                now,
                now,
                null);
    }

    /**
     * O exercício próprio é arquivado pelo dono; o do catálogo, só o importado, quando a fonte dele é aposentada
     * (DEV-0207). O catálogo sem origem é de todos e não sai.
     */
    private static void requireArchivable(Kind kind, Attribution attribution, Instant archivedAt) {
        if (archivedAt != null && kind != Kind.OWN && attribution == null) {
            throw new InvalidExerciseException(
                    "archivedAt", "Só exercício próprio ou importado de uma base externa pode ser arquivado.");
        }
    }

    /** Se o personal é o dono: só ele edita e arquiva; o catálogo não é de ninguém (BR-13). */
    public boolean ownedBy(UUID personalId) {
        return kind == Kind.OWN && ownerId.equals(personalId);
    }

    public boolean archived() {
        return archivedAt != null;
    }

    /**
     * O mesmo exercício com os campos novos, validados como na criação.
     *
     * @throws ExerciseArchivedException se ele já foi arquivado
     */
    public Exercise edit(
            String name,
            Set<MuscleGroup> muscleGroups,
            Equipment equipment,
            String instructions,
            String mediaUrl,
            Instant now) {
        if (archived()) {
            throw new ExerciseArchivedException();
        }
        return new Exercise(
                id,
                kind,
                ownerId,
                name,
                muscleGroups,
                equipment,
                instructions,
                mediaUrl,
                attribution,
                createdAt,
                now,
                null);
    }

    /** Arquiva; arquivar de novo não muda nada (a data fica a da primeira vez). */
    public Exercise archive(Instant now) {
        if (archived()) {
            return this;
        }
        return new Exercise(
                id,
                kind,
                ownerId,
                name,
                muscleGroups,
                equipment,
                instructions,
                mediaUrl,
                attribution,
                createdAt,
                now,
                now);
    }

    private static String checkedMedia(String mediaUrl, Attribution attribution) {
        // O caminho no bucket das mídias vale só para o item importado: só a importação grava lá (ADR-018).
        boolean hosted = attribution != null && isHostedMedia(mediaUrl);
        if (mediaUrl != null && !hosted && !acceptsMediaUrl(mediaUrl)) {
            throw new InvalidExerciseException(
                    "mediaUrl", "O link da mídia precisa ser um endereço https de até 500 caracteres.");
        }
        // Mídia importada só com o crédito dela (ADR-010); sem mídia, não há o que creditar.
        if (attribution != null && (mediaUrl != null) != attribution.hasMediaCredit()) {
            throw new InvalidExerciseException(
                    "mediaUrl", "Mídia importada precisa da licença e do autor dela, e só existe com o link.");
        }
        return mediaUrl;
    }

    /** O catálogo é de todos; o exercício próprio, só do dono (BR-13). */
    public boolean visibleTo(UUID personalId) {
        return kind == Kind.CATALOG || ownerId.equals(personalId);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    /** Se o valor é o caminho de um GIF no bucket das mídias de exercício ({@code /fithub-exercise-media/<uuid>.gif}). */
    public static boolean isHostedMedia(String value) {
        return value != null && HOSTED_MEDIA.matcher(value).matches();
    }

    /**
     * Só https (em minúsculas, como a CHECK do banco) com host e sem usuário: nada de http, javascript ou data num
     * link que a tela abre.
     */
    public static boolean acceptsMediaUrl(String value) {
        if (value == null || value.length() > MAX_MEDIA_URL_LENGTH) {
            return false;
        }
        try {
            URI uri = new URI(value);
            return "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
        } catch (URISyntaxException invalid) {
            return false;
        }
    }
}

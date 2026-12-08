package com.fithub.nutrition.domain.log;

import com.fithub.nutrition.domain.plan.Meal;
import com.fithub.nutrition.domain.plan.MealItem;
import com.fithub.nutrition.domain.plan.MealPlanVersion;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Registro de uma refeição do plano num dia (DEV-0087, FR-50): feita, parcial ou não feita, com a alternativa usada em
 * cada alimento. Fica na versão do plano em que foi feito (BR-09) e só é corrigido no mesmo dia (BR-08). Na parcial, a
 * pessoa pode informar quanto comeu de cada alimento (DEV-0255); a proporção comida é o que a aderência usa.
 *
 * @param clientId o {@code sub} do paciente (ADR-009), dono do registro (BR-01)
 * @param loggedOn o dia do registro em America/Sao_Paulo
 * @param portions na parcial, a quantidade comida dos alimentos que mudaram; o que não vem foi comido como prescrito
 * @param eatenFraction a proporção comida da refeição (de 0 a 1), calculada das porções; vazia sem porção, e a parcial
 *     sem porção vale metade na aderência, como antes da DEV-0255
 * @param deviation o desvio em texto livre (DEV-0088, FR-51), até 500 caracteres
 * @param photo a foto do prato, se houver
 * @param photoErasedForInactivityAt quando a foto do prato saiu por inatividade no grátis (DEV-0311); uma foto nova
 *     limpa a marca
 */
public record MealLog(
        UUID id,
        UUID clientId,
        UUID planId,
        UUID versionId,
        int versionNumber,
        int mealPosition,
        LocalDate loggedOn,
        Status status,
        List<Substitution> substitutions,
        List<Portion> portions,
        BigDecimal eatenFraction,
        String deviation,
        Photo photo,
        Instant photoErasedForInactivityAt,
        Instant createdAt,
        Instant updatedAt) {

    public static final int MAX_DEVIATION_LENGTH = 500;
    public static final long MAX_PHOTO_BYTES = 10L * 1024 * 1024;
    public static final Set<String> PHOTO_CONTENT_TYPES = Set.of("image/jpeg", "image/png");

    /** A foto do prato confirmada (DEV-0088): a chave do objeto no bucket privado e quando foi confirmada. */
    public record Photo(String objectKey, Instant uploadedAt) {}

    /** Feita, parcial ou não feita. */
    public enum Status {
        DONE,
        PARTIAL,
        SKIPPED
    }

    /**
     * A alternativa usada num alimento da refeição.
     *
     * @param itemPosition a posição do alimento na refeição
     * @param alternative 0 para a secundária, 1 para a terciária
     */
    public record Substitution(Integer itemPosition, Integer alternative) {}

    /**
     * Quanto foi comido de um alimento da refeição parcial (DEV-0255), na unidade base (g ou ml), de 0 até a quantidade
     * prescrita do alimento escolhido (o principal ou a alternativa usada).
     *
     * @param itemPosition a posição do alimento na refeição
     */
    public record Portion(Integer itemPosition, BigDecimal amount) {}

    public MealLog {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(clientId, "clientId");
        Objects.requireNonNull(planId, "planId");
        Objects.requireNonNull(versionId, "versionId");
        Objects.requireNonNull(loggedOn, "loggedOn");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(createdAt, "createdAt");
        Objects.requireNonNull(updatedAt, "updatedAt");
        substitutions = substitutions == null ? List.of() : List.copyOf(substitutions);
        portions = portions == null ? List.of() : List.copyOf(portions);
    }

    /** O registro novo, sem quantidade comida por alimento. */
    public static MealLog record(
            UUID id,
            UUID clientId,
            UUID planId,
            MealPlanVersion version,
            Integer mealPosition,
            Status status,
            List<Substitution> substitutions,
            String deviation,
            LocalDate today,
            Instant now) {
        return record(
                id, clientId, planId, version, mealPosition, status, substitutions, List.of(), deviation, today, now);
    }

    /** O registro novo, conferido contra a versão atual do plano. */
    public static MealLog record(
            UUID id,
            UUID clientId,
            UUID planId,
            MealPlanVersion version,
            Integer mealPosition,
            Status status,
            List<Substitution> substitutions,
            List<Portion> portions,
            String deviation,
            LocalDate today,
            Instant now) {
        Checked checked = checked(version, mealPosition, status, substitutions, portions);
        return new MealLog(
                id,
                clientId,
                planId,
                version.id(),
                version.number(),
                mealPosition,
                today,
                status,
                checked.substitutions(),
                checked.portions(),
                checked.eatenFraction(),
                checkedDeviation(deviation),
                null,
                null,
                now,
                now);
    }

    /**
     * O registro corrigido, na mesma versão e na mesma refeição.
     *
     * @throws MealLogConflictException se o dia do registro já passou ou a refeição é outra
     */
    public MealLog correct(
            MealPlanVersion version,
            Integer meal,
            Status newStatus,
            List<Substitution> newSubstitutions,
            String newDeviation,
            LocalDate today,
            Instant now) {
        return correct(version, meal, newStatus, newSubstitutions, List.of(), newDeviation, today, now);
    }

    /**
     * O registro corrigido, com a quantidade comida por alimento na parcial.
     *
     * @throws MealLogConflictException se o dia do registro já passou ou a refeição é outra
     */
    public MealLog correct(
            MealPlanVersion version,
            Integer meal,
            Status newStatus,
            List<Substitution> newSubstitutions,
            List<Portion> newPortions,
            String newDeviation,
            LocalDate today,
            Instant now) {
        requireCorrectableOn(today);
        if (meal == null || meal != mealPosition) {
            throw new MealLogConflictException("Este registro é de outra refeição.");
        }
        Checked checked = checked(version, meal, newStatus, newSubstitutions, newPortions);
        return new MealLog(
                id,
                clientId,
                planId,
                versionId,
                versionNumber,
                mealPosition,
                loggedOn,
                newStatus,
                checked.substitutions(),
                checked.portions(),
                checked.eatenFraction(),
                checkedDeviation(newDeviation),
                photo,
                photoErasedForInactivityAt,
                createdAt,
                now);
    }

    /**
     * O registro com a foto do prato confirmada.
     *
     * @throws MealLogConflictException se o dia do registro já passou
     */
    public MealLog withPhoto(Photo newPhoto, LocalDate today, Instant now) {
        requireCorrectableOn(today);
        return new MealLog(
                id,
                clientId,
                planId,
                versionId,
                versionNumber,
                mealPosition,
                loggedOn,
                status,
                substitutions,
                portions,
                eatenFraction,
                deviation,
                Objects.requireNonNull(newPhoto, "newPhoto"),
                null, // a foto nova limpa a marca da foto apagada por inatividade (DEV-0311)
                createdAt,
                now);
    }

    /**
     * O registro sem a foto do prato.
     *
     * @throws MealLogConflictException se o dia do registro já passou
     */
    public MealLog withoutPhoto(LocalDate today, Instant now) {
        requireCorrectableOn(today);
        return new MealLog(
                id,
                clientId,
                planId,
                versionId,
                versionNumber,
                mealPosition,
                loggedOn,
                status,
                substitutions,
                portions,
                eatenFraction,
                deviation,
                null,
                photoErasedForInactivityAt,
                createdAt,
                now);
    }

    /** O desvio sem espaços nas pontas; vazio é sem desvio. */
    private static String checkedDeviation(String deviation) {
        if (deviation == null || deviation.isBlank()) {
            return null;
        }
        String stripped = deviation.strip();
        if (stripped.length() > MAX_DEVIATION_LENGTH) {
            throw new InvalidMealLogException("deviation", "O desvio pode ter até 500 caracteres.");
        }
        return stripped;
    }

    /** A foto precisa ser JPEG ou PNG. */
    public static String requirePhotoContentType(String contentType) {
        if (contentType == null || !PHOTO_CONTENT_TYPES.contains(contentType)) {
            throw new InvalidMealLogException("contentType", "A foto precisa ser JPEG ou PNG.");
        }
        return contentType;
    }

    /** O registro só muda no dia em que foi feito (BR-08, QUESTÃO-04). */
    public void requireCorrectableOn(LocalDate today) {
        if (!loggedOn.equals(today)) {
            throw new MealLogConflictException("O registro só pode ser corrigido no dia em que foi feito.");
        }
    }

    /** O que o registro guarda depois de conferido contra a refeição. */
    private record Checked(List<Substitution> substitutions, List<Portion> portions, BigDecimal eatenFraction) {}

    private static Checked checked(
            MealPlanVersion version,
            Integer mealPosition,
            Status status,
            List<Substitution> substitutions,
            List<Portion> portions) {
        List<Substitution> checkedSubstitutions = checked(version, mealPosition, status, substitutions);
        List<Portion> given = portions == null ? List.of() : portions;
        if (given.isEmpty()) {
            return new Checked(checkedSubstitutions, List.of(), null);
        }
        if (status != Status.PARTIAL) {
            throw new InvalidMealLogException("portions", "Só a refeição parcial tem a quantidade comida.");
        }
        Meal meal = version.meals().get(mealPosition);
        BigDecimal[] prescribed = prescribedAmounts(meal, checkedSubstitutions);
        BigDecimal[] eaten = prescribed.clone();
        Set<Integer> seen = new HashSet<>();
        List<Portion> checkedPortions = new ArrayList<>();
        for (int index = 0; index < given.size(); index++) {
            Portion portion = checkedPortion(prescribed, given.get(index), "portions[" + index + "]", seen);
            eaten[portion.itemPosition()] = portion.amount();
            checkedPortions.add(portion);
        }
        return new Checked(checkedSubstitutions, checkedPortions, eatenFraction(prescribed, eaten));
    }

    /** A quantidade prescrita de cada alimento: a do principal ou a da alternativa usada. */
    private static BigDecimal[] prescribedAmounts(Meal meal, List<Substitution> substitutions) {
        BigDecimal[] prescribed = new BigDecimal[meal.items().size()];
        for (int item = 0; item < prescribed.length; item++) {
            prescribed[item] = meal.items().get(item).amount();
        }
        for (Substitution substitution : substitutions) {
            prescribed[substitution.itemPosition()] = meal.items()
                    .get(substitution.itemPosition())
                    .alternatives()
                    .get(substitution.alternative())
                    .amount();
        }
        return prescribed;
    }

    private static Portion checkedPortion(BigDecimal[] prescribed, Portion portion, String path, Set<Integer> seen) {
        if (portion == null) {
            throw new InvalidMealLogException(path, "Informe o alimento e quanto foi comido.");
        }
        Integer item = portion.itemPosition();
        if (item == null || item < 0 || item >= prescribed.length || !seen.add(item)) {
            throw new InvalidMealLogException(
                    path + ".itemPosition", "O alimento não existe na refeição ou já tem a quantidade informada.");
        }
        BigDecimal amount = portion.amount();
        if (amount == null || amount.signum() < 0 || amount.compareTo(prescribed[item]) > 0) {
            throw new InvalidMealLogException(
                    path + ".amount", "A quantidade comida vai de 0 até a prescrita para o alimento.");
        }
        return new Portion(item, amount.setScale(1, RoundingMode.HALF_UP));
    }

    /** A média da proporção comida de cada alimento da refeição, com três casas. */
    private static BigDecimal eatenFraction(BigDecimal[] prescribed, BigDecimal[] eaten) {
        BigDecimal sum = BigDecimal.ZERO;
        for (int item = 0; item < prescribed.length; item++) {
            sum = sum.add(eaten[item].divide(prescribed[item], 6, RoundingMode.HALF_UP));
        }
        return sum.divide(BigDecimal.valueOf(prescribed.length), 3, RoundingMode.HALF_UP);
    }

    private static List<Substitution> checked(
            MealPlanVersion version, Integer mealPosition, Status status, List<Substitution> substitutions) {
        if (status == null) {
            throw new InvalidMealLogException("status", "Informe se a refeição foi feita, parcial ou não feita.");
        }
        if (mealPosition == null
                || mealPosition < 0
                || mealPosition >= version.meals().size()) {
            throw new InvalidMealLogException("mealPosition", "A refeição não existe no plano.");
        }
        List<Substitution> given = substitutions == null ? List.of() : substitutions;
        if (status == Status.SKIPPED && !given.isEmpty()) {
            throw new InvalidMealLogException("substitutions", "A refeição não feita não tem alternativa usada.");
        }
        Meal meal = version.meals().get(mealPosition);
        Set<Integer> seen = new HashSet<>();
        List<Substitution> checked = new ArrayList<>();
        for (int index = 0; index < given.size(); index++) {
            checked.add(checkedSubstitution(meal, given.get(index), "substitutions[" + index + "]", seen));
        }
        return checked;
    }

    private static Substitution checkedSubstitution(
            Meal meal, Substitution substitution, String path, Set<Integer> seen) {
        if (substitution == null) {
            throw new InvalidMealLogException(path, "Informe o alimento e a alternativa usada.");
        }
        Integer item = substitution.itemPosition();
        if (item == null || item < 0 || item >= meal.items().size() || !seen.add(item)) {
            throw new InvalidMealLogException(
                    path + ".itemPosition", "O alimento não existe na refeição ou já tem alternativa marcada.");
        }
        MealItem mealItem = meal.items().get(item);
        Integer alternative = substitution.alternative();
        if (alternative == null
                || alternative < 0
                || alternative >= mealItem.alternatives().size()) {
            throw new InvalidMealLogException(path + ".alternative", "Esta alternativa não existe para o alimento.");
        }
        return substitution;
    }
}

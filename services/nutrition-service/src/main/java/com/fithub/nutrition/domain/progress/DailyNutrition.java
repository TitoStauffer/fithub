package com.fithub.nutrition.domain.progress;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Proteína estimada e adesão à dieta por dia (DEV-0325, FR-69, FR-70), para o painel de saúde. Calculadas na leitura,
 * nunca gravadas.
 *
 * <p><b>Proteína estimada:</b> soma, nas refeições que o cliente marcou no dia, a proteína de cada alimento pela
 * quantidade do plano (a da versão em que a refeição foi registrada, BR-09) e pelos valores por 100 g (ou ml) do
 * alimento:
 *
 * <ul>
 *   <li>a refeição feita conta a quantidade prescrita;
 *   <li>a parcial conta meia porção de cada alimento; quando o cliente informou quanto comeu (DEV-0255), conta a
 *       quantidade informada, e o alimento sem quantidade informada foi comido como prescrito;
 *   <li>a alternativa escolhida vale a quantidade e a proteína dela, no lugar do alimento principal;
 *   <li>a não feita conta zero, e a refeição sem marcação não entra.
 * </ul>
 *
 * Refeição fora do plano não existe como registro: o desvio (texto e foto) não tem alimento nem proteína. O dia sem
 * nenhuma refeição marcada fica sem a proteína, nunca com zero.
 *
 * <p><b>Adesão:</b> a mesma da evolução da dieta ({@link DietAdherence}): as refeições feitas (a parcial pela proporção
 * comida, ou meia sem ela) sobre as prescritas no dia, em %, com uma casa. O dia sem plano em vigor fica sem a adesão.
 *
 * <p>Nas 12 semanas, cada bloco de 7 dias traz a média da proteína dos dias com refeição marcada e a adesão das
 * refeições do bloco somadas (feitas sobre prescritas).
 */
public final class DailyNutrition {

    private static final BigDecimal HALF = new BigDecimal("0.5");
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private DailyNutrition() {}

    /**
     * Um alimento de uma refeição marcada no dia.
     *
     * @param status DONE, PARTIAL ou SKIPPED
     * @param eatenFraction a proporção comida da parcial com quantidade informada (DEV-0255); vazia sem ela
     * @param amount a quantidade prescrita do alimento principal, na unidade base
     * @param proteinPer100 a proteína do alimento principal por 100 da unidade base
     * @param alternativeAmount a quantidade da alternativa escolhida; vazia quando foi o principal
     * @param alternativeProteinPer100 a proteína da alternativa escolhida por 100; vazia quando foi o principal
     * @param eatenAmount na parcial com quantidade informada, quanto foi comido deste alimento; vazio se foi como
     *     prescrito
     */
    public record LoggedItem(
            LocalDate day,
            String status,
            BigDecimal eatenFraction,
            BigDecimal amount,
            BigDecimal proteinPer100,
            BigDecimal alternativeAmount,
            BigDecimal alternativeProteinPer100,
            BigDecimal eatenAmount) {}

    /**
     * Um dia (ou um bloco de 7 dias, nas 12 semanas).
     *
     * @param proteinG a proteína estimada em gramas, com uma casa; vazia sem refeição marcada
     * @param adherence a adesão em %, com uma casa; vazia sem plano em vigor
     */
    public record Entry(LocalDate from, LocalDate to, BigDecimal proteinG, BigDecimal adherence) {}

    /** O período, da janela que termina hoje, com um item por dia ou por bloco, do mais antigo para o mais novo. */
    public record Result(DailyPeriod period, LocalDate from, LocalDate to, List<Entry> entries) {}

    /**
     * Os itens do período a partir da adesão de cada dia da janela e dos alimentos das refeições marcadas.
     *
     * @param days a adesão de cada dia da janela ({@link DietAdherence#of}), com as refeições registradas
     */
    public static Result of(DailyPeriod period, LocalDate today, List<DietAdherence.Day> days, List<LoggedItem> items) {
        Map<LocalDate, DietAdherence.Day> byDay = new HashMap<>();
        days.forEach(day -> byDay.put(day.day(), day));
        Map<LocalDate, BigDecimal> proteinByDay = new HashMap<>();
        items.forEach(item -> proteinByDay.merge(item.day(), proteinOf(item), BigDecimal::add));
        LocalDate from = period.firstDay(today);
        List<Entry> entries = new ArrayList<>();
        for (LocalDate start = from; !start.isAfter(today); start = start.plusDays(period.bucketDays())) {
            LocalDate last = start.plusDays(period.bucketDays() - 1L);
            entries.add(entry(start, last, byDay, proteinByDay));
        }
        return new Result(period, from, today, entries);
    }

    private static Entry entry(
            LocalDate from,
            LocalDate to,
            Map<LocalDate, DietAdherence.Day> byDay,
            Map<LocalDate, BigDecimal> proteinByDay) {
        BigDecimal protein = BigDecimal.ZERO;
        int daysWithMeals = 0;
        BigDecimal done = BigDecimal.ZERO;
        int prescribed = 0;
        for (LocalDate day = from; !day.isAfter(to); day = day.plusDays(1)) {
            DietAdherence.Day adherence = byDay.get(day);
            if (adherence == null) {
                continue;
            }
            // Só o dia com alguma refeição marcada tem proteína: sem marcação, o dia fica sem o número.
            if (adherence.logged() > 0) {
                protein = protein.add(proteinByDay.getOrDefault(day, BigDecimal.ZERO));
                daysWithMeals++;
            }
            done = done.add(adherence.done());
            prescribed += adherence.prescribed();
        }
        BigDecimal proteinG =
                daysWithMeals == 0 ? null : protein.divide(BigDecimal.valueOf(daysWithMeals), 1, RoundingMode.HALF_UP);
        BigDecimal percent = prescribed == 0
                ? null
                : done.multiply(HUNDRED).divide(BigDecimal.valueOf(prescribed), 1, RoundingMode.HALF_UP);
        return new Entry(from, to, proteinG, percent);
    }

    /** A proteína estimada de um alimento da refeição marcada, em gramas, sem arredondar. */
    static BigDecimal proteinOf(LoggedItem item) {
        boolean alternative = item.alternativeAmount() != null;
        BigDecimal prescribed = alternative ? item.alternativeAmount() : item.amount();
        BigDecimal per100 = alternative ? item.alternativeProteinPer100() : item.proteinPer100();
        BigDecimal eaten = eatenAmount(item, prescribed);
        return eaten.multiply(per100).divide(HUNDRED);
    }

    /** Quanto foi comido do alimento escolhido: tudo na feita, meia porção na parcial, nada na não feita. */
    private static BigDecimal eatenAmount(LoggedItem item, BigDecimal prescribed) {
        return switch (item.status()) {
            case "DONE" -> prescribed;
            case "PARTIAL" -> partialAmount(item, prescribed);
            default -> BigDecimal.ZERO;
        };
    }

    /** Sem quantidade informada, meia porção; com ela (DEV-0255), a informada ou, se o alimento não veio, a prescrita. */
    private static BigDecimal partialAmount(LoggedItem item, BigDecimal prescribed) {
        if (item.eatenFraction() == null) {
            return prescribed.multiply(HALF);
        }
        return item.eatenAmount() != null ? item.eatenAmount() : prescribed;
    }
}

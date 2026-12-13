package com.fithub.health.domain.day;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;

/**
 * Os quatro avisos (DEV-0320, ADR-019, item 8), sem banco: cada limiar no limite e um passo de cada lado, as janelas
 * (3 dias e 7 dias até ontem, base de 28 dias antes da semana), a base insuficiente por métrica (13 e 14 dias), a base
 * zerada e os dados parados (nunca sincronizou e 3 dias exatos).
 *
 * <p>Os dias são contados a partir de hoje: o dia 1 é ontem, a semana vai do dia 1 ao 7 e a base, do dia 8 ao 35.
 */
class HealthAlertTest {

    private static final LocalDate TODAY = LocalDate.parse("2026-12-13");
    private static final Instant NOW = Instant.parse("2026-12-13T15:00:00Z");
    private static final Instant SYNCED_NOW = NOW.minusSeconds(60);

    /** Os dias do teste, um por data, cada métrica preenchida à parte. */
    private final Map<LocalDate, HealthDay> days = new TreeMap<>();

    private static LocalDate daysAgo(int count) {
        return TODAY.minusDays(count);
    }

    private HealthDay current(int ago) {
        return days.getOrDefault(daysAgo(ago), new HealthDay(daysAgo(ago), null, null, null, null, null, null));
    }

    private void steps(int ago, int value) {
        HealthDay day = current(ago);
        days.put(
                day.date(),
                new HealthDay(day.date(), value, null, null, day.sleep(), day.heartRate(), day.activities()));
    }

    private void sleep(int ago, int totalMinutes) {
        HealthDay day = current(ago);
        days.put(
                day.date(),
                new HealthDay(
                        day.date(),
                        day.steps(),
                        null,
                        null,
                        new HealthDay.Sleep(totalMinutes, null, null, null, null),
                        day.heartRate(),
                        day.activities()));
    }

    private void resting(int ago, int bpm) {
        HealthDay day = current(ago);
        days.put(
                day.date(),
                new HealthDay(
                        day.date(),
                        day.steps(),
                        null,
                        null,
                        day.sleep(),
                        new HealthDay.HeartRate(null, null, null, bpm),
                        day.activities()));
    }

    /** A base inteira, do dia 8 ao 35, com o mesmo valor. */
    private void sleepBaseline(int totalMinutes) {
        for (int ago = 8; ago <= 35; ago++) {
            sleep(ago, totalMinutes);
        }
    }

    private void stepsBaseline(int value) {
        for (int ago = 8; ago <= 35; ago++) {
            steps(ago, value);
        }
    }

    private void restingBaseline(int bpm) {
        for (int ago = 8; ago <= 35; ago++) {
            resting(ago, bpm);
        }
    }

    private List<HealthAlert> alerts() {
        return alerts(SYNCED_NOW);
    }

    private List<HealthAlert> alerts(Instant lastSyncedAt) {
        return HealthAlert.evaluate(TODAY, NOW, new ArrayList<>(days.values()), lastSyncedAt);
    }

    private List<HealthAlert.Type> types() {
        return alerts().stream().map(HealthAlert::type).toList();
    }

    // --- Sono: média dos últimos 3 dias 15% ou mais abaixo da base ---

    /** Base de 400 min: o limite é 340, ou 1020 min nos 3 dias. */
    private void sleepRecent(int first, int second, int third) {
        sleep(1, first);
        sleep(2, second);
        sleep(3, third);
    }

    @Test
    void sleepExactlyFifteenPercentBelowTheBaselineFires() {
        sleepBaseline(400);
        sleepRecent(340, 340, 340);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.SLEEP_BELOW_NORMAL, 340, 400));
    }

    @Test
    void sleepOneMinuteAboveTheLimitDoesNotFire() {
        sleepBaseline(400);
        sleepRecent(341, 340, 340);

        assertThat(alerts()).isEmpty();
    }

    @Test
    void sleepOneMinuteBelowTheLimitFires() {
        sleepBaseline(400);
        sleepRecent(339, 340, 340);

        assertThat(types()).containsExactly(HealthAlert.Type.SLEEP_BELOW_NORMAL);
    }

    @Test
    void sleepUsesTheThreeDaysBeforeTodayOnly() {
        sleepBaseline(400);
        // Só os dias 1 a 3 contam: (341 + 341 + 338) / 3 = 340. Os dois dias, sozinhos, ficariam acima do limite;
        // o dia 4 e hoje, altos, tirariam o aviso se entrassem.
        sleepRecent(341, 341, 338);
        sleep(4, 900);
        sleep(0, 900);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.SLEEP_BELOW_NORMAL, 340, 400));
    }

    @Test
    void sleepCountsOnlyTheDaysWithSleep() {
        sleepBaseline(400);
        // Dia 2 sem sono: a média é dos dias 1 e 3.
        sleep(1, 300);
        sleep(3, 300);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.SLEEP_BELOW_NORMAL, 300, 400));
    }

    // --- Atividade: passos da semana 30% ou mais abaixo da base ---

    /** Base de 10.000 passos: o limite é 7.000 por dia, ou 49.000 na semana. */
    private void stepsWeek(int firstDay, int eachOtherDay) {
        steps(1, firstDay);
        for (int ago = 2; ago <= 7; ago++) {
            steps(ago, eachOtherDay);
        }
    }

    @Test
    void stepsExactlyThirtyPercentBelowTheBaselineFire() {
        stepsBaseline(10000);
        stepsWeek(7000, 7000);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.ACTIVITY_BELOW_NORMAL, 7000, 10000));
    }

    @Test
    void stepsOneAboveTheLimitDoNotFire() {
        stepsBaseline(10000);
        stepsWeek(7001, 7000);

        assertThat(alerts()).isEmpty();
    }

    @Test
    void stepsOneBelowTheLimitFire() {
        stepsBaseline(10000);
        stepsWeek(6999, 7000);

        assertThat(types()).containsExactly(HealthAlert.Type.ACTIVITY_BELOW_NORMAL);
    }

    @Test
    void stepsUseTheSevenDaysBeforeTodayAsADailyAverage() {
        stepsBaseline(10000);
        // Dias 1 a 6 com 8.000 e o dia 7 parado: 48.000 / 7 = 6.857 por dia. Sem o dia 7, ou com o dia 8 da base,
        // a média passaria do limite; hoje, ainda em andamento, fica fora.
        for (int ago = 1; ago <= 6; ago++) {
            steps(ago, 8000);
        }
        steps(7, 0);
        steps(0, 50000);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.ACTIVITY_BELOW_NORMAL, 6857, 10000));
    }

    @Test
    void aBaselineWithZeroStepsGivesNoAlert() {
        stepsBaseline(0);
        stepsWeek(0, 0);

        assertThat(alerts()).isEmpty();
    }

    // --- Frequência cardíaca de repouso: média dos últimos 3 dias 10% ou mais acima da base ---

    /** Base de 60 bpm: o limite é 66, ou 198 nos 3 dias. */
    private void restingRecent(int first, int second, int third) {
        resting(1, first);
        resting(2, second);
        resting(3, third);
    }

    @Test
    void restingHeartRateExactlyTenPercentAboveTheBaselineFires() {
        restingBaseline(60);
        restingRecent(66, 66, 66);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.RESTING_HEART_RATE_HIGH, 66, 60));
    }

    @Test
    void restingHeartRateOneBeatBelowTheLimitDoesNotFire() {
        restingBaseline(60);
        restingRecent(65, 66, 66);

        assertThat(alerts()).isEmpty();
    }

    @Test
    void restingHeartRateOneBeatAboveTheLimitFires() {
        restingBaseline(60);
        restingRecent(67, 66, 66);

        assertThat(types()).containsExactly(HealthAlert.Type.RESTING_HEART_RATE_HIGH);
    }

    @Test
    void restingHeartRateUsesTheThreeDaysBeforeTodayOnly() {
        restingBaseline(60);
        // (65 + 65 + 68) / 3 = 66; os dias 1 e 2 sozinhos ficariam abaixo, e o dia 4 e hoje, baixos, também.
        restingRecent(65, 65, 68);
        resting(4, 40);
        resting(0, 40);

        assertThat(alerts()).containsExactly(new HealthAlert(HealthAlert.Type.RESTING_HEART_RATE_HIGH, 66, 60));
    }

    // --- Base ---

    @Test
    void fourteenDaysWithTheMetricInTheBaselineAreEnough() {
        // Os 14 dias mais antigos da base, do dia 22 ao 35.
        for (int ago = 22; ago <= 35; ago++) {
            sleep(ago, 400);
        }
        sleepRecent(300, 300, 300);

        assertThat(types()).containsExactly(HealthAlert.Type.SLEEP_BELOW_NORMAL);
    }

    @Test
    void thirteenDaysInTheBaselineAreNotEnoughAndTheDayBeforeTheBaselineDoesNotCount() {
        // 13 dias na base (23 a 35) e um dia logo antes dela (36), que não conta.
        for (int ago = 23; ago <= 36; ago++) {
            sleep(ago, 400);
        }
        sleepRecent(300, 300, 300);

        assertThat(alerts()).isEmpty();
    }

    @Test
    void theBaselineIsCountedPerMetric() {
        sleepBaseline(400);
        // Passos em só 13 dias da base: o aviso de sono sai, o de passos não.
        for (int ago = 8; ago <= 20; ago++) {
            steps(ago, 10000);
        }
        sleepRecent(300, 300, 300);
        stepsWeek(1000, 1000);

        assertThat(types()).containsExactly(HealthAlert.Type.SLEEP_BELOW_NORMAL);
    }

    @Test
    void withoutRecentDataThereIsNoAlert() {
        sleepBaseline(400);
        stepsBaseline(10000);
        restingBaseline(60);

        assertThat(alerts()).isEmpty();
    }

    @Test
    void theReadStartsThirtyFiveDaysBeforeToday() {
        assertThat(HealthAlert.firstDay(TODAY)).isEqualTo(daysAgo(35));
    }

    // --- Dados parados: nenhuma sincronização há 3 dias ---

    @Test
    void exactlyThreeDaysWithoutSyncAreStale() {
        assertThat(alerts(NOW.minus(Duration.ofDays(3))))
                .containsExactly(new HealthAlert(HealthAlert.Type.DATA_STALE, null, null));
    }

    @Test
    void oneSecondLessThanThreeDaysIsNotStale() {
        assertThat(alerts(NOW.minus(Duration.ofDays(3)).plusSeconds(1))).isEmpty();
    }

    @Test
    void aClientThatNeverSyncedGetsNoStaleAlert() {
        assertThat(alerts(null)).isEmpty();
    }

    @Test
    void staleDataFiresEvenWithoutABaseline() {
        sleepRecent(100, 100, 100);

        assertThat(alerts(NOW.minus(Duration.ofDays(10))))
                .extracting(HealthAlert::type)
                .containsExactly(HealthAlert.Type.DATA_STALE);
    }

    @Test
    void allFourAlertsComeInTheContractOrder() {
        sleepBaseline(400);
        stepsBaseline(10000);
        restingBaseline(60);
        sleepRecent(300, 300, 300);
        stepsWeek(5000, 5000);
        restingRecent(70, 70, 70);

        assertThat(alerts(NOW.minus(Duration.ofDays(4))))
                .containsExactly(
                        new HealthAlert(HealthAlert.Type.SLEEP_BELOW_NORMAL, 300, 400),
                        new HealthAlert(HealthAlert.Type.ACTIVITY_BELOW_NORMAL, 5000, 10000),
                        new HealthAlert(HealthAlert.Type.RESTING_HEART_RATE_HIGH, 70, 60),
                        new HealthAlert(HealthAlert.Type.DATA_STALE, null, null));
    }
}

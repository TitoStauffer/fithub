package com.fithub.health.infrastructure.persistence;

import com.fithub.health.domain.day.HealthDay;
import com.fithub.health.domain.day.HealthDay.Metric;
import com.fithub.health.domain.day.HealthDays;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Totais diários no Postgres do health-service (migration V7): uma linha por (cliente, dia, métrica), com o valor em
 * {@code jsonb} no formato do domínio. As faixas são conferidas antes, pelo {@code HealthDayRules}.
 */
@Repository
class JdbcHealthDays implements HealthDays {

    private static final TypeReference<List<HealthDay.Activity>> ACTIVITIES = new TypeReference<>() {};

    private final JdbcClient jdbc;
    private final JsonMapper json;

    JdbcHealthDays(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Override
    public void save(UUID clientId, List<HealthDay> days, Instant syncedAt) {
        // Ordem fixa de (dia, métrica): dois envios simultâneos do mesmo cliente travam as linhas na mesma ordem.
        for (HealthDay day :
                days.stream().sorted(Comparator.comparing(HealthDay::date)).toList()) {
            present(day)
                    .forEach((metric, value) -> jdbc.sql("""
                            insert into health_day_metric (client_id, day, metric, value, synced_at)
                            values (:clientId, :day, :metric, cast(:value as jsonb), :syncedAt)
                            on conflict (client_id, day, metric) do update
                               set value = excluded.value, synced_at = excluded.synced_at
                            """)
                            .param("clientId", clientId)
                            .param("day", Date.valueOf(day.date()))
                            .param("metric", metric.name())
                            .param("value", json.writeValueAsString(value))
                            .param("syncedAt", Timestamp.from(syncedAt))
                            .update());
        }
    }

    /** Só as métricas que vieram no dia: a ausente fica como estava no banco. */
    private static Map<Metric, Object> present(HealthDay day) {
        Map<Metric, Object> values = new LinkedHashMap<>();
        if (day.steps() != null) {
            values.put(Metric.STEPS, day.steps());
        }
        if (day.distanceMeters() != null) {
            values.put(Metric.DISTANCE, day.distanceMeters());
        }
        if (day.activeCalories() != null) {
            values.put(Metric.ACTIVE_CALORIES, day.activeCalories());
        }
        if (day.sleep() != null) {
            values.put(Metric.SLEEP, day.sleep());
        }
        if (day.heartRate() != null) {
            values.put(Metric.HEART_RATE, day.heartRate());
        }
        if (day.activities() != null) {
            values.put(Metric.ACTIVITIES, day.activities());
        }
        return values;
    }

    @Override
    public List<HealthDay> allOf(UUID clientId) {
        return days(jdbc.sql("""
                        select day, metric, value::text as value from health_day_metric
                         where client_id = :clientId
                         order by day, metric
                        """).param("clientId", clientId));
    }

    @Override
    public List<HealthDay> between(UUID clientId, LocalDate from, LocalDate to) {
        // A janela só limita a leitura: o resumo ignora o dia fora dela (HealthSummary).
        return days(jdbc.sql("""
                        select day, metric, value::text as value from health_day_metric
                         where client_id = :owner and day between :from and :to
                         order by day, metric
                        """)
                .param("owner", clientId)
                .param("from", Date.valueOf(from))
                .param("to", Date.valueOf(to)));
    }

    @Override
    public Optional<Instant> lastSyncedAt(UUID clientId) {
        return jdbc.sql("""
                        select synced_at from health_day_metric where client_id = :synced
                         order by synced_at desc limit 1
                        """)
                .param("synced", clientId)
                .query((row, index) -> row.getTimestamp("synced_at").toInstant())
                .optional();
    }

    /** Junta as linhas (dia, métrica) da consulta em um {@link HealthDay} por dia, na ordem da consulta. */
    private List<HealthDay> days(JdbcClient.StatementSpec query) {
        Map<LocalDate, Map<Metric, String>> byDay = new LinkedHashMap<>();
        query.query((row, index) -> byDay.computeIfAbsent(
                                row.getDate("day").toLocalDate(), day -> new EnumMap<>(Metric.class))
                        .put(Metric.valueOf(row.getString("metric")), row.getString("value")))
                .list();
        List<HealthDay> days = new ArrayList<>();
        byDay.forEach((day, values) -> days.add(new HealthDay(
                day,
                read(values.get(Metric.STEPS), Integer.class),
                read(values.get(Metric.DISTANCE), Integer.class),
                read(values.get(Metric.ACTIVE_CALORIES), Integer.class),
                read(values.get(Metric.SLEEP), HealthDay.Sleep.class),
                read(values.get(Metric.HEART_RATE), HealthDay.HeartRate.class),
                values.get(Metric.ACTIVITIES) == null
                        ? null
                        : json.readValue(values.get(Metric.ACTIVITIES), ACTIVITIES))));
        return days;
    }

    private <T> T read(String value, Class<T> type) {
        return value == null ? null : json.readValue(value, type);
    }

    @Override
    public int purgeBefore(LocalDate cutoff) {
        return jdbc.sql("delete from health_day_metric where day < :cutoff")
                .param("cutoff", Date.valueOf(cutoff))
                .update();
    }
}

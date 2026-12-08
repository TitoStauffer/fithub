package com.fithub.nutrition.infrastructure.persistence;

import com.fithub.nutrition.domain.log.MealLog;
import com.fithub.nutrition.domain.log.MealLogRepository;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Registros de refeição no Postgres do nutrition-service (migrations V10 e V21). */
@Repository
class JdbcMealLogRepository implements MealLogRepository {

    private static final String SELECT = """
            select id, client_id, plan_id, version_id, version_number, meal_position, logged_on, status, eaten_fraction,
                deviation, photo_key, photo_uploaded_at, photo_erased_for_inactivity_at, created_at, updated_at
            from meal_log
            """;

    private final JdbcClient jdbc;

    JdbcMealLogRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional
    public void add(MealLog log) {
        jdbc.sql("""
                        insert into meal_log (id, client_id, plan_id, version_id, version_number, meal_position,
                            logged_on, status, eaten_fraction, deviation, created_at, updated_at)
                        values (:id, :clientId, :planId, :versionId, :versionNumber, :mealPosition, :loggedOn,
                            :status, :eatenFraction, :deviation, :createdAt, :updatedAt)
                        """)
                .param("id", log.id())
                .param("clientId", log.clientId())
                .param("planId", log.planId())
                .param("versionId", log.versionId())
                .param("versionNumber", log.versionNumber())
                .param("mealPosition", log.mealPosition())
                .param("loggedOn", log.loggedOn())
                .param("status", log.status().name())
                .param("eatenFraction", log.eatenFraction())
                .param("deviation", log.deviation())
                .param("createdAt", Timestamp.from(log.createdAt()))
                .param("updatedAt", Timestamp.from(log.updatedAt()))
                .update();
        insertChoices(log);
    }

    @Override
    @Transactional
    public void update(MealLog log) {
        jdbc.sql("""
                        update meal_log set status = :status, eaten_fraction = :eatenFraction, deviation = :deviation,
                            updated_at = :updatedAt
                        where id = :id
                        """)
                .param("id", log.id())
                .param("status", log.status().name())
                .param("eatenFraction", log.eatenFraction())
                .param("deviation", log.deviation())
                .param("updatedAt", Timestamp.from(log.updatedAt()))
                .update();
        jdbc.sql("delete from meal_log_substitution where log_id = :id")
                .param("id", log.id())
                .update();
        jdbc.sql("delete from meal_log_portion where log_id = :id")
                .param("id", log.id())
                .update();
        insertChoices(log);
    }

    @Override
    public void savePhoto(MealLog log) {
        jdbc.sql("""
                        update meal_log set photo_key = :photoKey, photo_uploaded_at = :photoUploadedAt,
                            photo_erased_for_inactivity_at = :erasedAt, updated_at = :updatedAt
                        where id = :id
                        """)
                .param("id", log.id())
                .param("photoKey", log.photo() == null ? null : log.photo().objectKey())
                .param(
                        "photoUploadedAt",
                        log.photo() == null ? null : Timestamp.from(log.photo().uploadedAt()))
                .param(
                        "erasedAt",
                        log.photoErasedForInactivityAt() == null
                                ? null
                                : Timestamp.from(log.photoErasedForInactivityAt()))
                .param("updatedAt", Timestamp.from(log.updatedAt()))
                .update();
    }

    @Override
    public List<String> clearPhotosOfClient(UUID clientId, Instant upTo) {
        // Uma foto confirmada depois do evento é de quem voltou ao app e fica. A marca leva o instante do evento
        // (DEV-0311), e o registro mostra o aviso no lugar da foto.
        return jdbc.sql("""
                        with erased as (
                            select id, photo_key from meal_log
                             where client_id = :client and photo_key is not null and photo_uploaded_at <= :upTo
                               for update)
                        update meal_log l set photo_key = null, photo_uploaded_at = null,
                            photo_erased_for_inactivity_at = :upTo
                          from erased
                         where l.id = erased.id
                        returning erased.photo_key
                        """)
                .param("client", clientId)
                .param("upTo", Timestamp.from(upTo))
                .query(String.class)
                .list();
    }

    @Override
    public void lockPhotosOf(UUID clientId) {
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))")
                .param("key", "meal-photos:" + clientId)
                .query((row, index) -> 1)
                .single();
    }

    @Override
    public boolean hasPhotos(UUID clientId) {
        return jdbc.sql("select exists (select 1 from meal_log where client_id = :client and photo_key is not null)")
                .param("client", clientId)
                .query(Boolean.class)
                .single();
    }

    @Override
    public boolean existsByPhotoKey(String objectKey) {
        return jdbc.sql("select count(*) from meal_log where photo_key = :key")
                        .param("key", objectKey)
                        .query(Long.class)
                        .single()
                > 0;
    }

    /** As alternativas usadas e, na parcial, a quantidade comida de cada alimento. */
    private void insertChoices(MealLog log) {
        for (MealLog.Substitution substitution : log.substitutions()) {
            jdbc.sql("""
                            insert into meal_log_substitution (log_id, item_position, alternative)
                            values (:logId, :itemPosition, :alternative)
                            """)
                    .param("logId", log.id())
                    .param("itemPosition", substitution.itemPosition())
                    .param("alternative", substitution.alternative())
                    .update();
        }
        for (MealLog.Portion portion : log.portions()) {
            jdbc.sql("""
                            insert into meal_log_portion (log_id, item_position, amount)
                            values (:logId, :itemPosition, :amount)
                            """)
                    .param("logId", log.id())
                    .param("itemPosition", portion.itemPosition())
                    .param("amount", portion.amount())
                    .update();
        }
    }

    @Override
    public Optional<MealLog> findById(UUID id) {
        return withChoices(jdbc.sql(SELECT + "where id = :id")
                        .param("id", id)
                        .query(JdbcMealLogRepository::toLog)
                        .list())
                .stream()
                .findFirst();
    }

    @Override
    public List<MealLog> findByPlanAndDay(UUID clientId, UUID planId, LocalDate day) {
        return withChoices(jdbc.sql(
                        SELECT
                                + "where client_id = :clientId and plan_id = :planId and logged_on = :day order by meal_position")
                .param("clientId", clientId)
                .param("planId", planId)
                .param("day", day)
                .query(JdbcMealLogRepository::toLog)
                .list());
    }

    @Override
    public List<MealLog> findByClientInPeriod(UUID clientId, UUID nutritionistId, LocalDate from, LocalDate to) {
        return withChoices(jdbc.sql(SELECT + """
                        where client_id = :clientId and logged_on between :from and :to
                          and plan_id in (select id from meal_plan where nutritionist_id = :nutritionistId)
                        order by logged_on, meal_position
                        """)
                .param("clientId", clientId)
                .param("nutritionistId", nutritionistId)
                .param("from", from)
                .param("to", to)
                .query(JdbcMealLogRepository::toLog)
                .list());
    }

    @Override
    public boolean delete(UUID id) {
        return jdbc.sql("delete from meal_log where id = :id returning photo_key is not null")
                .param("id", id)
                .query(Boolean.class)
                .optional()
                .orElse(false);
    }

    /** Os registros com as alternativas usadas e as porções, numa consulta de cada. */
    private List<MealLog> withChoices(List<MealLog> logs) {
        if (logs.isEmpty()) {
            return logs;
        }
        Map<UUID, List<MealLog.Substitution>> byLog = new HashMap<>();
        jdbc.sql("""
                        select log_id, item_position, alternative from meal_log_substitution
                        where log_id in (:ids) order by item_position
                        """).param("ids", logs.stream().map(MealLog::id).toList()).query(rs -> {
            byLog.computeIfAbsent(rs.getObject("log_id", UUID.class), id -> new ArrayList<>())
                    .add(new MealLog.Substitution(rs.getInt("item_position"), rs.getInt("alternative")));
        });
        Map<UUID, List<MealLog.Portion>> portionsByLog = new HashMap<>();
        jdbc.sql("""
                        select log_id, item_position, amount from meal_log_portion
                        where log_id in (:ids) order by item_position
                        """).param("ids", logs.stream().map(MealLog::id).toList()).query(rs -> {
            portionsByLog
                    .computeIfAbsent(rs.getObject("log_id", UUID.class), id -> new ArrayList<>())
                    .add(new MealLog.Portion(rs.getInt("item_position"), rs.getBigDecimal("amount")));
        });
        return logs.stream()
                .map(log -> new MealLog(
                        log.id(),
                        log.clientId(),
                        log.planId(),
                        log.versionId(),
                        log.versionNumber(),
                        log.mealPosition(),
                        log.loggedOn(),
                        log.status(),
                        byLog.getOrDefault(log.id(), List.of()),
                        portionsByLog.getOrDefault(log.id(), List.of()),
                        log.eatenFraction(),
                        log.deviation(),
                        log.photo(),
                        log.photoErasedForInactivityAt(),
                        log.createdAt(),
                        log.updatedAt()))
                .toList();
    }

    private static MealLog.Photo photoOf(ResultSet row) throws SQLException {
        String key = row.getString("photo_key");
        return key == null
                ? null
                : new MealLog.Photo(key, row.getTimestamp("photo_uploaded_at").toInstant());
    }

    private static Instant instantOrNull(ResultSet row, String column) throws SQLException {
        Timestamp value = row.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private static MealLog toLog(ResultSet row, int index) throws SQLException {
        return new MealLog(
                row.getObject("id", UUID.class),
                row.getObject("client_id", UUID.class),
                row.getObject("plan_id", UUID.class),
                row.getObject("version_id", UUID.class),
                row.getInt("version_number"),
                row.getInt("meal_position"),
                row.getObject("logged_on", LocalDate.class),
                MealLog.Status.valueOf(row.getString("status")),
                List.of(),
                List.of(),
                row.getBigDecimal("eaten_fraction"),
                row.getString("deviation"),
                photoOf(row),
                instantOrNull(row, "photo_erased_for_inactivity_at"),
                row.getTimestamp("created_at").toInstant(),
                row.getTimestamp("updated_at").toInstant());
    }
}

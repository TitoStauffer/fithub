package com.fithub.nutrition.infrastructure.persistence;

import com.fithub.nutrition.domain.plan.Meal;
import com.fithub.nutrition.domain.plan.MealItem;
import com.fithub.nutrition.domain.plan.MealPlan;
import com.fithub.nutrition.domain.plan.MealPlanRepository;
import com.fithub.nutrition.domain.plan.MealPlanStateException;
import com.fithub.nutrition.domain.plan.MealPlanVersion;
import com.fithub.nutrition.domain.plan.NutritionTargets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Time;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

/** Planos alimentares no Postgres do nutrition-service (migration V8). */
@Repository
class JdbcMealPlanRepository implements MealPlanRepository {

    private final JdbcClient jdbc;

    JdbcMealPlanRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** O cabeçalho do plano e o número da versão atual (a maior). */
    private record Header(
            UUID id,
            UUID clientId,
            UUID nutritionistId,
            MealPlan.Status status,
            Instant createdAt,
            Instant updatedAt) {}

    @Override
    @Transactional
    public void add(MealPlan plan) {
        jdbc.sql("""
                        insert into meal_plan (id, client_id, nutritionist_id, status, created_at, updated_at)
                        values (:id, :clientId, :nutritionistId, :status, :createdAt, :updatedAt)
                        """)
                .param("id", plan.id())
                .param("clientId", plan.clientId())
                .param("nutritionistId", plan.nutritionistId())
                .param("status", plan.status().name())
                .param("createdAt", Timestamp.from(plan.createdAt()))
                .param("updatedAt", Timestamp.from(plan.updatedAt()))
                .update();
        insertVersion(plan.id(), plan.current());
    }

    private void insertVersion(UUID planId, MealPlanVersion version) {
        jdbc.sql("""
                        insert into meal_plan_version
                            (id, plan_id, number, name, starts_on, note, published_at, created_at,
                             target_kcal, target_protein_g, target_carbs_g, target_fat_g)
                        values (:id, :planId, :number, :name, :startsOn, :note, :publishedAt, :createdAt,
                            :targetKcal, :targetProteinG, :targetCarbsG, :targetFatG)
                        """)
                .param("id", version.id())
                .param("planId", planId)
                .param("number", version.number())
                .param("name", version.name())
                .param("startsOn", version.startsOn())
                .param("note", version.note())
                .param("publishedAt", timestamp(version.publishedAt()))
                .param("createdAt", Timestamp.from(version.createdAt()))
                .params(targetParams(version.targets()))
                .update();
        for (Meal meal : version.meals()) {
            insertMeal(version.id(), meal);
        }
    }

    @Override
    @Transactional
    public void addVersion(MealPlan plan, Instant readUpdatedAt) {
        // Como no rascunho, o updated_at lido é a guarda: duas edições da mesma versão base, só a primeira grava.
        int changed = jdbc.sql("""
                        update meal_plan set updated_at = :updatedAt
                        where id = :id and updated_at = :baseUpdatedAt
                        """)
                .param("id", plan.id())
                .param("updatedAt", Timestamp.from(plan.updatedAt()))
                .param("baseUpdatedAt", Timestamp.from(readUpdatedAt))
                .update();
        if (changed == 0) {
            throw changedMeanwhile();
        }
        insertVersion(plan.id(), plan.current());
    }

    @Override
    public List<VersionSummary> findVersions(UUID planId) {
        return jdbc.sql("""
                        select number, name, published_at from meal_plan_version
                        where plan_id = :planId order by number
                        """)
                .param("planId", planId)
                .query((rs, index) -> new VersionSummary(
                        rs.getInt("number"), rs.getString("name"), instant(rs.getTimestamp("published_at"))))
                .list();
    }

    @Override
    public Optional<MealPlanVersion> findVersion(UUID planId, int number) {
        return version(planId, "and number = :number", number);
    }

    @Override
    @Transactional
    public void saveDraft(MealPlan plan, Instant readUpdatedAt) {
        // O updated_at lido é a guarda: só grava se o plano ainda é o rascunho lido. Publicar ou outra edição no meio
        // do caminho já trocou o updated_at. O status protege a versão publicada de ser regravada no lugar (BR-09):
        // editar o publicado gera versão nova (addVersion).
        int changed = jdbc.sql("""
                        update meal_plan set updated_at = :updatedAt
                        where id = :id and status = 'DRAFT' and updated_at = :readUpdatedAt
                        """)
                .param("id", plan.id())
                .param("updatedAt", Timestamp.from(plan.updatedAt()))
                .param("readUpdatedAt", Timestamp.from(readUpdatedAt))
                .update();
        if (changed == 0) {
            throw changedMeanwhile();
        }
        MealPlanVersion version = plan.current();
        jdbc.sql("""
                        update meal_plan_version set name = :name, starts_on = :startsOn, note = :note,
                            target_kcal = :targetKcal, target_protein_g = :targetProteinG,
                            target_carbs_g = :targetCarbsG, target_fat_g = :targetFatG
                        where id = :id
                        """)
                .param("id", version.id())
                .param("name", version.name())
                .param("startsOn", version.startsOn())
                .param("note", version.note())
                .params(targetParams(version.targets()))
                .update();
        // As refeições do rascunho são regravadas inteiras; os itens vão junto pelo cascade.
        jdbc.sql("delete from meal where version_id = :versionId")
                .param("versionId", version.id())
                .update();
        for (Meal meal : version.meals()) {
            insertMeal(version.id(), meal);
        }
    }

    @Override
    @Transactional
    public void saveStatus(MealPlan plan, Instant readUpdatedAt) {
        // Publicar e substituir só trocam o estado e a data de publicação: as refeições ficam como estão.
        int changed = jdbc.sql("""
                        update meal_plan set status = :status, updated_at = :updatedAt
                        where id = :id and updated_at = :readUpdatedAt
                        """)
                .param("id", plan.id())
                .param("status", plan.status().name())
                .param("updatedAt", Timestamp.from(plan.updatedAt()))
                .param("readUpdatedAt", Timestamp.from(readUpdatedAt))
                .update();
        if (changed == 0) {
            throw changedMeanwhile();
        }
        jdbc.sql("update meal_plan_version set published_at = :publishedAt where id = :id")
                .param("id", plan.current().id())
                .param("publishedAt", timestamp(plan.current().publishedAt()))
                .update();
    }

    private static MealPlanStateException changedMeanwhile() {
        return MealPlanStateException.editConflict("O plano mudou desde que foi aberto. Recarregue e tente de novo.");
    }

    private static Timestamp timestamp(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    private void insertMeal(UUID versionId, Meal meal) {
        jdbc.sql("""
                        insert into meal (version_id, position, name, suggested_time, note)
                        values (:versionId, :position, :name, :suggestedTime, :note)
                        """)
                .param("versionId", versionId)
                .param("position", meal.position())
                .param("name", meal.name())
                .param("suggestedTime", meal.suggestedTime() == null ? null : Time.valueOf(meal.suggestedTime()))
                .param("note", meal.note())
                .update();
        for (int position = 0; position < meal.items().size(); position++) {
            MealItem item = meal.items().get(position);
            jdbc.sql("""
                            insert into meal_item
                                (version_id, meal_position, position, food_id, amount, measure_id, measure_count)
                            values (:versionId, :mealPosition, :position, :foodId, :amount, :measureId,
                                :measureCount)
                            """)
                    .param("versionId", versionId)
                    .param("mealPosition", meal.position())
                    .param("position", position)
                    .param("foodId", item.foodId())
                    .param("amount", item.amount())
                    .param("measureId", item.measureId())
                    .param("measureCount", item.measureCount())
                    .update();
            for (int alternative = 0; alternative < item.alternatives().size(); alternative++) {
                jdbc.sql("""
                                insert into meal_item_alternative
                                    (version_id, meal_position, item_position, position, food_id, amount)
                                values (:versionId, :mealPosition, :itemPosition, :position, :foodId, :amount)
                                """)
                        .param("versionId", versionId)
                        .param("mealPosition", meal.position())
                        .param("itemPosition", position)
                        .param("position", alternative)
                        .param("foodId", item.alternatives().get(alternative).foodId())
                        .param("amount", item.alternatives().get(alternative).amount())
                        .update();
            }
        }
    }

    @Override
    public Optional<MealPlan> findById(UUID id) {
        return jdbc.sql("""
                        select id, client_id, nutritionist_id, status, created_at, updated_at
                        from meal_plan where id = :id
                        """)
                .param("id", id)
                .query(JdbcMealPlanRepository::toHeader)
                .optional()
                .map(this::withCurrentVersion);
    }

    @Override
    public List<MealPlan> findByClientAndNutritionist(UUID clientId, UUID nutritionistId) {
        return jdbc
                .sql("""
                        select id, client_id, nutritionist_id, status, created_at, updated_at
                        from meal_plan
                        where client_id = :clientId and nutritionist_id = :nutritionistId
                        order by created_at desc, id desc
                        """)
                .param("clientId", clientId)
                .param("nutritionistId", nutritionistId)
                .query(JdbcMealPlanRepository::toHeader)
                .list()
                .stream()
                .map(this::withCurrentVersion)
                .toList();
    }

    @Override
    public Optional<MealPlan> findPublished(UUID clientId) {
        return jdbc.sql("""
                        select id, client_id, nutritionist_id, status, created_at, updated_at
                        from meal_plan where client_id = :clientId and status = 'PUBLISHED'
                        """)
                .param("clientId", clientId)
                .query(JdbcMealPlanRepository::toHeader)
                .optional()
                .map(this::withCurrentVersion);
    }

    /** A versão do plano pelo filtro, com as refeições; sem filtro, a mais nova (a atual). */
    private Optional<MealPlanVersion> version(UUID planId, String filter, Integer number) {
        record VersionRow(
                UUID id,
                int number,
                String name,
                LocalDate startsOn,
                String note,
                Instant publishedAt,
                Instant createdAt,
                NutritionTargets targets) {}
        var query = jdbc.sql("select id, number, name, starts_on, note, published_at, created_at,"
                        + " target_kcal, target_protein_g, target_carbs_g, target_fat_g"
                        + " from meal_plan_version where plan_id = :planId " + filter
                        + " order by number desc limit 1")
                .param("planId", planId);
        if (number != null) {
            query = query.param("number", number);
        }
        return query.query((rs, index) -> new VersionRow(
                        rs.getObject("id", UUID.class),
                        rs.getInt("number"),
                        rs.getString("name"),
                        rs.getObject("starts_on", LocalDate.class),
                        rs.getString("note"),
                        instant(rs.getTimestamp("published_at")),
                        rs.getTimestamp("created_at").toInstant(),
                        NutritionTargets.of(
                                rs.getObject("target_kcal", Integer.class),
                                rs.getBigDecimal("target_protein_g"),
                                rs.getBigDecimal("target_carbs_g"),
                                rs.getBigDecimal("target_fat_g"))))
                .optional()
                .map(row -> new MealPlanVersion(
                        row.id(),
                        row.number(),
                        row.name(),
                        row.startsOn(),
                        row.note(),
                        meals(row.id()),
                        row.publishedAt(),
                        row.createdAt(),
                        row.targets()));
    }

    /** As metas da versão como parâmetros; sem meta, todas nulas (DEV-0277). */
    private static Map<String, Object> targetParams(NutritionTargets targets) {
        Map<String, Object> params = new HashMap<>();
        params.put("targetKcal", targets == null ? null : targets.kcal());
        params.put("targetProteinG", targets == null ? null : targets.proteinG());
        params.put("targetCarbsG", targets == null ? null : targets.carbsG());
        params.put("targetFatG", targets == null ? null : targets.fatG());
        return params;
    }

    private MealPlan withCurrentVersion(Header header) {
        MealPlanVersion version = version(header.id(), "", null).orElseThrow();
        return new MealPlan(
                header.id(),
                header.clientId(),
                header.nutritionistId(),
                header.status(),
                version,
                header.createdAt(),
                header.updatedAt());
    }

    private List<Meal> meals(UUID versionId) {
        Map<List<Integer>, List<MealItem.Alternative>> alternatives = new LinkedHashMap<>();
        jdbc.sql("""
                        select meal_position, item_position, food_id, amount
                        from meal_item_alternative where version_id = :versionId
                        order by meal_position, item_position, position
                        """).param("versionId", versionId).query(rs -> {
            alternatives
                    .computeIfAbsent(
                            List.of(rs.getInt("meal_position"), rs.getInt("item_position")), key -> new ArrayList<>())
                    .add(new MealItem.Alternative(rs.getObject("food_id", UUID.class), rs.getBigDecimal("amount")));
        });
        Map<Integer, List<MealItem>> items = new LinkedHashMap<>();
        jdbc.sql("""
                        select meal_position, position, food_id, amount, measure_id, measure_count
                        from meal_item where version_id = :versionId
                        order by meal_position, position
                        """).param("versionId", versionId).query(rs -> {
            UUID measureId = rs.getObject("measure_id", UUID.class);
            // A medida apagada pela nutricionista vira vazia (on delete set null); a contagem perde o sentido.
            items.computeIfAbsent(rs.getInt("meal_position"), position -> new ArrayList<>())
                    .add(new MealItem(
                            rs.getObject("food_id", UUID.class),
                            rs.getBigDecimal("amount"),
                            measureId,
                            measureId == null ? null : rs.getBigDecimal("measure_count"),
                            alternatives.getOrDefault(
                                    List.of(rs.getInt("meal_position"), rs.getInt("position")), List.of())));
        });
        return jdbc.sql("""
                        select position, name, suggested_time, note
                        from meal where version_id = :versionId
                        order by position
                        """)
                .param("versionId", versionId)
                .query((rs, index) -> {
                    int position = rs.getInt("position");
                    return new Meal(
                            position,
                            rs.getString("name"),
                            rs.getObject("suggested_time", LocalTime.class),
                            rs.getString("note"),
                            items.getOrDefault(position, List.of()));
                })
                .list();
    }

    private static Header toHeader(ResultSet row, int index) throws SQLException {
        return new Header(
                row.getObject("id", UUID.class),
                row.getObject("client_id", UUID.class),
                row.getObject("nutritionist_id", UUID.class),
                MealPlan.Status.valueOf(row.getString("status")),
                row.getTimestamp("created_at").toInstant(),
                row.getTimestamp("updated_at").toInstant());
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}

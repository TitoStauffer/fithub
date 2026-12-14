package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.AdminAudit;
import com.fithub.account.domain.subscription.PlanCatalog;
import com.fithub.account.domain.subscription.PlanCatalogRepository;
import com.fithub.account.domain.subscription.Subscription;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * O catálogo dos planos no Postgres do account-service (V17). Com o banco vazio, a leitura grava o catálogo da
 * configuração; duas instâncias subindo juntas gravam o mesmo, e a segunda não muda nada.
 */
@Repository
class JdbcPlanCatalogRepository implements PlanCatalogRepository {

    private static final String SELECT = "select plan, price, max_active_clients from plan_catalog";

    private final JdbcClient jdbc;
    private final PlanCatalog seed;

    JdbcPlanCatalogRepository(JdbcClient jdbc, Seed seed) {
        this.jdbc = jdbc;
        this.seed = seed.catalog();
    }

    @Override
    public PlanCatalog current() {
        Map<Subscription.Plan, PlanCatalog.Terms> terms = read(SELECT);
        if (terms.size() < Subscription.Plan.values().length) {
            seed();
            terms = read(SELECT);
        }
        return new PlanCatalog(terms);
    }

    @Override
    public PlanCatalog lockCurrent() {
        current();
        return new PlanCatalog(read(SELECT + " for update"));
    }

    @Override
    public void replace(PlanCatalog catalog) {
        catalog.terms()
                .forEach((plan, terms) -> jdbc.sql("""
                        update plan_catalog set price = :price, max_active_clients = :max where plan = :plan
                        """)
                        .param("price", terms.price())
                        .param("max", max(terms))
                        .param("plan", plan.name())
                        .update());
    }

    @Override
    public List<Change> changes(int limit) {
        return jdbc.sql("""
                        select admin_id, acted_at, previous_value, new_value from admin_action_log
                         where action = :action
                         order by acted_at desc, id desc
                         limit :limit
                        """)
                .param("action", AdminAudit.Action.PLAN_CATALOG_CHANGED.name())
                .param("limit", limit)
                .query((row, index) -> new Change(
                        row.getString("admin_id"),
                        row.getTimestamp("acted_at").toInstant(),
                        PlanCatalog.parseDescription(row.getString("previous_value")),
                        PlanCatalog.parseDescription(row.getString("new_value"))))
                .list();
    }

    private void seed() {
        seed.terms()
                .forEach((plan, terms) -> jdbc.sql("""
                        insert into plan_catalog (plan, price, max_active_clients) values (:plan, :price, :max)
                        on conflict (plan) do nothing
                        """)
                        .param("plan", plan.name())
                        .param("price", terms.price())
                        .param("max", max(terms))
                        .update());
    }

    private Map<Subscription.Plan, PlanCatalog.Terms> read(String sql) {
        Map<Subscription.Plan, PlanCatalog.Terms> terms = new EnumMap<>(Subscription.Plan.class);
        jdbc.sql(sql)
                .query((row, index) -> Map.entry(Subscription.Plan.valueOf(row.getString("plan")), terms(row)))
                .list()
                .forEach(entry -> terms.put(entry.getKey(), entry.getValue()));
        return terms;
    }

    private static PlanCatalog.Terms terms(ResultSet row) throws SQLException {
        BigDecimal price = row.getBigDecimal("price");
        int max = row.getInt("max_active_clients");
        return new PlanCatalog.Terms(price, row.wasNull() ? OptionalInt.empty() : OptionalInt.of(max));
    }

    private static Integer max(PlanCatalog.Terms terms) {
        OptionalInt max = terms.maxActiveClients();
        return max.isPresent() ? max.getAsInt() : null;
    }
}

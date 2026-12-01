package com.fithub.account.infrastructure.metrics;

import static org.assertj.core.api.Assertions.assertThat;

import com.fithub.commons.metrics.AggregateGauges;
import com.fithub.testing.service.ServiceIntegrationTest;
import io.micrometer.core.instrument.Meter;
import io.micrometer.core.instrument.MeterRegistry;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

/** Profissionais por tipo e plano em vigor (DEV-0113, DEV-0247), só a contagem. */
@TestPropertySource(properties = "fithub.professional.role-retry.enabled=false")
class SubscriptionMetricsTest extends ServiceIntegrationTest {

    @Autowired
    JdbcClient jdbc;

    @Autowired
    AggregateGauges gauges;

    @Autowired
    MeterRegistry registry;

    @Test
    void countsProfessionalsByTypeAndPlanInForce() {
        // Confere o acréscimo sobre o banco, que é compartilhado com as outras classes de teste.
        gauges.refresh();
        Map<String, Double> before = values();
        Instant now = Instant.now();
        // Nunca pagou: Início.
        professional("PERSONAL", "START", null);
        // Pagou o Profissional e o período acabou há 1 minuto: Início.
        professional("PERSONAL", "PROFESSIONAL", now.minus(Duration.ofMinutes(1)));
        // Profissional pago até amanhã.
        professional("NUTRITIONIST", "PROFESSIONAL", now.plus(Duration.ofDays(1)));
        // Ilimitado pago por mais 30 dias, e outro com o período vencido (Início).
        professional("NUTRITIONIST", "UNLIMITED", now.plus(Duration.ofDays(30)));
        professional("NUTRITIONIST", "UNLIMITED", now.minus(Duration.ofDays(1)));

        gauges.refresh();
        Map<String, Double> after = values();
        after.replaceAll((key, value) -> value - before.get(key));

        assertThat(after)
                .containsEntry("PERSONAL START", 2.0)
                .containsEntry("PERSONAL PROFESSIONAL", 0.0)
                .containsEntry("PERSONAL UNLIMITED", 0.0)
                .containsEntry("NUTRITIONIST START", 1.0)
                .containsEntry("NUTRITIONIST PROFESSIONAL", 1.0)
                .containsEntry("NUTRITIONIST UNLIMITED", 1.0);
    }

    private Map<String, Double> values() {
        Map<String, Double> values = new HashMap<>();
        for (String type : new String[] {"PERSONAL", "NUTRITIONIST"}) {
            for (String plan : new String[] {"START", "PROFESSIONAL", "UNLIMITED"}) {
                values.put(type + " " + plan, value(type, plan));
            }
        }
        return values;
    }

    @Test
    void theMetricOnlyCarriesTypeAndStatusTags() {
        for (Meter meter : registry.find(SubscriptionMetrics.PROFESSIONALS).meters()) {
            assertThat(meter.getId().getTags())
                    .extracting(tag -> tag.getKey())
                    .containsExactlyInAnyOrder("type", "status");
        }
        assertThat(registry.find(SubscriptionMetrics.PROFESSIONALS).meters()).hasSize(6);
    }

    private double value(String type, String plan) {
        return registry.get(SubscriptionMetrics.PROFESSIONALS)
                .tag("type", type)
                .tag("status", plan)
                .gauge()
                .value();
    }

    private void professional(String type, String plan, Instant paidUntil) {
        UUID organization = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into organization (id, owner_account_id, created_at) values (?, ?, now())")
                .params(organization, id.toString())
                .update();
        boolean personal = type.equals("PERSONAL");
        jdbc.sql("insert into professional (id, account_id, type, council, registration_number, registration_category,"
                        + " registration_state, situation, organization_id, role_status, created_at, name)"
                        + " values (?, ?, ?, ?, '123', ?, 'SP', 'DECLARED', ?, 'ASSIGNED', now() - interval '60 days',"
                        + " 'Profissional de teste')")
                .params(id, id.toString(), type, personal ? "CREF" : "CRN", personal ? "G" : null, organization)
                .update();
        jdbc.sql("insert into subscription (professional_id, plan, paid_until, created_at)"
                        + " values (?, ?, ?, now() - interval '60 days')")
                .params(id, plan, paidUntil == null ? null : Timestamp.from(paidUntil))
                .update();
    }
}

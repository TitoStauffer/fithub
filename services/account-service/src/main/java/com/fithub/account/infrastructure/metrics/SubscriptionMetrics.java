package com.fithub.account.infrastructure.metrics;

import com.fithub.commons.metrics.AggregateGauges;
import io.micrometer.core.instrument.Tags;
import java.sql.Timestamp;
import java.time.Clock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Métricas de sucesso do PRD da assinatura (DEV-0113, DEV-0247): profissionais por tipo e pelo plano em vigor, só a
 * contagem, com o plano no rótulo `status` (o AggregateGauges só aceita `type` e `status`). O plano segue {@code Subscription.planAt()}: o pago (Profissional ou Ilimitado) enquanto o período pago
 * vale, o Início depois. "Pagantes" são os do Profissional e do Ilimitado.
 */
@Component
class SubscriptionMetrics {

    static final String PROFESSIONALS = "fithub.professionals";

    private static final String START = "not coalesce(s.paid_until > :now, false)";
    private static final String PROFESSIONAL = "s.paid_until > :now and s.plan = 'PROFESSIONAL'";
    private static final String UNLIMITED = "s.paid_until > :now and s.plan = 'UNLIMITED'";

    SubscriptionMetrics(AggregateGauges gauges, JdbcClient jdbc, Clock clock) {
        for (String type : new String[] {"PERSONAL", "NUTRITIONIST"}) {
            register(gauges, jdbc, clock, type, "START", START);
            register(gauges, jdbc, clock, type, "PROFESSIONAL", PROFESSIONAL);
            register(gauges, jdbc, clock, type, "UNLIMITED", UNLIMITED);
        }
    }

    private static void register(
            AggregateGauges gauges, JdbcClient jdbc, Clock clock, String type, String plan, String condition) {
        gauges.register(
                PROFESSIONALS,
                "Profissionais por tipo e plano em vigor",
                Tags.of("type", type, "status", plan),
                () -> jdbc.sql("select count(*) from subscription s join professional p on p.id = s.professional_id"
                                + " where p.type = :type and " + condition)
                        .param("type", type)
                        .param("now", Timestamp.from(clock.instant()))
                        .query(Long.class)
                        .single());
    }
}

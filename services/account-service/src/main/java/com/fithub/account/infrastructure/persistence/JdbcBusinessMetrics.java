package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.BusinessMetrics;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Os números do negócio no Postgres do account-service (DEV-0329). Cada consulta agrupa por mês do calendário de São
 * Paulo e devolve só a contagem ou a soma do mês.
 */
@Repository
class JdbcBusinessMetrics implements BusinessMetrics {

    private final JdbcClient jdbc;

    JdbcBusinessMetrics(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** O mês de um instante, no calendário de São Paulo (regra "mês" do ADR-021). */
    private static String monthOf(String column) {
        return "to_char(" + column + " at time zone 'America/Sao_Paulo', 'YYYY-MM')";
    }

    @Override
    public Snapshot snapshot(Instant now) {
        // O plano em vigor segue Subscription.planAt: o pago enquanto o período pago vale, o Início depois.
        return jdbc.sql("""
                        select count(*) as professionals,
                               count(*) filter (where not coalesce(s.paid_until > :now, false)) as start_plan,
                               count(*) filter (where s.paid_until > :now and s.plan = 'PROFESSIONAL')
                                   as professional_plan,
                               count(*) filter (where s.paid_until > :now and s.plan = 'UNLIMITED') as unlimited_plan,
                               (select count(*) from client_plus where paid_until > :now) as plus_clients
                          from professional p
                          left join subscription s on s.professional_id = p.id
                        """)
                .param("now", Timestamp.from(now))
                .query((row, index) -> new Snapshot(
                        row.getLong("professionals"),
                        row.getLong("start_plan"),
                        row.getLong("professional_plan"),
                        row.getLong("unlimited_plan"),
                        row.getLong("plus_clients")))
                .single();
    }

    @Override
    public List<Month> months(YearMonth first, YearMonth last) {
        // Sem janela no SQL: o laço abaixo já descarta o mês fora dos 12, então um filtro pela data não mudaria o
        // resultado (e, sem índice nessas colunas, não pouparia a leitura). A janela é o laço.
        Map<String, BigDecimal> newProfessionals = byMonth(
                "select " + monthOf("created_at") + " as month, count(*) as total from professional group by 1");
        // Assinatura nova: a do Asaas que nasceu no mês, do profissional ou do Plus.
        Map<String, BigDecimal> newSubscriptions = byMonth("select month, count(*) as total from ("
                + "select " + monthOf("created_at") + " as month from payment_subscription"
                + " union all select " + monthOf("linked_at") + " from plus_subscription) n group by month");
        // Receita: cobranças confirmadas no mês; a estornada sai do mês em que foi confirmada.
        Map<String, BigDecimal> revenue = byMonth("select month, sum(amount) as total from ("
                + "select " + monthOf("confirmed_at") + " as month, value as amount"
                + " from subscription_payment where refunded_at is null"
                + " union all select " + monthOf("confirmed_at") + ", paid_value"
                + " from plus_payment where refunded_at is null) r group by month");
        // Conversão: a primeira cobrança confirmada da pessoa, mesmo que estornada depois; voltar a pagar não conta.
        Map<String, BigDecimal> professionalConversions =
                byMonth("select " + monthOf("first_paid") + " as month, count(*) as total from ("
                        + "select professional_id, min(confirmed_at) as first_paid from subscription_payment"
                        + " group by professional_id) f group by 1");
        Map<String, BigDecimal> plusConversions =
                byMonth("select " + monthOf("first_paid") + " as month, count(*) as total from ("
                        + "select s.client_id, min(p.confirmed_at) as first_paid from plus_payment p"
                        + " join plus_subscription s on s.id = p.subscription_id group by s.client_id) f group by 1");
        // Cancelamento: a assinatura do Asaas que terminou no mês, por qualquer motivo.
        Map<String, BigDecimal> cancellations = byMonth("select month, count(*) as total from ("
                + "select " + monthOf("ended_at") + " as month from payment_subscription where ended_at is not null"
                + " union all select " + monthOf("ended_at") + " from plus_subscription where ended_at is not null)"
                + " c group by month");

        List<Month> months = new ArrayList<>();
        for (YearMonth month = first; !month.isAfter(last); month = month.plusMonths(1)) {
            String key = month.toString();
            months.add(new Month(
                    month,
                    count(newProfessionals, key),
                    count(newSubscriptions, key),
                    revenue.getOrDefault(key, BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP),
                    count(professionalConversions, key),
                    count(plusConversions, key),
                    count(cancellations, key)));
        }
        return months;
    }

    private Map<String, BigDecimal> byMonth(String sql) {
        return jdbc
                .sql(sql)
                .query((row, index) -> Map.entry(row.getString("month"), row.getBigDecimal("total")))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    private static long count(Map<String, BigDecimal> totals, String month) {
        return totals.getOrDefault(month, BigDecimal.ZERO).longValueExact();
    }
}

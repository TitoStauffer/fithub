package com.fithub.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.testing.service.ServiceIntegrationTest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * A migration V5 (DEV-0099) dá o teste grátis aos profissionais cadastrados antes dela, e a V9 (DEV-0230) os leva aos
 * planos novos; a V12 (DEV-0232) põe o plano nos checkouts e a V13 (DEV-0300) nas assinaturas do Asaas; a V11 (DEV-0231) e a V16
 * (DEV-0359) forçam a republicação do {@code AssinaturaAlterada}. Roda as migrations num schema separado: grava os dados como existiam antes da migration e então a
 * aplica.
 */
class SubscriptionMigrationTest extends ServiceIntegrationTest {

    @Autowired
    DataSource dataSource;

    @Test
    void earlierRegistrationsGetThe14DayTrial() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .locations("classpath:db/migration")
                .target("4")
                .load()
                .migrate();
        JdbcClient jdbc = JdbcClient.create(dataSource);
        UUID account = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        jdbc.sql("insert into " + schema
                        + ".organization (id, owner_account_id, created_at) values (:id, :owner, now())")
                .param("id", organization)
                .param("owner", account.toString())
                .update();
        jdbc.sql("insert into " + schema + ".professional (id, account_id, name, type, council, registration_number,"
                        + " registration_category, registration_state, situation, organization_id, role_status,"
                        + " created_at) values (:id, :account, 'Ana', 'NUTRITIONIST', 'CRN', '1234', null, 'SP',"
                        + " 'DECLARED', :organization, 'ASSIGNED', now() - interval '90 days')")
                .param("id", account)
                .param("account", account.toString())
                .param("organization", organization)
                .update();

        Instant before = Instant.now().minusSeconds(5);
        migrate(schema, "5");

        Timestamp trialEndsAt = jdbc.sql(
                        "select trial_ends_at from " + schema + ".subscription where professional_id = :id")
                .param("id", account)
                .query(Timestamp.class)
                .single();
        // O teste conta a partir da migration, não do cadastro antigo.
        assertThat(trialEndsAt.toInstant()).isAfter(before.plus(Duration.ofDays(14)));
        assertThat(trialEndsAt.toInstant())
                .isBefore(Instant.now().plus(Duration.ofDays(14)).plusSeconds(60));
        String plan = jdbc.sql("select plan from " + schema + ".subscription where professional_id = :id")
                .param("id", account)
                .query(String.class)
                .single();
        assertThat(plan).isEqualTo("PROFESSIONAL_MONTHLY");
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    private void migrate(String schema, String target) {
        Flyway.configure()
                .dataSource(dataSource)
                .schemas(schema)
                .locations("classpath:db/migration")
                .target(target)
                .load()
                .migrate();
    }

    // Decisão do Tito em 01/12/2026: quem estava no teste vai para o Início; quem pagou o plano antigo fica no
    // Ilimitado até o fim do período pago, que não muda.
    @Test
    void theTrialEndsAndWhoPaidTheOldPlanKeepsTheUnlimitedPlan() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        migrate(schema, "8");
        JdbcClient jdbc = JdbcClient.create(dataSource);
        UUID trial = professional(jdbc, schema);
        UUID paid = professional(jdbc, schema);
        UUID expired = professional(jdbc, schema);
        Timestamp paidUntil = Timestamp.from(Instant.parse("2027-01-11T03:00:00Z"));
        jdbc.sql("update " + schema + ".subscription set paid_until = :until where professional_id = :id")
                .param("until", paidUntil)
                .param("id", paid)
                .update();
        // Pagou e o período acabou: também fica no Ilimitado, que já não vale (vale o Início pelas datas).
        jdbc.sql("update " + schema
                        + ".subscription set paid_until = now() - interval '1 day' where professional_id = :id")
                .param("id", expired)
                .update();

        migrate(schema, "9");

        assertThat(row(jdbc, schema, trial)).isEqualTo("START||");
        assertThat(row(jdbc, schema, paid)).isEqualTo("UNLIMITED|" + paidUntil.toInstant() + "|");
        assertThat(row(jdbc, schema, expired)).startsWith("UNLIMITED|");
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    // Code Review do PR #487: a V11 muda o limite do Início de quem já existe; apagar os limites publicados faz a
    // subida republicar o AssinaturaAlterada de todos.
    @Test
    void theRegistrationReviewMigrationForcesTheRepublicationOfThePlanLimits() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        migrate(schema, "10");
        JdbcClient jdbc = JdbcClient.create(dataSource);
        jdbc.sql("insert into " + schema + ".plan_catalog_state (id, fingerprint, published_at)"
                        + " values (1, 'START=3;PROFESSIONAL=15;UNLIMITED=unlimited;', now())")
                .update();

        migrate(schema, "11");

        assertThat(jdbc.sql("select count(*) from " + schema + ".plan_catalog_state")
                        .query(Integer.class)
                        .single())
                .isZero();
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    // DEV-0359: o client-service ganha um consumidor do AssinaturaAlterada; apagar os limites publicados faz a subida
    // republicar o evento de todos, para a fila nova receber quem já existe.
    @Test
    void theClientServiceConsumerMigrationForcesTheRepublicationOfTheSubscriptions() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        migrate(schema, "15");
        JdbcClient jdbc = JdbcClient.create(dataSource);
        jdbc.sql("insert into " + schema + ".plan_catalog_state (id, fingerprint, published_at)"
                        + " values (1, 'START=3;PROFESSIONAL=15;UNLIMITED=unlimited;', now())")
                .update();

        migrate(schema, "16");

        assertThat(jdbc.sql("select count(*) from " + schema + ".plan_catalog_state")
                        .query(Integer.class)
                        .single())
                .isZero();
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    // DEV-0232: o checkout de antes vendia o plano único de então, que vale como o Ilimitado. Depois da V12, todo
    // checkout novo diz o plano: o padrão serviu só às linhas que já existiam.
    @Test
    void checkoutsFromBeforeThePlansSellTheUnlimitedAndNewOnesMustSayThePlan() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        migrate(schema, "11");
        JdbcClient jdbc = JdbcClient.create(dataSource);
        UUID account = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        jdbc.sql("insert into " + schema
                        + ".organization (id, owner_account_id, created_at) values (:id, :owner, now())")
                .param("id", organization)
                .param("owner", account.toString())
                .update();
        jdbc.sql("insert into " + schema + ".professional (id, account_id, name, type, council, registration_number,"
                        + " registration_category, registration_state, situation, organization_id, role_status,"
                        + " created_at) values (:id, :account, 'Ana', 'NUTRITIONIST', 'CRN', '1234', null, 'SP',"
                        + " 'DECLARED', :organization, 'ASSIGNED', now())")
                .param("id", account)
                .param("account", account.toString())
                .param("organization", organization)
                .update();
        jdbc.sql("insert into " + schema + ".payment_checkout (id, link, professional_id, launch, value, created_at)"
                        + " values ('chk_antigo', 'https://asaas.test/c', :id, true, 150, now())")
                .param("id", account)
                .update();

        migrate(schema, "12");

        assertThat(jdbc.sql("select plan from " + schema + ".payment_checkout where id = 'chk_antigo'")
                        .query(String.class)
                        .single())
                .isEqualTo("UNLIMITED");
        assertThatThrownBy(() -> jdbc.sql("insert into " + schema
                                + ".payment_checkout (id, link, professional_id, value, created_at)"
                                + " values ('chk_sem_plano', 'https://asaas.test/c', :id, 49.90, now())")
                        .param("id", account)
                        .update())
                .hasMessageContaining("plan");
        assertThatThrownBy(() -> jdbc.sql("insert into " + schema
                                + ".payment_checkout (id, link, professional_id, plan, value, created_at)"
                                + " values ('chk_inicio', 'https://asaas.test/c', :id, 'START', 49.90, now())")
                        .param("id", account)
                        .update())
                .hasMessageContaining("ck_payment_checkout_plan");
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    // DEV-0300: a assinatura do Asaas que já existe paga o plano do checkout que a gerou; a nova sempre diz o plano.
    @Test
    void asaasSubscriptionsPayThePlanOfTheirCheckout() {
        String schema =
                "migracao_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        migrate(schema, "12");
        JdbcClient jdbc = JdbcClient.create(dataSource);
        UUID account = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        jdbc.sql("insert into " + schema
                        + ".organization (id, owner_account_id, created_at) values (:id, :owner, now())")
                .param("id", organization)
                .param("owner", account.toString())
                .update();
        jdbc.sql("insert into " + schema + ".professional (id, account_id, name, type, council, registration_number,"
                        + " registration_category, registration_state, situation, organization_id, role_status,"
                        + " created_at) values (:id, :account, 'Ana', 'NUTRITIONIST', 'CRN', '1234', null, 'SP',"
                        + " 'DECLARED', :organization, 'ASSIGNED', now())")
                .param("id", account)
                .param("account", account.toString())
                .param("organization", organization)
                .update();
        for (String plan : new String[] {"PROFESSIONAL", "UNLIMITED"}) {
            jdbc.sql("insert into " + schema + ".payment_checkout (id, link, professional_id, plan, value, created_at)"
                            + " values (:id, 'https://asaas.test/c', :professional, :plan, 49.90, now())")
                    .param("id", "chk_" + plan)
                    .param("professional", account)
                    .param("plan", plan)
                    .update();
            jdbc.sql("insert into " + schema + ".payment_subscription (id, checkout_id, professional_id, created_at)"
                            + " values (:id, :checkout, :professional, now())")
                    .param("id", "sub_" + plan)
                    .param("checkout", "chk_" + plan)
                    .param("professional", account)
                    .update();
        }

        migrate(schema, "13");

        assertThat(jdbc.sql("select id || '=' || plan from " + schema + ".payment_subscription order by id")
                        .query(String.class)
                        .list())
                .containsExactly("sub_PROFESSIONAL=PROFESSIONAL", "sub_UNLIMITED=UNLIMITED");
        jdbc.sql("insert into " + schema + ".payment_checkout (id, link, professional_id, plan, value, created_at)"
                        + " values ('chk_novo', 'https://asaas.test/c', :id, 'UNLIMITED', 99.90, now())")
                .param("id", account)
                .update();
        assertThatThrownBy(() -> jdbc.sql("insert into " + schema
                                + ".payment_subscription (id, checkout_id, professional_id, created_at)"
                                + " values ('sub_sem_plano', 'chk_novo', :id, now())")
                        .param("id", account)
                        .update())
                .hasMessageContaining("plan");
        assertThatThrownBy(() -> jdbc.sql("insert into " + schema
                                + ".payment_subscription (id, checkout_id, professional_id, plan, created_at)"
                                + " values ('sub_inicio', 'chk_novo', :id, 'START', now())")
                        .param("id", account)
                        .update())
                .hasMessageContaining("ck_payment_subscription_plan");
        jdbc.sql("drop schema " + schema + " cascade").update();
    }

    /** Um profissional como a V8 o gravava, com a assinatura em teste. */
    private static UUID professional(JdbcClient jdbc, String schema) {
        UUID account = UUID.randomUUID();
        UUID organization = UUID.randomUUID();
        jdbc.sql("insert into " + schema
                        + ".organization (id, owner_account_id, created_at) values (:id, :owner, now())")
                .param("id", organization)
                .param("owner", account.toString())
                .update();
        jdbc.sql("insert into " + schema + ".professional (id, account_id, name, type, council, registration_number,"
                        + " registration_category, registration_state, situation, organization_id, role_status,"
                        + " created_at) values (:id, :account, 'Ana', 'NUTRITIONIST', 'CRN', '1234', null, 'SP',"
                        + " 'DECLARED', :organization, 'ASSIGNED', now() - interval '30 days')")
                .param("id", account)
                .param("account", account.toString())
                .param("organization", organization)
                .update();
        jdbc.sql("insert into " + schema + ".subscription (professional_id, plan, trial_ends_at, paid_until,"
                        + " created_at) values (:id, 'PROFESSIONAL_MONTHLY', now() + interval '4 days', null,"
                        + " now() - interval '10 days')")
                .param("id", account)
                .update();
        return account;
    }

    /** Plano, fim do período pago e fim do teste, separados por barra; vazio para nulo. */
    private static String row(JdbcClient jdbc, String schema, UUID professional) {
        return jdbc.sql("select plan, paid_until, trial_ends_at from " + schema
                        + ".subscription where professional_id = :id")
                .param("id", professional)
                .query((rs, i) -> rs.getString("plan") + "|"
                        + (rs.getTimestamp("paid_until") == null
                                ? ""
                                : rs.getTimestamp("paid_until").toInstant()) + "|"
                        + (rs.getTimestamp("trial_ends_at") == null
                                ? ""
                                : rs.getTimestamp("trial_ends_at").toInstant()))
                .single();
    }
}

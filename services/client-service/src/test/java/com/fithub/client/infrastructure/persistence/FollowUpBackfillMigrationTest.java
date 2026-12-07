package com.fithub.client.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.professional.ProfessionalType;
import com.fithub.testing.service.ServiceIntegrationTest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Guardas de banco da migration V19 (DEV-0224), por escrita direta, sem passar pelo domínio: a faixa, o padrão e a
 * obrigatoriedade da duração do convite, e a data obrigatória do vínculo. E o preenchimento da mesma migration: o vínculo que já existia ganha 3 meses a partir da migration se está ativo,
 * e fica com o dia do encerramento se está encerrado. O SQL é o próprio comando da migration, rodado numa transação
 * desfeita no fim, para não mudar o que outros testes gravaram no banco compartilhado.
 */
class FollowUpBackfillMigrationTest extends ServiceIntegrationTest {

    private static final String MIGRATION = "/db/migration/V19__acompanhamento_ate.sql";

    private static final LocalDate UNSET = LocalDate.of(1900, 1, 1);

    @Autowired
    JdbcClient jdbc;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    RecordProfessional recordProfessional;

    @Test
    void anExistingLinkGets3MonthsAndAnEndedOneKeepsTheDayItEnded() throws IOException {
        String backfill = backfill();
        UUID active = UUID.randomUUID();
        UUID ended = UUID.randomUUID();
        UUID professional = UUID.randomUUID();
        recordProfessional.registered(
                professional, ProfessionalType.PERSONAL_TRAINER, "Paulo", Instant.parse("2026-09-01T10:00:00Z"));

        List<LocalDate> dates = transaction.execute(status -> {
            link(active, professional, "ACTIVE");
            link(ended, professional, "ENDED");
            jdbc.sql(backfill).update();
            LocalDate today = jdbc.sql("select (now() at time zone 'America/Sao_Paulo')::date")
                    .query(LocalDate.class)
                    .single();
            List<LocalDate> result = List.of(today, until(active), until(ended));
            status.setRollbackOnly();
            return result;
        });

        LocalDate today = dates.get(0);
        assertThat(dates.get(1)).isEqualTo(today.plusMonths(3));
        // Encerrado às 02h de 15/10 em UTC: no calendário de São Paulo ainda era dia 14.
        assertThat(dates.get(2)).isEqualTo(LocalDate.of(2026, 10, 14));
    }

    @Test
    void theDatabaseRejectsADurationOutsideOneToTwelveEvenByDirectWrite() {
        UUID professional = professional();

        for (String months : new String[] {"0", "13"}) {
            assertThatThrownBy(() -> invitation(professional, ", follow_up_months", ", " + months))
                    .isInstanceOf(DataIntegrityViolationException.class)
                    .hasMessageContaining("ck_invitation_follow_up_months");
        }
        assertThat(followUpMonths(invitation(professional, ", follow_up_months", ", 1")))
                .isEqualTo(1);
        assertThat(followUpMonths(invitation(professional, ", follow_up_months", ", 12")))
                .isEqualTo(12);
    }

    @Test
    void theDatabaseDefaultsTheDurationTo3MonthsAndRejectsItMissingEvenByDirectWrite() {
        UUID professional = professional();

        // Quem grava sem a coluna (como os convites anteriores à migration) fica com 3 meses.
        assertThat(followUpMonths(invitation(professional, "", ""))).isEqualTo(3);
        assertThatThrownBy(() -> invitation(professional, ", follow_up_months", ", null"))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("follow_up_months");
    }

    @Test
    void theDatabaseRejectsALinkWithoutTheFollowUpDateEvenByDirectWrite() {
        UUID professional = professional();

        assertThatThrownBy(() -> jdbc.sql(
                                "insert into client_link (id, client_id, professional_id, professional_type, status,"
                                        + " started_at, follow_up_until, shares_training_history) values (:id, :client, :professional,"
                                        + " 'PERSONAL_TRAINER', 'ACTIVE', now(), null, true)")
                        .param("id", UUID.randomUUID())
                        .param("client", UUID.randomUUID())
                        .param("professional", professional)
                        .update())
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("follow_up_until");
    }

    private UUID professional() {
        UUID professional = UUID.randomUUID();
        recordProfessional.registered(
                professional, ProfessionalType.PERSONAL_TRAINER, "Paulo", Instant.parse("2026-09-01T10:00:00Z"));
        return professional;
    }

    /** Convite gravado direto na tabela; a coluna e o valor da duração entram como texto, para testar a falta dela. */
    private UUID invitation(UUID professional, String column, String value) {
        UUID id = UUID.randomUUID();
        jdbc.sql("insert into invitation (id, professional_id, token_hash, code_hash, status, expires_at, created_at"
                        + column + ") values (:id, :professional, :token, :code, 'PENDING', now() + interval '7 days',"
                        + " now()" + value + ")")
                .param("id", id)
                .param("professional", professional)
                .param("token", hash())
                .param("code", hash())
                .update();
        return id;
    }

    private static String hash() {
        return (UUID.randomUUID().toString() + UUID.randomUUID()).replace("-", "");
    }

    private int followUpMonths(UUID invitation) {
        return jdbc.sql("select follow_up_months from invitation where id = :id")
                .param("id", invitation)
                .query(Integer.class)
                .single();
    }

    private void link(UUID id, UUID professional, String status) {
        boolean ended = status.equals("ENDED");
        jdbc.sql("insert into client_link (id, client_id, professional_id, professional_type, status, started_at,"
                        + " ended_at, ended_by, follow_up_until, shares_training_history) values (:id, :client, :professional,"
                        + " 'PERSONAL_TRAINER', :status, timestamptz '2026-09-01 12:00:00+00', "
                        + (ended ? "timestamptz '2026-10-15 02:00:00+00', 'CLIENT'" : "null, null")
                        + ", :unset, true)")
                .param("id", id)
                .param("client", UUID.randomUUID())
                .param("professional", professional)
                .param("status", status)
                .param("unset", UNSET)
                .update();
    }

    private LocalDate until(UUID id) {
        return jdbc.sql("select follow_up_until from client_link where id = :id")
                .param("id", id)
                .query(LocalDate.class)
                .single();
    }

    /** O comando de preenchimento, tirado do arquivo da migration: do {@code update client_link} até o ponto e vírgula. */
    private String backfill() throws IOException {
        try (InputStream in = getClass().getResourceAsStream(MIGRATION)) {
            assertThat(in).as(MIGRATION).isNotNull();
            String sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            int start = sql.indexOf("update client_link");
            assertThat(start).as("comando de preenchimento").isNotNegative();
            return sql.substring(start, sql.indexOf(';', start));
        }
    }
}

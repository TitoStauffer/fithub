package com.fithub.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Último acesso do cliente (DEV-0297): toda requisição autenticada de uma conta com o papel {@code client} grava o dia,
 * no calendário de São Paulo, no máximo uma vez por dia; o dado entra na exportação e sai na exclusão da conta.
 */
@Import(ClientApiFakes.class)
class ClientLastAccessTest extends ServiceIntegrationTest {

    private static final String MIGRATION = "/db/migration/V26__ultimo_acesso_do_cliente.sql";

    /** O relógio dos testes é fixo em 2026-11-23T12:00:00Z, que em São Paulo ainda é 23/11. */
    private static final LocalDate TODAY = LocalDate.of(2026, 11, 23);

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    TransactionTemplate transaction;

    private String client() throws Exception {
        String account = UUID.randomUUID().toString();
        mvc.perform(put("/clients/me/profile")
                        .header("Authorization", "Bearer conta-" + account)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Ana", "birthDate": "1990-11-24", "gender": "FEMALE", "heightCm": 165,
                                 "goal": "HEALTH"}
                                """))
                .andExpect(status().isCreated());
        return account;
    }

    private void open(String token) throws Exception {
        mvc.perform(get("/clients/me/profile").header("Authorization", "Bearer " + token));
    }

    private LocalDate lastAccess(String client) {
        return jdbc.sql("select last_access_on from client_last_access where client_id = :id")
                .param("id", UUID.fromString(client))
                .query(LocalDate.class)
                .optional()
                .orElse(null);
    }

    /** A versão da linha no Postgres: muda a cada escrita, mesmo que o valor seja o mesmo. */
    private long version(String client) {
        return jdbc.sql("select xmin::text::bigint from client_last_access where client_id = :id")
                .param("id", UUID.fromString(client))
                .query(Long.class)
                .single();
    }

    private void storedAs(String client, LocalDate on) {
        jdbc.sql("update client_last_access set last_access_on = :on where client_id = :id")
                .param("on", on)
                .param("id", UUID.fromString(client))
                .update();
    }

    @Test
    void theRequestThatCreatesTheProfileAlreadyCountsAsAnAccess() throws Exception {
        String client = client();

        assertThat(lastAccess(client)).isEqualTo(TODAY);
    }

    @Test
    void otherRequestsOnTheSameDayDoNotWriteAgain() throws Exception {
        String client = client();
        long version = version(client);

        open("conta-" + client);
        open("conta-" + client);

        assertThat(lastAccess(client)).isEqualTo(TODAY);
        assertThat(version(client)).isEqualTo(version);
    }

    @Test
    void onTheNextDayTheDateMovesForwardAndNeverBack() throws Exception {
        String client = client();
        storedAs(client, TODAY.minusDays(1));

        open("conta-" + client);

        assertThat(lastAccess(client)).isEqualTo(TODAY);

        // Uma data já à frente (outro relógio, por exemplo) não volta.
        storedAs(client, TODAY.plusDays(1));
        open("conta-" + client);
        assertThat(lastAccess(client)).isEqualTo(TODAY.plusDays(1));
    }

    @Test
    void theSameAccountWithoutTheClientRoleRecordsNothing() throws Exception {
        String client = client();
        storedAs(client, TODAY.minusDays(1));

        // Sem papel nenhum: a rota só do cliente responde 403, e o acesso não conta.
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer sempapel-" + client))
                .andExpect(status().isForbidden());
        // Sem autenticação: 401 antes de chegar ao serviço.
        mvc.perform(get("/clients/me/export")).andExpect(status().isUnauthorized());

        assertThat(lastAccess(client)).isEqualTo(TODAY.minusDays(1));
    }

    @Test
    void aClientWithoutProfileIsNotRecorded() throws Exception {
        String client = UUID.randomUUID().toString();

        mvc.perform(get("/clients/me/profile").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isNotFound());

        assertThat(lastAccess(client)).isNull();
    }

    @Test
    void theExportCarriesTheLastAccess() throws Exception {
        String client = client();
        storedAs(client, LocalDate.of(2026, 11, 20));

        // A própria exportação é um acesso, gravado depois da resposta: ela mostra o que havia antes.
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastAccessOn").value("2026-11-20"));
        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lastAccessOn").value(TODAY.toString()));
    }

    @Test
    void theExportOmitsTheLastAccessWhenThereIsNone() throws Exception {
        String client = client();
        jdbc.sql("delete from client_last_access where client_id = :id")
                .param("id", UUID.fromString(client))
                .update();
        // Sem perfil, a requisição da exportação também não grava (a linha não volta por ela).
        jdbc.sql("delete from client_profile where account_id = :id")
                .param("id", client)
                .update();

        mvc.perform(get("/clients/me/export").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").value(Matchers.not(Matchers.hasKey("lastAccessOn"))));
    }

    @Test
    void deletingTheAccountErasesTheLastAccessAndTheDeletionRequestDoesNotRecreateIt() throws Exception {
        String client = client();
        assertThat(lastAccess(client)).isEqualTo(TODAY);

        mvc.perform(delete("/clients/me").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        assertThat(lastAccess(client)).isNull();

        // O token ainda vale por alguns minutos: sem perfil, a requisição seguinte não recria o dado.
        open("conta-" + client);
        assertThat(lastAccess(client)).isNull();
    }

    /** As constraints da V26, por escrita direta. */
    @Test
    void theDatabaseRejectsALastAccessOutsideTheRules() {
        UUID client = UUID.randomUUID();
        assertThatThrownBy(() -> insert(client, null)).isInstanceOf(DataIntegrityViolationException.class);
        insert(client, TODAY);
        assertThatThrownBy(() -> insert(client, TODAY.minusDays(1)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    private void insert(UUID client, LocalDate on) {
        jdbc.sql("insert into client_last_access (client_id, last_access_on) values (:id, :on)")
                .param("id", client)
                .param("on", on, java.sql.Types.DATE)
                .update();
    }

    /**
     * O preenchimento da V26: quem já tem perfil começa com a data da migration; um perfil já registrado fica como está,
     * e um id fora do formato UUID não derruba a migration. O SQL é o próprio comando da migration, numa transação
     * desfeita no fim.
     */
    @Test
    void theMigrationStartsExistingClientsOnTheMigrationDate() throws Exception {
        String backfill = backfill();
        String recorded = client();
        storedAs(recorded, LocalDate.of(2026, 1, 1));
        UUID existing = UUID.randomUUID();

        List<LocalDate> dates = transaction.execute(status -> {
            profile(existing.toString());
            profile("conta-de-teste-fora-do-formato");
            jdbc.sql(backfill).update();
            LocalDate today = jdbc.sql("select (now() at time zone 'America/Sao_Paulo')::date")
                    .query(LocalDate.class)
                    .single();
            List<LocalDate> result = List.of(today, lastAccess(existing.toString()), lastAccess(recorded));
            status.setRollbackOnly();
            return result;
        });

        assertThat(dates.get(1)).isEqualTo(dates.get(0));
        assertThat(dates.get(2)).isEqualTo(LocalDate.of(2026, 1, 1));
    }

    private void profile(String account) {
        jdbc.sql("""
                        insert into client_profile (account_id, name, birth_date, gender, height_cm, goal, created_at,
                            updated_at)
                        values (:account, 'Ana', date '1990-11-24', 'FEMALE', 165, 'HEALTH', now(), now())
                        """).param("account", account).update();
    }

    private String backfill() throws IOException {
        try (InputStream in = getClass().getResourceAsStream(MIGRATION)) {
            assertThat(in).as(MIGRATION).isNotNull();
            String sql = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            int start = sql.indexOf("insert into client_last_access");
            assertThat(start).as("comando de preenchimento").isNotNegative();
            return sql.substring(start, sql.indexOf(';', start));
        }
    }
}

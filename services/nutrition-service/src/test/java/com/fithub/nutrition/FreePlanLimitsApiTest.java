package com.fithub.nutrition;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.testing.service.ServiceIntegrationTest;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * O limite do plano grátis na evolução da dieta (DEV-0292, PRD 9.2): no grátis, o período começa no máximo 90 dias
 * antes de hoje, contando hoje (o limite fica a 89 dias); no Plus, pelo direito do client-service, todo o período.
 */
class FreePlanLimitsApiTest extends ServiceIntegrationTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("America/Sao_Paulo"));

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MockMvc mvc;

    @TestConfiguration
    static class Tokens {

        /** {@code conta-<sub>}: cliente. */
        @Bean
        JwtDecoder jwtDecoder() {
            return token -> {
                if (!token.startsWith("conta-")) {
                    throw new BadJwtException("token inválido");
                }
                return Jwt.withTokenValue(token)
                        .header("alg", "none")
                        .subject(token.substring("conta-".length()))
                        .claim("realm_access", Map.of("roles", List.of("client")))
                        .issuedAt(Instant.now())
                        .expiresAt(Instant.now().plusSeconds(300))
                        .build();
            };
        }
    }

    private ResultActions progress(UUID client, String query) throws Exception {
        return mvc.perform(get("/me/progress/nutrition" + query).header("Authorization", "Bearer conta-" + client));
    }

    /** O direito como o consumidor do {@code DireitoDoClienteAlterado} o grava. */
    private void entitlement(UUID client, LocalDate linkedUntil) {
        jdbc.sql("""
                        insert into client_entitlement (client_id, linked_until, occurred_at)
                        values (:client, :until, :at)
                        """)
                .param("client", client)
                .param("until", Date.valueOf(linkedUntil))
                .param("at", Timestamp.from(Instant.now()))
                .update();
    }

    @Test
    void theFreeProgressStartsAtMostNinetyDaysAgoCountingToday() throws Exception {
        UUID client = UUID.randomUUID();

        progress(client, "?from=" + TODAY.minusDays(89))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value(TODAY.minusDays(89).toString()));
        progress(client, "").andExpect(status().isOk());
        progress(client, "?from=" + TODAY.minusDays(90))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.title").value("Limite do plano grátis"))
                .andExpect(jsonPath("$.reason").value("FREE_PLAN_LIMIT"));
        // Só com o fim, o início padrão (4 semanas antes dele) também passa pelo limite.
        progress(client, "?to=" + TODAY.minusDays(63)).andExpect(status().isForbidden());
    }

    @Test
    void aClientWithAnActiveFollowUpIsPlusAndSeesTheWholePeriod() throws Exception {
        UUID client = UUID.randomUUID();
        entitlement(client, TODAY.plusDays(30));

        progress(client, "?from=" + TODAY.minusDays(120))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.from").value(TODAY.minusDays(120).toString()));
    }

    @Test
    void anEndedFollowUpIsBackToTheFreeLimit() throws Exception {
        UUID client = UUID.randomUUID();
        entitlement(client, TODAY.minusDays(1));

        progress(client, "?from=" + TODAY.minusDays(120)).andExpect(status().isForbidden());
    }
}

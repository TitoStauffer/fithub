package com.fithub.client;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fithub.client.application.RecordProfessional;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.json.JsonMapper;

/**
 * Deixa o cliente no Plus pelo vínculo com uma nutricionista nova (DEV-0233). É nutricionista para os testes ainda
 * poderem vincular um personal sem cair na troca de profissional. No grátis, a avaliação online só registra o
 * peso e não entram fotos novas (DEV-0235); os testes que exercitam medidas e fotos partem daqui.
 */
final class PlusClients {

    private PlusClients() {}

    /** Vincula o cliente a uma nutricionista nova pelo código pessoal; devolve o id do vínculo. */
    static String link(MockMvc mvc, JdbcClient jdbc, JsonMapper json, RecordProfessional professionals, String client)
            throws Exception {
        UUID nutritionist = UUID.randomUUID();
        professionals.registered(
                nutritionist, ProfessionalType.NUTRITIONIST, "Nina", Instant.parse("2026-11-20T10:00:00Z"));
        String code = jdbc.sql("select invite_code from professional where id = :id")
                .param("id", nutritionist)
                .query(String.class)
                .single();
        return json.readTree(mvc.perform(post("/links")
                                .header("Authorization", "Bearer conta-" + client)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(("{\"code\": \"%s\", " + AcceptBodies.CONSENT + "}").formatted(code)))
                        .andExpect(status().isCreated())
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("id")
                .asString();
    }

    /**
     * O cliente encerra o vínculo e volta ao grátis: o encerramento é levado para antes dos 30 dias de Plus depois do
     * fim do vínculo (DEV-0236), que senão ainda valeriam.
     */
    static void end(MockMvc mvc, JdbcClient jdbc, String client, String linkId) throws Exception {
        mvc.perform(post("/links/" + linkId + "/end").header("Authorization", "Bearer conta-" + client))
                .andExpect(status().is2xxSuccessful());
        jdbc.sql("update client_link set ended_at = ended_at - interval '31 days' where id = :id")
                .param("id", UUID.fromString(linkId))
                .update();
    }
}

package com.fithub.client.interfaces.rest;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * O 409 do aceite, só para o contrato OpenAPI: o Problem Details com o nome do profissional atual quando o cliente já
 * tem outro do mesmo tipo e não confirmou a troca (DEV-0227).
 */
@Schema(name = "CurrentLinkProblem", description = "Erro do aceite no formato Problem Details (RFC 9457).")
record CurrentLinkProblem(
        @Schema(description = "URI do tipo do erro.", example = "about:blank")
        String type,

        String title,
        int status,

        @Schema(description = "Mensagem para a pessoa, em português.")
        String detail,

        @Schema(nullable = true) String instance,

        @Schema(
                nullable = true,
                description = "Nome do profissional atual do mesmo tipo; presente só quando a troca pode ser"
                        + " confirmada com replaceCurrent.")
        String currentProfessionalName,

        @Schema(
                nullable = true,
                description = "Código estável do bloqueio de regra de negócio (403, 409 de regra e o 410 do"
                        + " convite), em inglês (DEV-0341). Decida por ele, não pelo title. Código novo pode"
                        + " surgir: trate valor desconhecido como ausente.")
        ProblemReason reason) {}

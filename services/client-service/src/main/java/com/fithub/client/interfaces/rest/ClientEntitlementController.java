package com.fithub.client.interfaces.rest;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fithub.client.application.ClientEntitlements;
import com.fithub.client.domain.link.ClientEntitlement;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** O direito da conta autenticada (DEV-0233): grátis ou Plus, e por quê, para o app explicar os limites (DEV-0237). */
@RestController
@Tag(name = "Direito do cliente", description = "Plano grátis ou Plus do cliente")
class ClientEntitlementController {

    private final ClientEntitlements entitlements;

    ClientEntitlementController(ClientEntitlements entitlements) {
        this.entitlements = entitlements;
    }

    @Schema(name = "ClientEntitlement")
    record EntitlementResponse(
            @Schema(description = "FREE (grátis) ou PLUS, agora.")
            ClientEntitlement.Plan plan,

            @Schema(
                    description = "Por que é Plus: LINKED (vínculo ativo, pago pelo profissional), AFTER_LINK (os 30"
                            + " dias de Plus depois do fim do vínculo, DEV-0236), PAID (o Plus assinado pelo cliente,"
                            + " DEV-0305) ou COURTESY (o Plus de cortesia do FitHub, DEV-0333); fora do vínculo, vale o"
                            + " que termina mais tarde; ausente no grátis.")
            @JsonInclude(JsonInclude.Include.NON_NULL)
            ClientEntitlement.Reason reason,

            @Schema(
                    description = "Último dia de acompanhamento entre os vínculos ativos; nulo sem vínculo ativo.",
                    nullable = true)
            LocalDate linkedUntil,

            @Schema(
                    description = "Até quando vale o Plus fora do vínculo, em UTC: o fim mais tardio entre os 30"
                            + " dias depois do fim do vínculo, o Plus pago e o de cortesia; ausente sem nenhum deles.")
            @JsonInclude(JsonInclude.Include.NON_NULL)
            Instant plusUntil) {}

    @GetMapping(path = "/clients/me/entitlement", produces = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            operationId = "getMyEntitlement",
            summary = "Plano do cliente da conta autenticada: grátis ou Plus",
            responses = {
                @ApiResponse(responseCode = "200", description = "O plano de hoje e o motivo."),
                @ApiResponse(
                        responseCode = "401",
                        description = "Sem token válido.",
                        content =
                                @Content(
                                        mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                                        schema = @Schema(implementation = ApiProblem.class)))
            })
    EntitlementResponse mine(@AuthenticationPrincipal Jwt jwt) {
        ClientEntitlements.View view = entitlements.of(jwt.getSubject());
        return new EntitlementResponse(
                view.plan(),
                view.reason().orElse(null),
                view.entitlement().linkedUntil(),
                view.entitlement().plusUntil());
    }
}

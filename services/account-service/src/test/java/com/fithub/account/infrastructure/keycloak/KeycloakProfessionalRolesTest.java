package com.fithub.account.infrastructure.keycloak;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withNoContent;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fithub.account.domain.login.LoginAccess;
import com.fithub.account.domain.professional.Professional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** O que o account-service pede à API de administração do Keycloak (DEV-0029, ADR-008; bloqueio na DEV-0334). */
class KeycloakProfessionalRolesTest {

    private static final String BASE = "http://keycloak.test";
    private static final String USER = "0fc78876-f97e-4479-bea9-3759453619c1";
    private static final KeycloakProfessionalRoles.Settings SETTINGS =
            new KeycloakProfessionalRoles.Settings(BASE, "fithub", "fithub-account-service", "segredo-de-teste");

    private MockRestServiceServer keycloak;
    private KeycloakProfessionalRoles roles;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder().baseUrl(BASE);
        keycloak = MockRestServiceServer.bindTo(builder).build();
        roles = new KeycloakProfessionalRoles(builder.build(), SETTINGS);
    }

    private void expectToken() {
        keycloak.expect(requestTo(BASE + "/realms/fithub/protocol/openid-connect/token"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content()
                        .formDataContains(java.util.Map.of(
                                "grant_type", "client_credentials",
                                "client_id", "fithub-account-service",
                                "client_secret", "segredo-de-teste")))
                .andRespond(
                        withSuccess("{\"access_token\": \"token-da-service-account\"}", MediaType.APPLICATION_JSON));
    }

    private void expectRole(String role, String body) {
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/roles/" + role))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("Authorization", "Bearer token-da-service-account"))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));
    }

    @Test
    void aPersonalGetsOnlyThePersonalRole() {
        expectToken();
        expectRole("personal", "{\"id\": \"id-personal\", \"name\": \"personal\"}");
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER + "/role-mappings/realm"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer token-da-service-account"))
                .andExpect(content().json("[{\"id\": \"id-personal\", \"name\": \"personal\"}]", true))
                .andRespond(withNoContent());

        roles.assign(USER, Professional.Type.PERSONAL);

        keycloak.verify();
    }

    @Test
    void aNutritionistGetsOnlyTheNutritionistRole() {
        expectToken();
        expectRole("nutritionist", "{\"id\": \"id-nutri\", \"name\": \"nutritionist\"}");
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER + "/role-mappings/realm"))
                .andExpect(content().json("[{\"id\": \"id-nutri\", \"name\": \"nutritionist\"}]", true))
                .andRespond(withNoContent());

        roles.assign(USER, Professional.Type.NUTRITIONIST);

        keycloak.verify();
    }

    @Test
    void aRoleReturnedWithAnotherNameIsNotAssigned() {
        expectToken();
        // Resposta adulterada ou configuração errada: o Keycloak devolve o admin no lugar do personal.
        expectRole("personal", "{\"id\": \"id-admin\", \"name\": \"admin\"}");

        assertThatThrownBy(() -> roles.assign(USER, Professional.Type.PERSONAL))
                .isInstanceOf(IllegalStateException.class);
        keycloak.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {"../roles/admin", "abc", "0fc78876-f97e-4479-bea9-3759453619c1/role-mappings", ""})
    void anAccountThatIsNotAUuidNeverReachesKeycloak(String accountId) {
        assertThatThrownBy(() -> roles.assign(accountId, Professional.Type.PERSONAL))
                .isInstanceOf(IllegalArgumentException.class);
        keycloak.verify();
    }

    @Test
    void aRejectedTokenFailsWithoutAssigning() {
        keycloak.expect(requestTo(BASE + "/realms/fithub/protocol/openid-connect/token"))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThatThrownBy(() -> roles.assign(USER, Professional.Type.PERSONAL))
                .isInstanceOf(RestClientException.class);
        keycloak.verify();
    }

    @Test
    void aKeycloakErrorOnAssignmentBecomesAnException() {
        expectToken();
        expectRole("personal", "{\"id\": \"id-personal\", \"name\": \"personal\"}");
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER + "/role-mappings/realm"))
                .andRespond(withServerError());

        assertThatThrownBy(() -> roles.assign(USER, Professional.Type.PERSONAL))
                .isInstanceOf(RestClientException.class);
        keycloak.verify();
    }

    @Test
    void deleteRemovesTheAccountUserFromTheRealm() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.DELETE))
                .andExpect(header("Authorization", "Bearer token-da-service-account"))
                .andRespond(withNoContent());

        roles.delete(java.util.UUID.fromString(USER));

        keycloak.verify();
    }

    @Test
    void aUserThatNoLongerExistsCountsAsDeleted() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.DELETE))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        roles.delete(java.util.UUID.fromString(USER));

        keycloak.verify();
    }

    @Test
    void aKeycloakFailureOnDeletionBubblesUpSoTheConsumerRetries() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.DELETE))
                .andRespond(withServerError());

        assertThatThrownBy(() -> roles.delete(java.util.UUID.fromString(USER))).isInstanceOf(RestClientException.class);
        keycloak.verify();
    }

    private void expectEnabled(boolean enabled) {
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.PUT))
                .andExpect(header("Authorization", "Bearer token-da-service-account"))
                .andExpect(content().json("{\"enabled\": " + enabled + "}", true))
                .andRespond(withNoContent());
    }

    @Test
    void disableTurnsTheLoginOffAndEndsEverySession() {
        expectToken();
        expectEnabled(false);
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER + "/logout"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("Authorization", "Bearer token-da-service-account"))
                .andRespond(withNoContent());

        roles.disable(java.util.UUID.fromString(USER));

        keycloak.verify();
    }

    @ParameterizedTest
    @ValueSource(ints = {403, 404})
    void anAccountOutOfReachOrWithoutLoginIsRefused(int status) {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withStatus(HttpStatus.valueOf(status)));

        assertThatThrownBy(() -> roles.disable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.RefusedException.class);
        keycloak.verify();
    }

    @Test
    void aKeycloakErrorWhileEndingTheSessionsIsUnavailable() {
        expectToken();
        expectEnabled(false);
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER + "/logout"))
                .andRespond(withServerError());

        assertThatThrownBy(() -> roles.disable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.UnavailableException.class);
        keycloak.verify();
    }

    @Test
    void enableTurnsTheLoginBackOn() {
        expectToken();
        expectEnabled(true);

        roles.enable(java.util.UUID.fromString(USER));

        keycloak.verify();
    }

    @Test
    void enablingALoginThatNoLongerExistsIsDone() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withStatus(HttpStatus.NOT_FOUND));

        roles.enable(java.util.UUID.fromString(USER));

        keycloak.verify();
    }

    @Test
    void anAccountOutOfReachRefusesTheEnableForGood() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withStatus(HttpStatus.FORBIDDEN));

        assertThatThrownBy(() -> roles.enable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.RefusedException.class);
        keycloak.verify();
    }

    // Sem o token, o Keycloak não confirmou nada: é passageiro, como um erro de rede, no bloqueio e no desbloqueio.
    @Test
    void aTokenlessAnswerIsUnavailableOnDisableAndEnable() {
        for (int round = 0; round < 2; round++) {
            keycloak.expect(requestTo(BASE + "/realms/fithub/protocol/openid-connect/token"))
                    .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));
        }

        assertThatThrownBy(() -> roles.disable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.UnavailableException.class);
        assertThatThrownBy(() -> roles.enable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.UnavailableException.class);
        keycloak.verify();
    }

    @Test
    void aKeycloakErrorOnEnableIsUnavailable() {
        expectToken();
        keycloak.expect(requestTo(BASE + "/admin/realms/fithub/users/" + USER))
                .andExpect(method(HttpMethod.PUT))
                .andRespond(withServerError());

        assertThatThrownBy(() -> roles.enable(java.util.UUID.fromString(USER)))
                .isInstanceOf(LoginAccess.UnavailableException.class);
        keycloak.verify();
    }
}

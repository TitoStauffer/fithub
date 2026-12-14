package com.fithub.client.interfaces.rest;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.fithub.client.application.RecordClientAccess;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

/**
 * Quem conta como acesso (DEV-0297, DEV-0329), sem banco: a conta autenticada com o papel de cliente conta como cliente,
 * a com o papel de profissional, como profissional, e a falha não sobe.
 */
class ClientAccessInterceptorTest {

    private final RecordClientAccess recordClientAccess = mock(RecordClientAccess.class);
    private final ClientAccessInterceptor interceptor = new ClientAccessInterceptor(recordClientAccess);
    private final String account = UUID.randomUUID().toString();

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    private void authenticatedAs(String... roles) {
        Jwt jwt = Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject(account)
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(60))
                .build();
        List<SimpleGrantedAuthority> authorities =
                List.of(roles).stream().map(SimpleGrantedAuthority::new).toList();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt, authorities));
    }

    private void complete() {
        interceptor.afterCompletion(new MockHttpServletRequest(), new MockHttpServletResponse(), new Object(), null);
    }

    @Test
    void anAuthenticatedClientIsRecorded() {
        authenticatedAs("ROLE_PERSONAL", "ROLE_CLIENT");

        complete();

        verify(recordClientAccess).accessed(account);
    }

    @Test
    void anAccountWithoutTheClientRoleIsNotRecorded() {
        authenticatedAs("ROLE_PERSONAL");

        complete();

        verify(recordClientAccess, never()).accessed(any());
    }

    @Test
    void anUnauthenticatedRequestIsNotRecorded() {
        complete();
        SecurityContextHolder.getContext()
                .setAuthentication(new AnonymousAuthenticationToken(
                        "chave", "anonimo", AuthorityUtils.createAuthorityList("ROLE_CLIENT")));
        complete();

        verify(recordClientAccess, never()).accessed(any());
    }

    @Test
    void anAuthenticatedProfessionalIsRecordedAsProfessional() {
        authenticatedAs("ROLE_CLIENT", "ROLE_PERSONAL");
        complete();
        SecurityContextHolder.getContext().setAuthentication(null);
        authenticatedAs("ROLE_NUTRITIONIST");
        complete();

        verify(recordClientAccess, times(2)).professionalAccessed(account);
        verify(recordClientAccess, times(1)).accessed(account);
    }

    @Test
    void anAccountWithoutAProfessionalRoleIsNotRecordedAsProfessional() {
        authenticatedAs("ROLE_CLIENT", "ROLE_ADMIN");

        complete();

        verify(recordClientAccess).accessed(account);
        verify(recordClientAccess, never()).professionalAccessed(any());
    }

    @Test
    void aFailureToRecordTheClientStillRecordsTheProfessionalAndNeverReachesTheResponse() {
        authenticatedAs("ROLE_CLIENT", "ROLE_PERSONAL");
        doThrow(new DataAccessResourceFailureException("banco fora"))
                .when(recordClientAccess)
                .accessed(account);
        doThrow(new DataAccessResourceFailureException("banco fora"))
                .when(recordClientAccess)
                .professionalAccessed(account);

        assertThatCode(this::complete).doesNotThrowAnyException();
        verify(recordClientAccess).professionalAccessed(account);
    }

    @Test
    void aFailureToRecordDoesNotReachTheResponse() {
        authenticatedAs("ROLE_CLIENT");
        doThrow(new DataAccessResourceFailureException("banco fora"))
                .when(recordClientAccess)
                .accessed(account);

        assertThatCode(this::complete).doesNotThrowAnyException();
    }
}

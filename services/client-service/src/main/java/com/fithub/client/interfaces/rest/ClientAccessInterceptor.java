package com.fithub.client.interfaces.rest;

import com.fithub.client.application.RecordClientAccess;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Toda requisição autenticada de uma conta com o papel {@code client} conta como acesso (DEV-0297): o app e a web chamam
 * este serviço ao abrir. Grava depois da requisição, para o perfil criado nela já contar; a falha só vai para o log e
 * nunca muda a resposta.
 */
@Configuration(proxyBeanMethods = false)
class ClientAccessInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private static final Logger LOG = LoggerFactory.getLogger(ClientAccessInterceptor.class);
    private static final String CLIENT_ROLE = "ROLE_CLIENT";

    private final RecordClientAccess recordClientAccess;

    ClientAccessInterceptor(RecordClientAccess recordClientAccess) {
        this.recordClientAccess = recordClientAccess;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    @Override
    public void afterCompletion(
            HttpServletRequest request, HttpServletResponse response, Object handler, Exception exception) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (!(authentication instanceof JwtAuthenticationToken token)
                || token.getAuthorities().stream().noneMatch(role -> CLIENT_ROLE.equals(role.getAuthority()))) {
            return;
        }
        try {
            recordClientAccess.accessed(token.getToken().getSubject());
        } catch (RuntimeException failure) {
            LOG.warn("Falha ao registrar o último acesso do cliente", failure);
        }
    }
}

package com.fithub.account.infrastructure.keycloak;

import com.fithub.account.application.ManageAccountBlock;
import com.fithub.account.application.RegisterProfessional;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Tenta de novo, de tempos em tempos, o que ficou pendente porque o Keycloak não respondeu: a atribuição dos papéis do
 * cadastro (DEV-0029) e a reativação do login da conta desbloqueada pelo admin (DEV-0334). Desligável por
 * {@code fithub.professional.role-retry.enabled}.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "fithub.professional.role-retry.enabled", matchIfMissing = true)
class PendingRoleRetry {

    private static final int BATCH = 50;

    private final RegisterProfessional registerProfessional;
    private final ManageAccountBlock manageAccountBlock;

    PendingRoleRetry(RegisterProfessional registerProfessional, ManageAccountBlock manageAccountBlock) {
        this.registerProfessional = registerProfessional;
        this.manageAccountBlock = manageAccountBlock;
    }

    @Scheduled(
            initialDelayString = "${fithub.professional.role-retry.interval:30s}",
            fixedDelayString = "${fithub.professional.role-retry.interval:30s}")
    void retry() {
        registerProfessional.assignPendingRoles(BATCH);
        manageAccountBlock.applyPending(BATCH);
    }
}

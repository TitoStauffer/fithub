package com.fithub.training.application;

import com.fithub.training.domain.access.ClientDirectory;
import com.fithub.training.domain.access.ClientEntitlement;
import com.fithub.training.domain.access.ClientEntitlementProjection;
import com.fithub.training.domain.access.LinkProjection;
import com.fithub.training.domain.account.ClientErasure;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Mantém as projeções a partir dos eventos do client-service (DEV-0039). A cópia dos dados básicos do cliente só existe
 * enquanto ele tem vínculo ativo neste serviço (DEV-0153, minimização): o client-service republica o
 * {@code ClienteAtualizado} logo depois do {@code VinculoAtivado}, e a cópia sai quando o último vínculo termina.
 *
 * <p>Premissa: um consumidor por fila (o padrão do listener) e uma instância do serviço. A conferência do vínculo e a
 * gravação são passos separados; com consumidores concorrentes na mesma fila, um {@code ClienteAtualizado} e um
 * {@code VinculoEncerrado} simultâneos poderiam deixar uma cópia órfã (Code Review do PR #345).
 */
@Service
public class ProjectClientEvents {

    /** Tipo de vínculo que este serviço projeta (BR-03): o training libera o acesso só ao personal. */
    public static final String LINK_TYPE = "personal_trainer";

    private final LinkProjection links;
    private final ClientDirectory clients;
    private final ClientErasure erasure;
    private final ClientEntitlementProjection entitlements;

    public ProjectClientEvents(
            LinkProjection links,
            ClientDirectory clients,
            ClientErasure erasure,
            ClientEntitlementProjection entitlements) {
        this.links = links;
        this.clients = clients;
        this.erasure = erasure;
        this.entitlements = entitlements;
    }

    /**
     * {@code DireitoDoClienteAlterado} (DEV-0234): o plano do cliente, para os limites do grátis. O direito de quem
     * excluiu a conta sai junto com o encerramento dos vínculos, no mesmo instante da exclusão, e é descartado como eles.
     */
    public void entitlementChanged(UUID clientId, ClientEntitlement entitlement, Instant occurredAt) {
        if (erasure.deletedAtOrAfter(clientId, occurredAt)) {
            return;
        }
        entitlements.update(clientId, entitlement, occurredAt);
    }

    public void linkActivated(
            UUID linkId,
            UUID clientId,
            UUID professionalId,
            String type,
            Instant occurredAt,
            LocalDate followUpUntil,
            boolean sharesTrainingHistory) {
        // Evento anterior à exclusão da conta, que chegou atrasado (reprocessado da .dlq, por exemplo): não volta a
        // gravar
        // o id nem o nome do cliente (DEV-0165, ADR-012). O consumo marca o evento como processado do mesmo jeito. O
        // encerramento dos vínculos sai na mesma transação da exclusão, com o mesmo instante, e também é descartado.
        if (erasure.deletedAtOrAfter(clientId, occurredAt)) {
            return;
        }
        if (LINK_TYPE.equals(type)) {
            links.activate(linkId, clientId, professionalId, occurredAt, followUpUntil, sharesTrainingHistory);
        }
    }

    /** {@code VinculoRenovado} (DEV-0240): a data do acompanhamento mudou, e o acesso vale até ela. */
    public void linkRenewed(
            UUID linkId, UUID clientId, UUID professionalId, String type, LocalDate followUpUntil, Instant occurredAt) {
        if (erasure.deletedAtOrAfter(clientId, occurredAt)) {
            return;
        }
        if (LINK_TYPE.equals(type)) {
            links.renew(linkId, clientId, professionalId, followUpUntil, occurredAt);
        }
    }

    public void linkEnded(UUID linkId, UUID clientId, UUID professionalId, String type, Instant occurredAt) {
        if (erasure.deletedAtOrAfter(clientId, occurredAt)) {
            return;
        }
        if (LINK_TYPE.equals(type)) {
            links.end(linkId, clientId, professionalId, occurredAt);
            if (!links.hasAnyActiveLink(clientId)) {
                clients.remove(clientId);
            }
        }
    }

    public void clientUpdated(ClientDirectory.ProjectedClient client) {
        // Sem guarda própria de conta excluída: a cópia só é guardada com vínculo ativo (DEV-0153), e o vínculo de quem
        // excluiu a conta não volta a ser ativado (acima).
        if (links.hasAnyActiveLink(client.clientId())) {
            clients.update(client);
        }
    }
}

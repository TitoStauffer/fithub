package com.fithub.training.application;

import com.fithub.training.domain.access.ClientDirectory;
import com.fithub.training.domain.access.ClientNotFoundException;
import com.fithub.training.domain.access.LinkProjection;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Verificação de acesso por vínculo (DEV-0039, BR-02, BR-05): todo endpoint com {@code clientId} passa por aqui
 * antes de ler ou gravar dado do cliente. Sem vínculo ativo, {@link ClientNotFoundException} (404).
 */
@Service
public class ClientAccess {

    private final LinkProjection links;
    private final ClientDirectory clients;

    public ClientAccess(LinkProjection links, ClientDirectory clients) {
        this.links = links;
        this.clients = clients;
    }

    /** Exige vínculo ativo entre o profissional (o {@code sub} do token, ADR-009) e o cliente. */
    public void requireActiveLink(String professionalAccount, UUID clientId) {
        if (!links.hasActiveLink(accountId(professionalAccount), clientId)) {
            throw new ClientNotFoundException();
        }
    }

    /**
     * Exige vínculo ativo e diz desde quando o personal vê as sessões e os recordes do aluno (DEV-0291): o dia do início
     * do vínculo, quando o cliente escolheu não compartilhar o histórico; vazio quando compartilha.
     */
    public Optional<LocalDate> historyStart(String professionalAccount, UUID clientId) {
        requireActiveLink(professionalAccount, clientId);
        return links.historyStart(accountId(professionalAccount), clientId);
    }

    /** Conta sem {@code sub} em UUID não tem vínculo com ninguém: é tratada como sem acesso, não como erro. */
    private static UUID accountId(String account) {
        if (account == null) {
            throw new ClientNotFoundException();
        }
        try {
            return UUID.fromString(account);
        } catch (IllegalArgumentException notAnId) {
            throw new ClientNotFoundException();
        }
    }

    /** Dados básicos do cliente para o profissional vinculado. */
    public ClientDirectory.ProjectedClient viewClient(String professionalAccount, UUID clientId) {
        requireActiveLink(professionalAccount, clientId);
        // O vínculo pode chegar antes do primeiro ClienteAtualizado: até lá, o cliente ainda não aparece.
        return clients.find(clientId).orElseThrow(ClientNotFoundException::new);
    }
}

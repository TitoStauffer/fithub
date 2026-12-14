package com.fithub.client.domain.link;

import com.fithub.client.domain.invitation.SharedData;
import com.fithub.client.domain.professional.ProfessionalType;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** Vínculos e consentimentos (porta do domínio). */
public interface LinkRepository {

    Optional<Link> findById(UUID id);

    /**
     * Se o profissional tem acesso aos dados do cliente neste dia (BR-02, BR-05): vínculo ativo e dentro da data do
     * acompanhamento. Vínculo vencido responde como sem vínculo (DEV-0224).
     */
    boolean hasActiveLink(UUID professionalId, UUID clientId, LocalDate today);

    /**
     * Vínculo com o nome do profissional, a versão do último termo aceito e se o registro dele foi conferido (DEV-0268),
     * para a lista do cliente.
     */
    record WithProfessional(
            Link link, String professionalName, String consentVersion, boolean professionalRegistrationVerified) {}

    /**
     * Vínculo com o nome do cliente, para a lista do profissional: os ativos e os vencidos que ele ainda pode renovar.
     *
     * @param expired a data do acompanhamento passou, e o profissional está sem acesso até renovar
     */
    record ActiveClient(
            UUID linkId,
            UUID clientId,
            String clientName,
            Instant startedAt,
            LocalDate followUpUntil,
            boolean expired) {}

    /** Vínculos do cliente, ativos e encerrados, do mais novo para o mais antigo. */
    List<WithProfessional> listByClient(UUID clientId);

    /**
     * Vínculo com o nome da outra parte, para o detalhe da conta do admin (DEV-0330).
     *
     * @param otherPartyName o nome do profissional, quando a conta é o cliente, ou o do perfil do cliente, quando a conta
     *     é o profissional; nulo se o cliente não tem mais o perfil
     */
    record WithOtherParty(Link link, String otherPartyName) {}

    /**
     * Todos os vínculos da conta, como cliente e como profissional, ativos, vencidos e encerrados, do mais novo para o
     * mais antigo.
     */
    List<WithOtherParty> listByAccount(UUID accountId);

    /**
     * Vínculos do profissional que não foram encerrados e estão ativos ou ainda podem ser renovados neste dia, do mais
     * novo para o mais antigo.
     */
    List<ActiveClient> listActiveByProfessional(UUID professionalId, LocalDate today);

    /**
     * Grava a data nova do acompanhamento se o vínculo ainda puder ser renovado neste dia, numa instrução só. Devolve
     * {@code false} se ele foi encerrado ou passou do prazo enquanto o pedido chegava.
     */
    boolean renew(Link renewed, LocalDate today);

    /**
     * Grava o encerramento se o vínculo ainda estiver ativo, numa instrução só. Devolve {@code false} se outro
     * pedido já o encerrou (vale o primeiro).
     */
    boolean end(Link ended);

    /**
     * Vínculos ativos que o sistema encerra neste dia (DEV-0241): vencidos há mais de {@link FollowUp#GRACE_DAYS} dias,
     * os mais antigos primeiro, no máximo {@code limit}.
     */
    List<Link> findEndingAutomatically(LocalDate today, int limit);

    /**
     * Grava o encerramento pelo sistema se o vínculo ainda estiver ativo e vencido além do prazo, numa instrução só.
     * Devolve {@code false} se ele foi encerrado ou renovado enquanto a rotina rodava.
     */
    boolean endAutomatically(Link ended, LocalDate today);

    /** Vínculo ativo do cliente com profissionais deste tipo, se houver. */
    Optional<Link> findActive(UUID clientId, ProfessionalType type);

    /**
     * O direito do cliente pelos vínculos dele no dia {@code today} (DEV-0233): se há vínculo ativo dentro do
     * acompanhamento e o último dia de acompanhamento entre os ativos.
     */
    ClientEntitlement entitlementOf(UUID clientId, LocalDate today);

    /**
     * Trava o direito do cliente até o fim da transação (Code Review do PR #490): duas mudanças de vínculo do mesmo
     * cliente leem o direito uma depois da outra, e a segunda vê a primeira já gravada.
     */
    void lockEntitlement(UUID clientId);

    /** Os clientes que já tiveram algum vínculo, para republicar o direito deles (DEV-0233). */
    List<UUID> clientsWithLinks();

    /**
     * Registra que o direito de todos foi publicado na versão {@code version}. Verdadeiro só para quem subiu a versão:
     * com duas instâncias subindo juntas, uma só republica.
     */
    boolean claimEntitlementPublication(int version, Instant now);

    /**
     * Grava o vínculo e o consentimento (data, escopo e versão do termo, NFR-01). Chamado dentro da transação do
     * aceite. Lança {@link ActiveLinkConflict} se o banco recusar um segundo vínculo ativo do mesmo tipo (aceites
     * simultâneos).
     */
    void saveWithConsent(Link link, Set<SharedData> scope, String termsVersion, Instant grantedAt);

    /**
     * Grava um novo aceite do termo num vínculo que já existe (DEV-0160); o anterior continua no histórico. Um aceite por
     * vínculo e versão: dois pedidos simultâneos gravam um só.
     */
    void addConsent(Link link, Set<SharedData> scope, String termsVersion, Instant grantedAt);

    /** O banco recusou o vínculo: já existe um ativo do mesmo tipo para o cliente (BR-07). */
    final class ActiveLinkConflict extends RuntimeException {

        public ActiveLinkConflict(Throwable cause) {
            super("Vínculo ativo do mesmo tipo já existe.", cause);
        }
    }
}

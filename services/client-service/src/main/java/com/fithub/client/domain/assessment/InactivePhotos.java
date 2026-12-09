package com.fithub.client.domain.assessment;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Fotos de evolução de quem está no plano grátis e não entra no app (DEV-0298, ADR-012 item 7): o aviso por e-mail de
 * cada período de inatividade e a exclusão das fotos depois dele. O período é o dia do último acesso; entrar no app muda
 * o período, e o aviso antigo deixa de valer. As listas só trazem quem tem foto de evolução ou, pela projeção do
 * nutrition, foto do prato (DEV-0310).
 */
public interface InactivePhotos {

    /** Um aviso a enviar: o cliente, o período, o e-mail guardado e o nome do perfil (nulo sem perfil). */
    record NoticeDue(UUID clientId, LocalDate lastAccessOn, String email, String clientName) {}

    /** Um cliente cujas fotos podem sair: o aviso do período dele foi enviado e o dia informado chegou. */
    record ErasureDue(UUID clientId, LocalDate lastAccessOn) {}

    /** Um aviso registrado, para a exportação dos dados. */
    record Notice(LocalDate lastAccessOn, LocalDate eraseOn, Instant sentAt) {}

    /**
     * Os avisos devidos, em ordem de cliente depois de {@code after}: o último acesso foi até {@code lastAccessUpTo}, o
     * cliente tem foto de evolução ou do prato e e-mail guardado, e o aviso do período nunca foi reservado ou foi reservado até
     * {@code retryBefore} sem envio confirmado. O plano não entra aqui: quem chama confere.
     */
    List<NoticeDue> noticesDue(LocalDate lastAccessUpTo, Instant retryBefore, UUID after, int limit);

    /**
     * Reserva o aviso do período, ou de novo o que ficou sem envio confirmado até {@code retryBefore}, com o dia da
     * exclusão que o e-mail vai informar; falso se outra rodada (ou outra instância) já o reservou.
     */
    boolean claimNotice(UUID clientId, LocalDate lastAccessOn, LocalDate eraseOn, Instant at, Instant retryBefore);

    /** Confirma o envio do aviso: só depois disso as fotos podem sair. */
    void noticeSent(UUID clientId, LocalDate lastAccessOn, Instant at);

    /**
     * Os clientes cujas fotos podem sair hoje, em ordem de cliente depois de {@code after}: o aviso do período atual foi
     * enviado, o dia da exclusão chegou e ainda há foto de evolução ou do prato.
     */
    List<ErasureDue> erasuresDue(LocalDate today, UUID after, int limit);

    /**
     * Trava o último acesso do cliente até o fim da transação e devolve o atual: um acesso que chega depois espera, e um
     * que chegou antes aparece aqui.
     */
    Optional<LocalDate> lockLastAccess(UUID clientId);

    /**
     * Apaga os registros das fotos de evolução do cliente e marca as avaliações que as tinham; devolve as chaves dos
     * objetos, para apagar do bucket depois do commit. Avaliações e medidas continuam.
     */
    List<String> erasePhotos(UUID clientId, Instant at);

    /**
     * Grava o estado das fotos do prato do cliente que o nutrition publicou (DEV-0310): o evento mais novo por
     * {@code occurredAt} vence, e o de mesmo instante que chega depois também.
     */
    void recordMealPhotos(UUID clientId, boolean hasPhotos, Instant occurredAt);

    /** Se o cliente tem foto do prato, pela projeção; vazio se o nutrition nunca publicou o estado dele. */
    Optional<Boolean> mealPhotosOf(UUID clientId);

    /** Os avisos do cliente, do mais antigo ao mais novo. */
    List<Notice> noticesOf(UUID clientId);
}

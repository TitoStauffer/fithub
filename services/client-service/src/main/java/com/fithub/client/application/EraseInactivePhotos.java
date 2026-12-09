package com.fithub.client.application;

import com.fithub.client.domain.assessment.InactivePhotos;
import com.fithub.client.domain.assessment.InactivePhotosEvents;
import com.fithub.client.domain.assessment.InactivePhotosMailer;
import com.fithub.client.domain.assessment.PhotoStorage;
import com.fithub.client.domain.link.ClientEntitlement;
import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.LinkRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Fotos de evolução de quem está no plano grátis e não entra no app (DEV-0298, ADR-012 item 7). Aos {@value
 * #NOTICE_AFTER_MONTHS} meses sem entrar, o cliente recebe o aviso por e-mail com o dia da exclusão; as fotos saem nesse
 * dia, que é o dos {@value #ERASE_AFTER_MONTHS} meses ou, se o aviso atrasou, {@value #MIN_NOTICE_DAYS} dias depois
 * dele. Sem aviso enviado, nada sai: o cliente sem e-mail guardado e o envio que falha seguram a exclusão.
 *
 * <p>Entrar no app, ganhar o Plus (pago, vínculo ou os 30 dias depois dele) ou aceitar um vínculo cancela sem passo
 * extra: o último acesso e o plano são relidos ao avisar e, sob a trava do direito e do último acesso, ao apagar. Saem
 * só os registros das fotos e os objetos no bucket; avaliações e medidas continuam, marcadas para o aviso no lugar das
 * fotos. A exclusão grava o evento que leva o nutrition a apagar as fotos do prato (DEV-0299).
 */
@Service
public class EraseInactivePhotos {

    private static final Logger log = LoggerFactory.getLogger(EraseInactivePhotos.class);

    /** Meses sem entrar até o aviso. */
    public static final int NOTICE_AFTER_MONTHS = 5;

    /** Meses sem entrar até a exclusão. */
    public static final int ERASE_AFTER_MONTHS = 6;

    /** Prazo mínimo entre o aviso e a exclusão (ADR-012: o e-mail sai 30 dias antes). */
    public static final int MIN_NOTICE_DAYS = 30;

    /** Quanto tempo o aviso sem envio confirmado espera para ser tentado de novo. */
    public static final Duration RETRY_AFTER = Duration.ofHours(1);

    /** Quantos clientes cada leitura traz; a rodada segue até o fim da lista. */
    static final int PAGE = 100;

    private static final UUID FIRST = new UUID(0, 0);

    private final InactivePhotos inactive;
    private final InactivePhotosMailer mailer;
    private final InactivePhotosEvents events;
    private final LinkRepository links;
    private final PhotoStorage storage;
    private final TransactionOperations transaction;
    private final Clock clock;

    public EraseInactivePhotos(
            InactivePhotos inactive,
            InactivePhotosMailer mailer,
            InactivePhotosEvents events,
            LinkRepository links,
            PhotoStorage storage,
            TransactionOperations transaction,
            Clock clock) {
        this.inactive = inactive;
        this.mailer = mailer;
        this.events = events;
        this.links = links;
        this.storage = storage;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** Envia os avisos devidos; devolve quantos esta rodada enviou. */
    public int notifyDue() {
        Instant now = clock.instant();
        LocalDate today = FollowUp.today(now);
        Instant retryBefore = now.minus(RETRY_AFTER);
        LocalDate lastAccessUpTo = today.minusMonths(NOTICE_AFTER_MONTHS);
        int sent = 0;
        UUID after = FIRST;
        List<InactivePhotos.NoticeDue> page;
        do {
            page = inactive.noticesDue(lastAccessUpTo, retryBefore, after, PAGE);
            for (InactivePhotos.NoticeDue notice : page) {
                after = notice.clientId();
                if (notify(notice, today, now, retryBefore)) {
                    sent++;
                }
            }
        } while (page.size() == PAGE);
        return sent;
    }

    private boolean notify(InactivePhotos.NoticeDue notice, LocalDate today, Instant now, Instant retryBefore) {
        if (!free(notice.clientId(), today, now)) {
            return false;
        }
        LocalDate eraseOn = eraseOn(notice.lastAccessOn(), today);
        if (!inactive.claimNotice(notice.clientId(), notice.lastAccessOn(), eraseOn, now, retryBefore)) {
            return false;
        }
        if (!sentOk(notice, eraseOn)) {
            // Sem confirmação, o aviso volta depois do RETRY_AFTER, e as fotos não saem.
            return false;
        }
        inactive.noticeSent(notice.clientId(), notice.lastAccessOn(), now);
        return true;
    }

    /** O dia da exclusão: os 6 meses sem entrar, mas nunca antes de 30 dias depois do aviso. */
    static LocalDate eraseOn(LocalDate lastAccessOn, LocalDate today) {
        LocalDate sixMonths = lastAccessOn.plusMonths(ERASE_AFTER_MONTHS);
        LocalDate afterNotice = today.plusDays(MIN_NOTICE_DAYS);
        return sixMonths.isAfter(afterNotice) ? sixMonths : afterNotice;
    }

    /** Qualquer exceção no envio conta como falha: o aviso fica sem confirmação, e a rodada segue para os outros. */
    private boolean sentOk(InactivePhotos.NoticeDue notice, LocalDate eraseOn) {
        try {
            return mailer.send(notice, eraseOn);
        } catch (RuntimeException unexpected) {
            return false;
        }
    }

    /** Apaga as fotos devidas; devolve de quantos clientes esta rodada apagou. */
    public int eraseDue() {
        LocalDate today = FollowUp.today(clock.instant());
        int erased = 0;
        UUID after = FIRST;
        List<InactivePhotos.ErasureDue> page;
        do {
            page = inactive.erasuresDue(today, after, PAGE);
            for (InactivePhotos.ErasureDue due : page) {
                after = due.clientId();
                if (erase(due)) {
                    erased++;
                }
            }
        } while (page.size() == PAGE);
        return erased;
    }

    private boolean erase(InactivePhotos.ErasureDue due) {
        Optional<List<String>> objectKeys;
        try {
            objectKeys = transaction.execute(status -> eraseInTransaction(due));
        } catch (RuntimeException failure) {
            // Um cliente que falha não segura os outros; tenta de novo na próxima rodada. Só o tipo da falha no log.
            log.warn(
                    "Exclusão das fotos por inatividade falhou para um cliente ({})",
                    failure.getClass().getSimpleName());
            return false;
        }
        if (objectKeys == null || objectKeys.isEmpty()) {
            return false;
        }
        deleteObjects(objectKeys.get());
        return true;
    }

    /**
     * Vazio quando nada saiu; senão, as chaves dos objetos das fotos de evolução, que podem faltar quando o cliente só
     * tinha foto do prato (DEV-0310).
     */
    private Optional<List<String>> eraseInTransaction(InactivePhotos.ErasureDue due) {
        UUID client = due.clientId();
        // A mesma trava da mudança de vínculo e do Plus pago; depois, a do último acesso. Só então o instante e a
        // releitura: um vínculo, um Plus ou um acesso gravado antes aparece aqui, e o que chega depois espera.
        links.lockEntitlement(client);
        boolean samePeriod =
                inactive.lockLastAccess(client).map(due.lastAccessOn()::equals).orElse(false);
        if (!samePeriod) {
            return Optional.empty();
        }
        Instant at = clock.instant();
        if (!free(client, FollowUp.today(at), at)) {
            return Optional.empty();
        }
        List<String> objectKeys = inactive.erasePhotos(client, at);
        // As fotos do prato saem no nutrition, pelo mesmo evento: ele sai também quando só elas existem (DEV-0310).
        boolean mealPhotos = inactive.mealPhotosOf(client).orElse(false);
        if (objectKeys.isEmpty() && !mealPhotos) {
            return Optional.empty();
        }
        events.erased(client, at);
        return Optional.of(objectKeys);
    }

    private boolean free(UUID client, LocalDate today, Instant now) {
        return links.entitlementOf(client, today).planAt(now) == ClientEntitlement.Plan.FREE;
    }

    /**
     * Apaga os objetos depois do commit. Um que falhar fica sem foto registrada, e o expurgo dos envios não confirmados
     * ({@link ManagePhotos#purgeUnconfirmed}) o apaga depois.
     */
    private void deleteObjects(List<String> objectKeys) {
        for (String key : objectKeys) {
            try {
                storage.delete(key);
            } catch (RuntimeException failure) {
                // Só o tipo da falha: a mensagem do S3 pode trazer a chave do objeto.
                log.warn(
                        "Objeto de foto apagada por inatividade fica para o expurgo ({})",
                        failure.getClass().getSimpleName());
            }
        }
    }
}

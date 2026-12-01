package com.fithub.client.application;

import com.fithub.client.domain.link.FollowUp;
import com.fithub.client.domain.link.Link;
import com.fithub.client.domain.link.LinkEvents;
import com.fithub.client.domain.link.LinkRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionOperations;

/**
 * Encerramento automático do vínculo vencido e não renovado no prazo (DEV-0241, FR-64): passados
 * {@link FollowUp#GRACE_DAYS} dias da data do acompanhamento, o sistema encerra o vínculo e publica o
 * {@code VinculoEncerrado}. Cada vínculo é encerrado numa transação própria, com a gravação condicional: só quem muda o
 * vínculo publica, o que dá uma publicação por vínculo mesmo com duas instâncias rodando.
 */
@Service
public class EndExpiredLinks {

    /** Quantos vínculos uma rodada encerra; o resto fica para a próxima. */
    static final int BATCH = 100;

    private final LinkRepository links;
    private final LinkEvents events;
    private final TransactionOperations transaction;
    private final Clock clock;

    public EndExpiredLinks(LinkRepository links, LinkEvents events, TransactionOperations transaction, Clock clock) {
        this.links = links;
        this.events = events;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** Encerra os vínculos vencidos além do prazo; devolve quantos esta rodada encerrou. */
    public int run() {
        Instant now = clock.instant();
        LocalDate today = FollowUp.today(now);
        int ended = 0;
        for (Link link : links.findEndingAutomatically(today, BATCH)) {
            Link closed = link.end(Link.Party.SYSTEM, now);
            Boolean done = transaction.execute(status -> {
                // Renovado ou encerrado por outra instância entre a leitura e a gravação: não publica.
                if (!links.endAutomatically(closed, today)) {
                    return false;
                }
                events.ended(closed);
                return true;
            });
            if (Boolean.TRUE.equals(done)) {
                ended++;
            }
        }
        return ended;
    }
}

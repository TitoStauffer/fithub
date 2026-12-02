package com.fithub.client.application;

import com.fithub.client.domain.account.ContactEmails;
import java.time.Clock;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Guarda o e-mail da conta, lido do token, para o aviso do fim do acompanhamento (DEV-0244, decisão do Tito em
 * 01/12/2026). Os pontos de entrada são o perfil e o aceite do cliente, e o código pessoal e o convite do profissional.
 * Token sem e-mail, ou com um e-mail que não cabe, não grava nada: a conta só fica sem o aviso. A gravação roda depois do
 * caso de uso, que já foi atendido: se ela falhar, o pedido não vira erro (Code Review do PR #496), e o e-mail é gravado
 * na próxima captura.
 */
@Service
public class AccountContacts {

    private static final Logger log = LoggerFactory.getLogger(AccountContacts.class);

    /** O tamanho máximo de um endereço de e-mail (RFC 5321). */
    static final int MAX_LENGTH = 320;

    private final ContactEmails emails;
    private final Clock clock;

    public AccountContacts(ContactEmails emails, Clock clock) {
        this.emails = emails;
        this.clock = clock;
    }

    public void remember(String account, String email) {
        if (email == null || email.isBlank() || email.strip().length() > MAX_LENGTH) {
            return;
        }
        UUID accountId;
        try {
            accountId = UUID.fromString(account);
        } catch (IllegalArgumentException notAnAccount) {
            return;
        }
        try {
            emails.remember(accountId, email.strip(), clock.instant());
        } catch (RuntimeException failure) {
            // Sem o endereço nem o id no log: só o tipo da falha.
            log.warn(
                    "Falha ao guardar o e-mail da conta para o aviso: {}",
                    failure.getClass().getSimpleName());
        }
    }
}

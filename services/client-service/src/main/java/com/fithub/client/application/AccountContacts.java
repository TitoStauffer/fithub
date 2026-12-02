package com.fithub.client.application;

import com.fithub.client.domain.account.ContactEmails;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Guarda o e-mail da conta, lido do token, para o aviso do fim do acompanhamento (DEV-0244, decisão do Tito em
 * 01/12/2026). Os pontos de entrada são o perfil e o aceite do cliente, e o código pessoal e o convite do profissional.
 * Token sem e-mail, ou com um e-mail que não cabe, não grava nada: a conta só fica sem o aviso.
 */
@Service
public class AccountContacts {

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
        emails.remember(accountId, email.strip(), clock.instant());
    }
}

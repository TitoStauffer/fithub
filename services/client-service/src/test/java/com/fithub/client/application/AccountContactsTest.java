package com.fithub.client.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import com.fithub.client.domain.account.ContactEmails;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** O e-mail do token só é guardado quando cabe e quando a conta tem um id válido (DEV-0244). */
class AccountContactsTest {

    private final Map<UUID, String> stored = new HashMap<>();
    private final ContactEmails emails = new ContactEmails() {
        @Override
        public void remember(UUID accountId, String email, Instant at) {
            stored.put(accountId, email);
        }

        @Override
        public Optional<String> find(UUID accountId) {
            return Optional.ofNullable(stored.get(accountId));
        }
    };
    private final AccountContacts contacts =
            new AccountContacts(emails, Clock.fixed(Instant.parse("2026-12-02T12:00:00Z"), ZoneOffset.UTC));

    @Test
    void theEmailIsStoredWithoutTheSurroundingSpaces() {
        UUID account = UUID.randomUUID();

        contacts.remember(account.toString(), "  ana@exemplo.com ");

        assertThat(stored).containsEntry(account, "ana@exemplo.com");
    }

    @Test
    void aTokenWithoutEmailStoresNothing() {
        contacts.remember(UUID.randomUUID().toString(), null);
        contacts.remember(UUID.randomUUID().toString(), "   ");

        assertThat(stored).isEmpty();
    }

    @Test
    void anEmailLongerThanTheLimitStoresNothing() {
        UUID fits = UUID.randomUUID();
        UUID tooLong = UUID.randomUUID();
        String domain = "@exemplo.com";

        contacts.remember(fits.toString(), "a".repeat(AccountContacts.MAX_LENGTH - domain.length()) + domain);
        contacts.remember(tooLong.toString(), "a".repeat(AccountContacts.MAX_LENGTH - domain.length() + 1) + domain);

        assertThat(stored).containsOnlyKeys(fits);
    }

    /** A gravação roda depois do caso de uso: a falha dela não derruba o pedido (Code Review do PR #496). */
    @Test
    void aFailureToStoreTheEmailDoesNotFailTheRequest() {
        AccountContacts failing = new AccountContacts(
                new ContactEmails() {
                    @Override
                    public void remember(UUID accountId, String email, Instant at) {
                        throw new IllegalStateException("banco fora do ar");
                    }

                    @Override
                    public Optional<String> find(UUID accountId) {
                        return Optional.empty();
                    }
                },
                Clock.fixed(Instant.parse("2026-12-02T12:00:00Z"), ZoneOffset.UTC));

        assertThatCode(() -> failing.remember(UUID.randomUUID().toString(), "ana@exemplo.com"))
                .doesNotThrowAnyException();
    }

    @Test
    void anAccountThatIsNotAnIdStoresNothing() {
        contacts.remember("nao-e-uuid", "ana@exemplo.com");

        assertThat(stored).isEmpty();
    }
}

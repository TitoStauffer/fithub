package com.fithub.account.infrastructure.persistence;

import com.fithub.account.domain.admin.AccountBlocks;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** O bloqueio das contas no Postgres do account-service (V19). */
@Repository
class JdbcAccountBlocks implements AccountBlocks {

    private final JdbcClient jdbc;

    JdbcAccountBlocks(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<AccountBlock> find(UUID accountId) {
        return jdbc.sql("""
                        select account_id, blocked, reason, changed_at, applied from account_block
                         where account_id = :account
                        """)
                .param("account", accountId)
                .query(JdbcAccountBlocks::map)
                .optional();
    }

    @Override
    public AccountBlock lock(UUID accountId, Instant now) {
        // A linha nasce desbloqueada para haver o que travar: dois bloqueios da mesma conta nova esperam um pelo outro.
        jdbc.sql("""
                        insert into account_block (account_id, blocked, reason, changed_at, applied)
                        values (:account, false, null, :now, true)
                        on conflict (account_id) do nothing
                        """)
                .param("account", accountId)
                .param("now", Timestamp.from(now))
                .update();
        return jdbc.sql("""
                        select account_id, blocked, reason, changed_at, applied from account_block
                         where account_id = :account
                           for update
                        """)
                .param("account", accountId)
                .query(JdbcAccountBlocks::map)
                .single();
    }

    @Override
    public void save(AccountBlock block) {
        jdbc.sql("""
                        update account_block
                           set blocked = :blocked, reason = :reason, changed_at = :changedAt, applied = :applied
                         where account_id = :account
                        """)
                .param("account", block.accountId())
                .param("blocked", block.blocked())
                .param("reason", block.reason())
                .param("changedAt", Timestamp.from(block.changedAt()))
                .param("applied", block.applied())
                .update();
    }

    @Override
    public Optional<AccountBlock> lockIfFree(UUID accountId) {
        return jdbc.sql("""
                        select account_id, blocked, reason, changed_at, applied from account_block
                         where account_id = :account
                           for update skip locked
                        """)
                .param("account", accountId)
                .query(JdbcAccountBlocks::map)
                .optional();
    }

    @Override
    public void markApplied(UUID accountId) {
        jdbc.sql("update account_block set applied = true where account_id = :account")
                .param("account", accountId)
                .update();
    }

    @Override
    public void erase(UUID accountId) {
        jdbc.sql("delete from account_block where account_id = :account")
                .param("account", accountId)
                .update();
    }

    @Override
    public List<UUID> pending(int limit) {
        return jdbc.sql("""
                        select account_id from account_block
                         where not applied
                         order by changed_at
                         limit :limit
                        """).param("limit", limit).query(UUID.class).list();
    }

    private static AccountBlock map(ResultSet row, int rowNumber) throws SQLException {
        return new AccountBlock(
                row.getObject("account_id", UUID.class),
                row.getBoolean("blocked"),
                row.getString("reason"),
                row.getTimestamp("changed_at").toInstant(),
                row.getBoolean("applied"));
    }
}

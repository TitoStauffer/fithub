package com.fithub.client.infrastructure.persistence;

import com.fithub.client.domain.account.AccountErasure;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Exclusão da conta do cliente no Postgres do client-service (DEV-0105, ADR-012, migration V13). A ordem segue as
 * chaves estrangeiras: consentimentos antes dos vínculos, e as fotos saem com a avaliação ({@code on delete cascade}).
 */
@Repository
class JdbcAccountErasure implements AccountErasure {

    private final JdbcClient jdbc;

    JdbcAccountErasure(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void erase(UUID clientId, String email, Instant at) {
        // A lista primeiro, com o hash do e-mail (DEV-0174): a limpeza dos convites pendentes abaixo compara por ele,
        // na
        // exclusão e na reaplicação depois de restaurar um backup, que não tem mais o e-mail (email nulo). Na
        // reaplicação, o hash gravado na exclusão fica.
        jdbc.sql("""
                        insert into deleted_account (client_id, deleted_at, email_hash)
                        values (:clientId, :at, encode(sha256(convert_to(lower(cast(:email as text)), 'UTF8')), 'hex'))
                        on conflict (client_id) do update set deleted_at = excluded.deleted_at,
                            email_hash = coalesce(excluded.email_hash, deleted_account.email_hash)
                        """)
                .param("clientId", clientId)
                .param("at", Timestamp.from(at))
                .param("email", email)
                .update();
        jdbc.sql("delete from consent where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // O convite é do profissional e fica com ele, mas sem o e-mail de quem o aceitou.
        jdbc.sql("""
                        update invitation set email = null
                         where id in (select invitation_id from client_link where client_id = :clientId)
                        """).param("clientId", clientId).update();
        // Os convites enviados para o e-mail da conta até a exclusão, pelo hash da lista. Um convite posterior, para a
        // mesma pessoa de volta com uma conta nova, fica (Code Review do PR #352). As duas datas são do relógio deste
        // serviço.
        jdbc.sql("""
                        update invitation i set email = null
                          from deleted_account d
                         where d.client_id = :clientId
                           and encode(sha256(convert_to(lower(i.email), 'UTF8')), 'hex') = d.email_hash
                           and i.created_at <= d.deleted_at
                        """).param("clientId", clientId).update();
        jdbc.sql("delete from client_link where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        jdbc.sql("delete from body_assessment where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        String account = clientId.toString();
        jdbc.sql("delete from health_consent where account_id = :account")
                .param("account", account)
                .update();
        jdbc.sql("delete from client_health where account_id = :account")
                .param("account", account)
                .update();
        jdbc.sql("delete from client_profile where account_id = :account")
                .param("account", account)
                .update();
        // O último acesso (DEV-0297).
        jdbc.sql("delete from client_last_access where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // O Plus pago projetado do account-service (DEV-0305).
        jdbc.sql("delete from client_paid_plus where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // O Plus de cortesia do admin (DEV-0333), com os motivos. A auditoria do admin fica, como registro do
        // controlador (ADR-021, item 6).
        jdbc.sql("delete from client_plus_courtesy where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // O plano pago do profissional projetado do account-service (DEV-0359). A conta que também é de profissional
        // fica com ele: o lado profissional continua, e o account-service mantém a assinatura (ADR-012).
        jdbc.sql("""
                        delete from professional_paid_plan
                         where professional_id = :clientId
                           and not exists (select 1 from professional where id = :clientId)
                        """).param("clientId", clientId).update();
        // Os avisos das fotos por inatividade (DEV-0298); as fotos já saíram com as avaliações, em cascata.
        jdbc.sql("delete from inactive_photos_notice where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // A projeção das fotos do prato do nutrition (DEV-0310).
        jdbc.sql("delete from client_meal_photos where client_id = :clientId")
                .param("clientId", clientId)
                .update();
        // O e-mail guardado para o aviso do acompanhamento (DEV-0244); os avisos saem com o vínculo, em cascata.
        jdbc.sql("delete from account_email where account_id = :clientId")
                .param("clientId", clientId)
                .update();
    }

    @Override
    public List<DeletedAccount> deletedAccounts() {
        return jdbc.sql("select client_id, deleted_at from deleted_account order by deleted_at, client_id")
                .query((row, index) -> new DeletedAccount(
                        row.getObject("client_id", UUID.class),
                        row.getTimestamp("deleted_at").toInstant()))
                .list();
    }

    @Override
    public boolean restorePending() {
        return Boolean.TRUE.equals(jdbc.sql("select exists (select 1 from restore_pending)")
                .query(Boolean.class)
                .single());
    }

    @Override
    public void clearRestorePending() {
        jdbc.sql("delete from restore_pending").update();
    }

    @Override
    public int purgeDeletedBefore(Instant cutoff) {
        return jdbc.sql("delete from deleted_account where deleted_at < :cutoff")
                .param("cutoff", Timestamp.from(cutoff))
                .update();
    }
}

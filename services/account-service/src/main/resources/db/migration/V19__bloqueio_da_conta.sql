-- Bloqueio da conta pelo admin (DEV-0334, ADR-021, item 12): o estado que o painel mostra e que o Keycloak precisa
-- refletir. Bloquear desativa o login no Keycloak e encerra as sessões; nenhum dado da conta é apagado.
--
-- Uma linha por conta, com o estado mais recente; o histórico (quem, quando e o motivo de cada bloqueio e desbloqueio)
-- fica na admin_action_log. reason é o motivo do bloqueio em vigor, texto do admin sem dado de saúde, e só existe com a
-- conta bloqueada.
--
-- applied: o Keycloak já reflete o estado. O bloqueio só é gravado depois de o Keycloak desativar o login, na mesma
-- transação, então nunca fica "bloqueado" com o login liberado. O desbloqueio é gravado antes (applied = false) e
-- levado ao Keycloak em seguida; se ele não responder, a tarefa agendada tenta de novo até conseguir.
-- Sem chave estrangeira: a conta pode não ter cadastro de profissional nem Plus no account-service.
create table account_block (
    account_id uuid primary key,
    blocked boolean not null,
    reason varchar(200),
    changed_at timestamptz not null,
    applied boolean not null,
    constraint ck_account_block_reason check (blocked = (reason is not null))
);

create index ix_account_block_pending on account_block (changed_at) where not applied;

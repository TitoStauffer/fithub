-- DEV-0333: o Plus de cortesia que o admin concede ao cliente pelo painel (ADR-021, item 11). Vale como o Plus em todos
-- os serviços pelo direito do cliente (DireitoDoClienteAlterado, plusUntil), sem cobrança: nada vai ao account-service
-- nem ao Asaas. Uma linha por cliente: conceder de novo troca a cortesia anterior, que fica só na auditoria do admin.
-- Vale até o fim do dia until_on em São Paulo, ou até o encerramento (ended_at), o que vier antes. O motivo é texto do
-- admin, sem dado de saúde, e sai na exportação dos dados do titular. Sem chave estrangeira, como o client_paid_plus:
-- a concessão confere o perfil de cliente na aplicação, e a linha sai na exclusão da conta (ADR-012).
create table client_plus_courtesy (
    client_id uuid primary key,
    until_on date not null,
    reason varchar(200) not null,
    granted_at timestamptz not null,
    ended_at timestamptz,
    end_reason varchar(200),
    constraint ck_client_plus_courtesy_end check ((ended_at is null) = (end_reason is null))
);

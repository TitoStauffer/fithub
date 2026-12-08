-- DEV-0305: o Plus pago do cliente, do PlusDoClienteAlterado (account.client-plus-changed.v1, DEV-0302), para o direito
-- do cliente. Sem chave estrangeira: o cliente pode não ter nenhum vínculo. Vale o evento mais novo (occurredAt).
-- Sai na exclusão da conta (ADR-012).
create table client_paid_plus (
    client_id uuid primary key,
    paid_until timestamptz not null,
    occurred_at timestamptz not null
);

-- Plus do cliente pelo checkout do Asaas (DEV-0302, PRD seção 9.2): mensal ou anual, só cartão recorrente. Como no
-- pagamento do profissional (V7), só ids do Asaas, valores e datas: o Asaas coleta os dados do pagador, e o FitHub não
-- guarda nenhum deles. O cliente é a conta (o sub do JWT), sem cadastro próprio no account-service.

-- Cada checkout do Plus criado para um cliente, com o ciclo e o valor da cobrança. O checkout ainda aberto é
-- reaproveitado, em vez de criar outro.
create table plus_checkout (
    id varchar(100) primary key,
    link varchar(500) not null,
    client_id uuid not null, -- a conta que vai assinar
    cycle varchar(10) not null,
    value numeric(10, 2) not null,
    created_at timestamptz not null,
    constraint ck_plus_checkout_cycle check (cycle in ('MONTHLY', 'YEARLY')),
    constraint ck_plus_checkout_value check (value > 0)
);

create index ix_plus_checkout_client on plus_checkout (client_id, created_at);

-- A assinatura do Asaas que um checkout do Plus gerou, ligada pelo checkoutSession dela quando nasce. Enquanto ela não
-- termina (ended_at), o cliente não abre outro checkout: duas assinaturas cobrariam o cartão duas vezes. Cancelar
-- termina a assinatura, mas não o período já pago. O ciclo é o do checkout.
create table plus_subscription (
    id varchar(100) primary key,
    checkout_id varchar(100) not null references plus_checkout (id),
    client_id uuid not null, -- a conta que assina, a mesma do checkout
    linked_at timestamptz not null,
    ended_at timestamptz,
    constraint uq_plus_subscription_checkout unique (checkout_id)
);

create index ix_plus_subscription_live on plus_subscription (client_id) where ended_at is null;

-- As cobranças confirmadas do Plus. O id da cobrança torna o webhook idempotente: o CONFIRMED e o RECEIVED da mesma
-- cobrança contam uma vez só. O estorno ou o chargeback marcam refunded_at, uma vez só.
create table plus_payment (
    payment_id varchar(100) primary key,
    subscription_id varchar(100) not null references plus_subscription (id),
    paid_value numeric(10, 2) not null,
    due_date date not null,
    confirmed_at timestamptz not null,
    refunded_at timestamptz
);

create index ix_plus_payment_subscription on plus_payment (subscription_id);

-- Até quando o Plus do cliente está pago: estende com cada cobrança confirmada, nunca para trás, e termina no estorno.
-- Cada mudança grava o PlusDoClienteAlterado no outbox, que o client-service consome (DEV-0305).
create table client_plus (
    client_id uuid primary key,
    paid_until timestamptz not null,
    updated_at timestamptz not null
);

-- Os checkouts ainda abertos de uma conta excluída (ADR-012): o link do Asaas continua pagável por 1 dia, e a
-- assinatura que ele gerar depois da exclusão é cancelada. Só o id do Asaas, sem o cliente; sai depois de 2 dias.
create table plus_deleted_checkout (
    checkout_id varchar(100) primary key,
    deleted_at timestamptz not null
);

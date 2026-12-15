-- Preço novo na próxima cobrança (DEV-0361, decisão do Tito em 14/12/2026, ADR-015 item 5): a assinatura do Asaas
-- passa a guardar o valor que cobra, e a cobrança confirmada pede que ele seja levado ao preço do plano no catálogo.
--
-- value: o valor mensal que a assinatura cobra no Asaas, gravado na ligação (o do checkout), na troca de plano e em
-- cada atualização. As assinaturas que já existem ficam com o valor desconhecido (nulo): o FitHub nunca gravou o que o
-- Asaas cobra delas depois de uma troca de plano. A primeira cobrança confirmada depois desta entrega leva a assinatura
-- ao preço do catálogo, com uma troca de valor no Asaas, e grava o valor.
--
-- value_sync_requested_at: a cobrança confirmada pediu a conferência do valor e ela ainda não terminou. A conferência
-- roda fora da transação do webhook (a confirmação nunca falha por causa do Asaas); a falha fica registrada aqui, com
-- value_sync_attempts, e é tentada de novo até o limite, ou na próxima cobrança confirmada, que pede de novo.
alter table payment_subscription
    add column value numeric(10, 2),
    add column value_sync_requested_at timestamptz,
    add column value_sync_attempts integer not null default 0,
    add constraint ck_payment_subscription_value check (value > 0);

create index ix_payment_subscription_value_sync on payment_subscription (value_sync_requested_at)
    where value_sync_requested_at is not null;

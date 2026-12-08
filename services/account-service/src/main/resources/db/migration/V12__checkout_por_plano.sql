-- Checkout por plano (DEV-0232, PRD seção 9.2): o checkout guarda o plano vendido, e a assinatura do Asaas que ele
-- gerou vale como esse plano. Os checkouts criados antes desta tarefa venderam o plano único de então, que vale como o
-- Ilimitado; o padrão só preenche essas linhas e sai em seguida, para o código sempre dizer o plano.
alter table payment_checkout
    add column plan varchar(20) not null default 'UNLIMITED',
    add constraint ck_payment_checkout_plan check (plan in ('PROFESSIONAL', 'UNLIMITED'));
alter table payment_checkout alter column plan drop default;

-- O preço de lançamento saiu do produto (DEV-0230): sem ele, as colunas que o marcavam não servem mais.
alter table payment_checkout drop column launch;
alter table payment_subscription drop column launch_ended_at;

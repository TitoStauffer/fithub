-- Planos do profissional por faixa de clientes ativos (DEV-0230, PRD seção 9.2): Início, Profissional e Ilimitado.
-- O teste de 14 dias sai (decisão do Tito em 01/12/2026). A coluna plan guarda o plano pago; quando o período pago
-- acaba, vale o Início, sem precisar mudar a linha.

-- Quem pagou o plano único antigo fica no Ilimitado até o fim do período pago; o resto vai para o Início.
alter table subscription drop constraint ck_subscription_plan;
update subscription set plan = case when paid_until is not null then 'UNLIMITED' else 'START' end;
alter table subscription
    add constraint ck_subscription_plan check (plan in ('START', 'PROFESSIONAL', 'UNLIMITED'));

-- O fim do teste deixa de valer. A coluna fica, vazia, só até as métricas do painel pararem de lê-la (DEV-0247).
alter table subscription drop constraint ck_subscription_trial;
alter table subscription alter column trial_ends_at drop not null;
update subscription set trial_ends_at = null;

-- Os limites do catálogo de planos que já foram publicados aos outros serviços. Uma linha só: quando o catálogo
-- muda (variável de ambiente e reinício), a instância que troca a impressão digital republica o evento de todos os
-- profissionais, uma vez por mudança.
create table plan_catalog_state (
    id smallint primary key,
    fingerprint varchar(512) not null,
    published_at timestamptz not null,
    constraint ck_plan_catalog_state_single check (id = 1)
);

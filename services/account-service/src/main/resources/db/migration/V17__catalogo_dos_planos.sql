-- O catálogo dos planos do profissional no banco (DEV-0331): o admin troca os números pelo painel, sem reiniciar o
-- serviço. Uma linha por plano, com o preço mensal e o limite de clientes ativos (nulo é sem limite). A tabela nasce
-- vazia: a primeira leitura do serviço a semeia com o catálogo da configuração (fithub.plans.*), que daí em diante não
-- muda mais nada. As regras de coerência entre os planos ficam no PlanCatalog; aqui, só o que vale para uma linha.
create table plan_catalog (
    plan varchar(16) primary key,
    price numeric(10, 2) not null,
    max_active_clients integer,
    constraint ck_plan_catalog_plan check (plan in ('START', 'PROFESSIONAL', 'UNLIMITED')),
    constraint ck_plan_catalog_price check (price >= 0),
    constraint ck_plan_catalog_max_active_clients check (max_active_clients >= 0)
);

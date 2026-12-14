-- Último acesso do profissional (DEV-0329, ADR-021): a data, no calendário de São Paulo, da última requisição
-- autenticada de uma conta com o papel personal ou nutritionist a este serviço, que a web do profissional chama ao abrir.
-- Serve só para contar os profissionais ativos no painel de admin (acessou nos últimos 30 dias). No máximo uma escrita
-- por profissional por dia; sai com o profissional. Começa vazia: conta a partir da entrega.
create table professional_last_access (
    professional_id uuid primary key references professional (id) on delete cascade,
    last_access_on date not null
);

-- O painel conta pelo dia do último acesso.
create index ix_professional_last_access_on on professional_last_access (last_access_on);

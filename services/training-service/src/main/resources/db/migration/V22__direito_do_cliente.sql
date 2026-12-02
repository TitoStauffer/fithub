-- Projeção do DireitoDoClienteAlterado do client-service (DEV-0234, PRD 9.2): no grátis, o cliente tem 1 ficha
-- própria, gráficos dos últimos 90 dias e só recordes automáticos. Uma linha por cliente; o evento mais novo por
-- occurred_at vence e, com o mesmo occurred_at, o que chegou por último. Cliente sem linha nunca teve vínculo: grátis.
create table client_entitlement (
    client_id uuid primary key,
    -- Último dia de acompanhamento entre os vínculos ativos (America/Sao_Paulo). Nula: sem vínculo ativo.
    linked_until date,
    -- Até quando vale o Plus fora do vínculo, assinado ou de cortesia (DEV-0236). Nula: sem ele.
    plus_until timestamptz,
    occurred_at timestamptz not null
);

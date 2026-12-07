-- Projeção do DireitoDoClienteAlterado do client-service (DEV-0292, PRD 9.2): no grátis, a evolução da dieta mostra os
-- últimos 90 dias. Uma linha por cliente; o evento mais novo por occurred_at vence e, com o mesmo occurred_at, o que
-- chegou por último. Cliente sem linha nunca teve vínculo: grátis. Sai na exclusão da conta (ADR-012).
create table client_entitlement (
    client_id uuid primary key,
    -- Último dia de acompanhamento entre os vínculos ativos, de qualquer profissional (America/Sao_Paulo). Nula: sem
    -- vínculo ativo.
    linked_until date,
    -- Até quando vale o Plus fora do vínculo, assinado ou de cortesia (DEV-0236). Nula: sem ele.
    plus_until timestamptz,
    occurred_at timestamptz not null
);

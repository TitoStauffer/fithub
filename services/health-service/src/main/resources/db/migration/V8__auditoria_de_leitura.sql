-- Auditoria das leituras dos dados de saúde pelo profissional vinculado (DEV-0319, NFR-03, ADR-019, item 6), no padrão
-- do training e do nutrition: quem leu, de quem, o quê, o período e quando, nunca o valor lido. Só a leitura do
-- profissional entra aqui; a do próprio cliente, não. Fica 6 meses e sai por expurgo; continua depois da exclusão da
-- conta, até o prazo (ADR-012, item 6), e por isso fica fora da lista de exclusão do titular.
create table professional_access_log (
    id uuid primary key,
    professional_id uuid not null,
    client_id uuid not null,
    resource varchar(32) not null,
    -- WEEK, MONTH ou TWELVE_WEEKS: o período pedido, nunca os dados dele.
    period varchar(16) not null,
    accessed_at timestamptz not null,
    constraint ck_professional_access_log_resource check (resource in ('HEALTH_SUMMARY')),
    constraint ck_professional_access_log_period check (period in ('WEEK', 'MONTH', 'TWELVE_WEEKS'))
);

-- A exportação lê pelo cliente; o expurgo, pela data.
create index ix_professional_access_log_client on professional_access_log (client_id, accessed_at desc);
create index ix_professional_access_log_accessed_at on professional_access_log (accessed_at);

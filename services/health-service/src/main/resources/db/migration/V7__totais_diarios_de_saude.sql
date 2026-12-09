-- Totais diários de saúde que o app lê do celular (DEV-0318, ADR-019, itens 3, 4 e 9): uma linha por (cliente, dia,
-- métrica), nunca amostra. O dia é o do fuso do aparelho. O valor fica em jsonb no formato do domínio (número para
-- passos, distância e calorias; objeto para sono e frequência cardíaca; lista para as atividades), e as faixas são
-- conferidas pela aplicação antes de gravar. Sai 13 meses depois do dia a que se refere, e na exclusão da conta.
create table health_day_metric (
    client_id uuid not null,
    day date not null,
    metric varchar(16) not null,
    value jsonb not null,
    -- Quando o app enviou; com dois aparelhos, vale o último envio do dia.
    synced_at timestamptz not null,
    constraint pk_health_day_metric primary key (client_id, day, metric),
    constraint ck_health_day_metric_metric
        check (metric in ('STEPS', 'DISTANCE', 'ACTIVE_CALORIES', 'SLEEP', 'HEART_RATE', 'ACTIVITIES'))
);

-- O expurgo diário apaga pelo dia, de todos os clientes.
create index ix_health_day_metric_day on health_day_metric (day);

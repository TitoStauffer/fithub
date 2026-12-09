-- Histórico de cada mudança do aceite dos dados de saúde (DEV-0317, auditoria, NFR-03): só recebe linhas novas, sem
-- nenhum dado de saúde. Sai com a exclusão da conta e entra na exportação. Fica numa migration própria para cada
-- restrição ter um mutante com trecho único (ENGENHARIA.md §9).
create table health_consent_history (
    id uuid primary key,
    link_id uuid not null,
    client_id uuid not null,
    professional_id uuid not null,
    granted boolean not null,
    terms_version varchar(16),
    -- CLIENT: o próprio cliente mudou; LINK_ENDED: o encerramento do vínculo desligou.
    origin varchar(16) not null,
    occurred_at timestamptz not null,
    constraint ck_health_consent_history_origin check (origin in ('CLIENT', 'LINK_ENDED')),
    constraint ck_health_consent_history_terms check (not granted or terms_version is not null)
);

create index ix_health_consent_history_client on health_consent_history (client_id, occurred_at);

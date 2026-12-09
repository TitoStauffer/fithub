-- Projeção dos vínculos do client-service (DEV-0316, ADR-019, item 2; ADR-003): os dois tipos de profissional, para a
-- leitura decidir o acesso e cortar os campos pelo tipo. Os ids são os sub das contas (ADR-009).
-- Encerrado não volta a ficar ativo, mesmo com eventos fora de ordem.
create table client_link (
    link_id uuid primary key,
    client_id uuid not null,
    professional_id uuid not null,
    professional_type varchar(32) not null,
    status varchar(16) not null,
    activated_at timestamptz,
    ended_at timestamptz,
    -- Último dia de acesso, no calendário de America/Sao_Paulo (FR-63, FR-64). O vencimento não gera evento: a leitura
    -- confere a data. Vínculo de antes da DEV-0240 vem sem data e vale sem ela até chegar um evento com a data.
    follow_up_until date,
    -- Instante do evento que definiu a data: com eventos fora de ordem, vale a data do mais novo.
    follow_up_at timestamptz,
    constraint ck_client_link_type check (professional_type in ('PERSONAL_TRAINER', 'NUTRITIONIST')),
    constraint ck_client_link_status check (status in ('ACTIVE', 'ENDED')),
    constraint ck_client_link_ended check ((status = 'ENDED') = (ended_at is not null)),
    constraint ck_client_link_follow_up check ((follow_up_until is null) = (follow_up_at is null))
);

create index ix_client_link_access on client_link (professional_id, client_id) where status = 'ACTIVE';

-- A exclusão da conta apaga pelo cliente (ADR-012).
create index ix_client_link_client on client_link (client_id);

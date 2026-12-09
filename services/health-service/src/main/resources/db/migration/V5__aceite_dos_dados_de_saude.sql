-- Aceite dos dados de saúde por profissional (DEV-0317, FR-68, ADR-019, item 5), separado do consentimento do vínculo.
-- O aceite pertence ao vínculo: um vínculo novo, mesmo com o mesmo profissional, não tem linha e por isso começa
-- desligado; a renovação é o mesmo vínculo e mantém o aceite como o cliente o deixou. O encerramento desliga o aceite.
-- Sem chave estrangeira para client_link: as duas tabelas saem juntas na exclusão da conta (ADR-012).
create table health_consent (
    link_id uuid primary key,
    client_id uuid not null,
    professional_id uuid not null,
    granted boolean not null,
    -- Versão do termo do último aceite ligado; continua depois de desligado, como registro do que foi aceito.
    terms_version varchar(16),
    changed_at timestamptz not null,
    -- Ligado sempre com a versão do termo aceita.
    constraint ck_health_consent_terms check (not granted or terms_version is not null)
);

create index ix_health_consent_client on health_consent (client_id);

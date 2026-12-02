-- Aviso por e-mail 7 dias antes da data do acompanhamento (DEV-0244, FR-63). Decisão do Tito em 01/12/2026: o
-- client-service guarda o e-mail das contas, lido do token (claim email) do cliente ao criar o perfil e ao aceitar um
-- convite, e do profissional ao ler ou trocar o código pessoal e ao criar um convite. Dado pessoal: entra na
-- exportação e sai na exclusão da conta.
create table account_email (
    -- sub do token do Keycloak, o mesmo id do cliente e do profissional.
    account_id uuid primary key,
    email varchar(320) not null,
    updated_at timestamptz not null,
    constraint ck_account_email_not_blank check (length(btrim(email)) > 0)
);

-- Um aviso por vínculo, data do acompanhamento e destinatário. A linha é reservada antes do envio: com duas instâncias,
-- só quem reservou envia; uma renovação traz uma data nova e, com ela, um aviso novo. Sai junto com o vínculo. O envio
-- que falhou fica com failed_at e volta depois de um tempo, atrás dos avisos nunca tentados.
create table follow_up_notice (
    link_id uuid references client_link (id) on delete cascade,
    follow_up_until date,
    recipient varchar(16),
    claimed_at timestamptz not null,
    failed_at timestamptz,
    constraint pk_follow_up_notice primary key (link_id, follow_up_until, recipient),
    constraint ck_follow_up_notice_recipient check (recipient in ('CLIENT', 'PROFESSIONAL'))
);

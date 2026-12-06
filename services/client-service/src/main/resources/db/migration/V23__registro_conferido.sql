-- DEV-0268: a conferência do registro do profissional no conselho (RegistroConferido v1, DEV-0231), para o selo
-- "registro conferido" que o cliente vê. Sem chave estrangeira: o evento pode chegar antes do ProfissionalCadastrado.
-- Vale a conferência mais nova (occurredAt); não guarda o número do registro.
create table professional_registration_review (
    professional_id uuid primary key,
    situation varchar(10) not null,
    reviewed_at timestamptz not null,
    updated_at timestamptz not null,
    constraint ck_professional_registration_review_situation check (situation in ('VERIFIED', 'REJECTED'))
);

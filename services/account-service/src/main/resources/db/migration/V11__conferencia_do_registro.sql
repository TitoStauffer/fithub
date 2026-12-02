-- Conferência do registro no conselho (DEV-0231, FR-60): um admin confere o CREF ou o CRN na consulta pública e marca
-- conferido ou recusado. Só o conferido libera o plano Início. Quem conferiu e quando ficam na linha.
alter table professional drop constraint ck_professional_situation;
alter table professional
    add constraint ck_professional_situation check (situation in ('DECLARED', 'VERIFIED', 'REJECTED'));
alter table professional
    add column registration_reviewed_by varchar(64),
    add column registration_reviewed_at timestamptz,
    -- Declarado é o que ninguém conferiu; conferido ou recusado sempre tem quem e quando.
    add constraint ck_professional_review check (
        (situation = 'DECLARED') = (registration_reviewed_at is null)
        and (registration_reviewed_at is null) = (registration_reviewed_by is null));

-- Os cadastros existentes ficam declarados, e o limite do Início deles cai para zero. Apagar os limites já publicados
-- faz a subida do serviço republicar o AssinaturaAlterada de todos (DEV-0230), já com o limite novo (Code Review do
-- PR #487).
delete from plan_catalog_state;

-- Contas excluídas pelo titular (DEV-0316, ADR-012, item 4; ADR-019, item 9): só o id e quando. Serve para descartar
-- evento atrasado de quem excluiu a conta e para reaplicar a exclusão se um backup anterior for restaurado (DEV-0108).
-- Sai depois de 30 dias, junto com os backups que ainda têm o dado. O formato é o mesmo dos outros serviços, que a
-- infra/backup/restore.sh guarda e regrava. "if not exists": o banco do esqueleto (DEV-0315) pode ter backup de antes
-- desta migration, e a restore.sh cria a lista ao restaurá-lo.
create table if not exists deleted_account (
    client_id uuid primary key,
    deleted_at timestamptz not null
);

create index if not exists ix_deleted_account_deleted_at on deleted_account (deleted_at);

-- Marcador de restauração (DEV-0172): a infra/backup/restore.sh grava uma linha aqui depois de restaurar o banco.
-- Enquanto houver linha, o serviço reaplica a exclusão de cada conta da lista e depois a apaga. Sem restauração, a
-- reaplicação não roda: o dado criado depois da exclusão (a conta que também é de profissional mantém o id) não é
-- apagado por ela. "if not exists": a restore.sh cria a tabela ao restaurar um backup de antes desta migration.
create table if not exists restore_pending (
    restored_at timestamptz not null
);

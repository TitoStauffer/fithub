-- Auditoria do admin no client-service (DEV-0330, ADR-021), no mesmo formato da admin_action_log do account-service
-- (V15 de lá): quem fez, quando, o quê, em quem e o valor anterior e o novo. Começa com as leituras de dado pessoal que
-- este serviço serve ao painel: a busca de contas e o detalhe da conta. O reenvio do convite (DEV-0334) grava aqui
-- também. Só ids, nunca dado de saúde nem o termo buscado. Só recebe linhas: o serviço não atualiza nem apaga o que
-- gravou.
create table admin_action_log (
    id uuid primary key,
    admin_id varchar(64) not null, -- o sub do token do admin
    action varchar(64) not null,
    target_id uuid, -- a conta que a ação leu ou mudou; nulo quando a ação não tem alvo de pessoa
    previous_value varchar(2000),
    new_value varchar(2000),
    acted_at timestamptz not null
);

create index ix_admin_action_log_target on admin_action_log (target_id, acted_at);
create index ix_admin_action_log_acted_at on admin_action_log (acted_at);

-- A busca do admin por e-mail exato ignora maiúsculas.
create index ix_account_email_lower on account_email (lower(email));

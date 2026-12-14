-- Auditoria das ações do admin (DEV-0245, ADR-021): quem fez, quando, o quê, em quem e o valor anterior e o novo.
-- Fica no serviço que executa a ação, como a auditoria de acesso do profissional (V14 do client-service). Só ids e os
-- valores que a ação mudou, nunca dado de saúde. Só recebe linhas: o serviço não atualiza nem apaga o que gravou.
create table admin_action_log (
    id uuid primary key,
    admin_id varchar(64) not null, -- o sub do token do admin
    action varchar(64) not null,
    target_id uuid, -- a conta ou o profissional que a ação mudou; nulo quando a ação não tem alvo de pessoa
    previous_value varchar(2000),
    new_value varchar(2000),
    acted_at timestamptz not null
);

create index ix_admin_action_log_target on admin_action_log (target_id, acted_at);
create index ix_admin_action_log_acted_at on admin_action_log (acted_at);

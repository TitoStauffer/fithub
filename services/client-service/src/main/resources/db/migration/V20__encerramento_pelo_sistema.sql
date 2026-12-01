-- Encerramento automático do vínculo vencido há mais de 30 dias (DEV-0241, FR-64): quem encerra é o sistema.
alter table client_link drop constraint ck_client_link_ended_by;
alter table client_link
    add constraint ck_client_link_ended_by check (ended_by in ('CLIENT', 'PROFESSIONAL', 'SYSTEM'));

-- A rotina procura os vínculos ativos pela data.
create index ix_client_link_active_follow_up on client_link (follow_up_until) where status = 'ACTIVE';

-- Vínculo com data de renovação (DEV-0224, FR-63, FR-64): o acompanhamento vai até uma data. Passada a data, o vínculo
-- fica vencido (calculado na leitura, sem job) e o profissional perde o acesso (BR-05).

-- A duração vai no convite (decisão do Tito em 30/11/2026): de 1 a 12 meses, 3 por padrão.
alter table invitation add column follow_up_months smallint not null default 3;
alter table invitation
    add constraint ck_invitation_follow_up_months check (follow_up_months between 1 and 12);

-- A data é um dia do calendário de America/Sao_Paulo, o último dia de acesso do profissional.
alter table client_link add column follow_up_until date;

-- Vínculos que já existem: 3 meses a partir desta migration para os ativos, e o dia do encerramento para os encerrados.
update client_link
   set follow_up_until = case
           when status = 'ACTIVE' then ((now() at time zone 'America/Sao_Paulo')::date + interval '3 months')::date
           else (ended_at at time zone 'America/Sao_Paulo')::date
       end;

alter table client_link alter column follow_up_until set not null;

-- A lista do profissional e a checagem de acesso filtram por profissional, estado e data.
drop index ix_client_link_professional_active;
create index ix_client_link_professional_active on client_link (professional_id, follow_up_until) where status = 'ACTIVE';

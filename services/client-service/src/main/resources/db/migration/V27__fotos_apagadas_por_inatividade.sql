-- Fotos de evolução apagadas por inatividade no plano grátis (DEV-0298, ADR-012 item 7).

-- O aviso por e-mail, um por período de inatividade: o período é o dia do último acesso que o cliente tinha quando o
-- aviso saiu. Entrar no app muda o último acesso e, com ele, o período; o aviso antigo deixa de valer.
create table inactive_photos_notice (
    client_id      uuid        not null,
    last_access_on date        not null,
    -- O dia a partir do qual as fotos podem sair, o mesmo que o e-mail informa.
    erase_on       date        not null,
    claimed_at     timestamptz not null,
    -- Nulo enquanto o envio não deu certo: sem aviso enviado, as fotos não saem.
    sent_at        timestamptz,
    primary key (client_id, last_access_on),
    constraint ck_inactive_photos_notice_erase_on check (erase_on > last_access_on)
);

-- A avaliação que perdeu as fotos guarda quando, para o app e a web mostrarem o aviso no lugar delas.
alter table body_assessment add column photos_erased_for_inactivity_at timestamptz;

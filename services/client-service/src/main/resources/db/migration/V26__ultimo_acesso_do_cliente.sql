-- Último acesso do cliente (DEV-0297, ADR-012 item 7): a data, no calendário de São Paulo, da última requisição
-- autenticada de uma conta com o papel client a este serviço. Serve para apagar as fotos de quem está no grátis e não
-- entra há 6 meses (DEV-0298). Sai na exclusão da conta e entra na exportação.
create table client_last_access (
    client_id uuid primary key,
    last_access_on date not null
);

-- Quem já tem perfil começa com a data da migration, para ninguém perder fotos antes de 6 meses depois da entrega.
-- O sub do Keycloak é um UUID; o filtro só protege a migration de um valor fora do formato.
insert into client_last_access (client_id, last_access_on)
select cast(account_id as uuid), (now() at time zone 'America/Sao_Paulo')::date
  from client_profile
 where account_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
on conflict (client_id) do nothing;

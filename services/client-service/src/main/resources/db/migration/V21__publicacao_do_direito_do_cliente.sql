-- O direito do cliente (DEV-0233): a versão da última republicação do DireitoDoClienteAlterado de todos. Quando uma
-- entrega nova precisa que os consumidores recebam o direito de quem já existe (por exemplo, um consumidor novo), ela
-- sobe a versão no código, e a subida republica uma vez.
create table client_entitlement_publication (
    id smallint primary key,
    version integer not null,
    published_at timestamptz not null,
    constraint ck_client_entitlement_publication_single check (id = 1),
    constraint ck_client_entitlement_publication_version check (version > 0)
);

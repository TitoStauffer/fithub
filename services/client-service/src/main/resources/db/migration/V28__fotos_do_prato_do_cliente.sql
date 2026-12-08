-- Projeção do FotosDoPratoAlteradas do nutrition (DEV-0310, decisão do Tito em 08/12/2026): as fotos do prato de quem
-- está no grátis seguem a regra das fotos de evolução por inatividade (ADR-012 item 7), mesmo sem foto de evolução.
-- Uma linha por cliente; o evento mais novo por occurred_at vence e, com o mesmo occurred_at, o que chegou por último.
-- Cliente sem linha nunca teve foto do prato. Entra na exportação e sai na exclusão da conta.
create table client_meal_photos (
    client_id uuid primary key,
    has_photos boolean not null,
    occurred_at timestamptz not null
);

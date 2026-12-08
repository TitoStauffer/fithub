-- Marca da foto do prato apagada por inatividade no grátis (DEV-0311, decisão do Tito em 08/12/2026): o registro mostra
-- um aviso no lugar da foto, no app e na web. Gravada pelo consumidor do FotosApagadasPorInatividade (DEV-0299) com o
-- instante do evento; uma foto nova no registro limpa a marca.
alter table meal_log add column photo_erased_for_inactivity_at timestamptz;

-- O registro com foto não tem a marca: a foto e o aviso não aparecem juntos.
alter table meal_log add constraint ck_meal_log_photo_or_erased
    check (photo_key is null or photo_erased_for_inactivity_at is null);

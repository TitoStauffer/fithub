-- O fim do teste grátis saiu com os planos (DEV-0230, V9), e a coluna só ficava, vazia, até as métricas do painel
-- pararem de lê-la (DEV-0247).
alter table subscription drop column trial_ends_at;

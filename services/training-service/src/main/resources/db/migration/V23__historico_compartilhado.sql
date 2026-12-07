-- Escolha do histórico de treinos no aceite (DEV-0291), vinda do VinculoAtivado: se o personal vê as sessões e os
-- recordes de antes do vínculo. Decisão do Tito em 01/12/2026: os vínculos que já existem contam como "compartilha",
-- porque é o que o personal já vê hoje; daí o padrão verdadeiro. A ativação sempre grava a escolha, e a renovação que
-- chega antes da ativação grava falso até ela chegar (minimização).
alter table client_link add column shares_training_history boolean not null default true;

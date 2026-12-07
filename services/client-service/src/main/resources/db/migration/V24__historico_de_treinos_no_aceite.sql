-- Escolha do histórico de treinos no aceite (DEV-0228, termo v4): se o personal vê as sessões e os recordes de antes
-- do vínculo. Decisão do Tito em 01/12/2026: os vínculos que já existem contam como "compartilha", porque é o que o
-- personal já vê hoje. O nutricionista não vê treino (BR-03), então o vínculo com ele nunca compartilha.
alter table client_link add column shares_training_history boolean not null default true;

update client_link set shares_training_history = false where professional_type = 'NUTRITIONIST';

-- Sem padrão daqui em diante: todo aceite grava a escolha.
alter table client_link alter column shares_training_history drop default;

alter table client_link
    add constraint ck_client_link_training_history
        check (professional_type = 'PERSONAL_TRAINER' or not shares_training_history);

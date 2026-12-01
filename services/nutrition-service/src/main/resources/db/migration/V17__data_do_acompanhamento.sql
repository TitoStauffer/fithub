-- Data do acompanhamento na projeção de vínculos (DEV-0240, FR-63, FR-64). Vem do VinculoAtivado (campo opcional) e do
-- VinculoRenovado. Passada a data, o profissional perde o acesso (BR-05) até renovar.

-- Último dia de acesso, no calendário de America/Sao_Paulo. Vínculo de antes da DEV-0240 fica sem data e vale sem ela
-- até chegar um evento com a data.
alter table client_link add column follow_up_until date;

-- Instante do evento que definiu a data: com eventos fora de ordem, vale a data do mais novo.
alter table client_link add column follow_up_at timestamptz;

alter table client_link
    add constraint ck_client_link_follow_up check ((follow_up_until is null) = (follow_up_at is null));

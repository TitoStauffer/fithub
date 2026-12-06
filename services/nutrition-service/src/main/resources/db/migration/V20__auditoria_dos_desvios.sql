-- Auditoria da leitura dos desvios e dos registros de refeição pela nutricionista (DEV-0280, NFR-02, NFR-03): a foto do
-- prato e o desvio em texto são dado sensível, como as restrições alimentares. Mesmo registro da V14 (quem, de quem, o
-- quê e quando, nunca o conteúdo), com os mesmos 6 meses de retenção.
alter table professional_access_log drop constraint ck_professional_access_log_resource;
alter table professional_access_log add constraint ck_professional_access_log_resource
    check (resource in ('FOOD_RESTRICTIONS', 'MEAL_DEVIATIONS', 'MEAL_LOGS'));

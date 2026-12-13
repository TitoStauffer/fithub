-- Auditoria da leitura da proteína estimada e da adesão por dia pela nutricionista (DEV-0325, NFR-03), no painel de
-- saúde. Mesmo registro da V14 e da V20 (quem, de quem, o quê e quando, nunca o valor), com os mesmos 6 meses.
alter table professional_access_log drop constraint ck_professional_access_log_resource;
alter table professional_access_log add constraint ck_professional_access_log_resource
    check (resource in ('FOOD_RESTRICTIONS', 'MEAL_DEVIATIONS', 'MEAL_LOGS', 'DAILY_NUTRITION'));

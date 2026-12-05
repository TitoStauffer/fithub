-- Metas opcionais do dia no plano alimentar (DEV-0277): calorias e gramas de proteína, carboidrato e gordura. Ficam na
-- versão, como o nome e a observação: a versão publicada nunca muda (BR-09). Colunas nulas: plano sem meta continua
-- igual. Os limites repetem os do domínio (NutritionTargets).
alter table meal_plan_version
    add column target_kcal integer,
    add column target_protein_g numeric(5, 1),
    add column target_carbs_g numeric(5, 1),
    add column target_fat_g numeric(5, 1),
    add constraint ck_meal_plan_version_target_kcal check (target_kcal between 1 and 10000),
    add constraint ck_meal_plan_version_target_protein check (target_protein_g > 0 and target_protein_g <= 1000),
    add constraint ck_meal_plan_version_target_carbs check (target_carbs_g > 0 and target_carbs_g <= 1000),
    add constraint ck_meal_plan_version_target_fat check (target_fat_g > 0 and target_fat_g <= 1000);

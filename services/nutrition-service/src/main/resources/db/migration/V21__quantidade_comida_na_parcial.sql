-- DEV-0255: na refeição parcial, quanto foi comido de cada alimento e a proporção que a aderência usa.
-- A parcial sem proporção (os registros de antes e os do app anterior) continua valendo metade.
alter table meal_log add column eaten_fraction numeric(4, 3);

alter table meal_log add constraint ck_meal_log_eaten_fraction
    check (eaten_fraction is null or (status = 'PARTIAL' and eaten_fraction between 0 and 1));

create table meal_log_portion (
    log_id uuid not null references meal_log (id) on delete cascade,
    item_position int not null,
    -- Na unidade base do alimento escolhido (g ou ml), de 0 até a quantidade prescrita.
    amount numeric(6, 1) not null,
    primary key (log_id, item_position),
    constraint ck_meal_log_portion_item check (item_position between 0 and 29),
    constraint ck_meal_log_portion_amount check (amount between 0 and 5000)
);

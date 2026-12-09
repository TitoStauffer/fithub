-- Catálogo do exercises-dataset (DEV-0207, ADR-018).
--
-- 1. O item importado pode guardar, no lugar do link https, o caminho do GIF no bucket público das mídias de
--    exercício, servido no mesmo domínio: /fithub-exercise-media/<uuid>.gif. Exercício próprio continua só com https.
-- 2. O wger é aposentado: os exercícios importados dele que não estão em ficha são arquivados. O catálogo importado
--    passa a poder ser arquivado; o catálogo sem origem, não. O nome da constraint fica o da V6.

alter table exercise
    drop constraint ck_exercise_media_https,
    add constraint ck_exercise_media_https check (
        media_url is null
        or media_url like 'https://%'
        or (external_source is not null
            and media_url ~ '^/fithub-exercise-media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.gif$')),
    drop constraint ck_exercise_archived_own,
    add constraint ck_exercise_archived_own check (archived_at is null or kind = 'OWN' or external_source is not null);

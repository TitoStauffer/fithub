-- Migration inicial do health-service (DEV-0315). Marca o início do histórico do Flyway do serviço; as tabelas dos
-- totais diários, dos aceites e das projeções chegam nas DEV-0316 a DEV-0318 (ADR-019). As tabelas técnicas (outbox
-- e eventos processados) vêm da java-commons, com histórico próprio.
select 1;

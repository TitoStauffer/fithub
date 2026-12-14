-- DEV-0359: o client-service passa a consumir o AssinaturaAlterada (o fim do período pago do profissional, para a
-- lista do admin). Apagar os limites já publicados faz a subida do serviço republicar o evento de todos os
-- profissionais uma vez (RepublishPlanLimits, DEV-0230), para a fila nova receber quem já existe. Training e nutrition
-- recebem de novo os mesmos valores, com um occurredAt mais novo, e a projeção deles não muda de estado.
delete from plan_catalog_state;

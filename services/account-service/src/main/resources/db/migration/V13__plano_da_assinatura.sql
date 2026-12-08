-- Troca de plano (DEV-0300, PRD seção 9.2): o plano que a assinatura do Asaas paga passa a ficar nela, porque a troca
-- muda o plano sem trocar de checkout. As assinaturas que já existem pagam o plano do checkout que as gerou.
alter table payment_subscription add column plan varchar(20);
update payment_subscription s set plan = c.plan from payment_checkout c where c.id = s.checkout_id;
alter table payment_subscription
    alter column plan set not null,
    add constraint ck_payment_subscription_plan check (plan in ('PROFESSIONAL', 'UNLIMITED'));

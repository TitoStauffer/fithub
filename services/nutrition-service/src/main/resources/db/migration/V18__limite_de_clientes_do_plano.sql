-- Limite de clientes ativos do plano do profissional (DEV-0246, DEV-0230): o AssinaturaAlterada passou a levar o
-- limite do plano pago até o paid_until e o do Início depois. Nulo é sem limite; evento antigo, sem os campos, mantém
-- o comportamento do valid_until e do active.
alter table professional_subscription
    add column paid_until timestamptz,
    add column max_active_clients integer,
    add column free_max_active_clients integer,
    add constraint ck_professional_subscription_limits
        check (max_active_clients >= 0 and free_max_active_clients >= 0);

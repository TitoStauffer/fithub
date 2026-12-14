-- DEV-0359: o fim do período pago do profissional, do AssinaturaAlterada (account.subscription-changed.v1, DEV-0230),
-- para a lista do admin filtrar e ordenar pelo plano pago junto com o ativo, sem chamar o account-service (DEV-0354,
-- ADR-021). Só o paidUntil: limites, plano, preço e pagamentos ficam no account-service. Nulo: sem período pago (o
-- Início). Vale o evento mais novo (occurredAt). Sem chave estrangeira: no cadastro, o AssinaturaAlterada sai antes do
-- ProfissionalCadastrado, por outra fila. Sai na exclusão da conta que não tem cadastro de profissional; a que tem fica
-- com o lado profissional, como o resto do cadastro (ADR-012).
create table professional_paid_plan (
    professional_id uuid primary key,
    paid_until timestamptz,
    occurred_at timestamptz not null
);

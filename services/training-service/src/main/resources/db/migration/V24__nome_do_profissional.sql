-- Projeção do ProfissionalCadastrado do account-service (DEV-0212): o nome de exibição de quem publicou a ficha, para
-- o cartão da tela Hoje do aluno, sem chamada síncrona. O nome não muda depois do cadastro; o evento mais novo por
-- occurred_at vence. A exclusão da conta (ContaExcluida) apaga a linha.
create table professional (
    professional_id uuid primary key,
    name varchar(200) not null,
    occurred_at timestamptz not null
);

# Aprendizados — produto

PRD, regras de negócio e backlog (`docs/00-oficial/PRD.md` e `docs/00-oficial/BACKLOG.md`).

## regra-nova-conferida-contra-o-documento

**Regra:** ao escrever uma regra nova no PRD (FR, BR ou tabela), confira-a contra as regras, as tabelas e as jornadas
que já existem no documento, inclusive as que o mesmo PR acrescenta. Regra geral ("nunca limita o acesso") e tabela
de detalhe ("últimos 90 dias") que se contradizem deixam a tarefa de implementação escolher uma leitura sozinha. Antes
do PR, procure no PRD as palavras-chave de cada regra nova (acesso, histórico, limite, prazo) e leia cada trecho que
aparecer.

### Ocorrências

- **Revisão:** Code Review do PR #441, no SHA `eea6588` (MEDIUM: CHANGES_REQUESTED) — DEV-0223 (#425) · **PR:** #441
  - **Impacto:** a tabela do grátis x pago limitava o "histórico e gráficos" a 90 dias, mas o FR-62 e a BR-16, do mesmo
    PR, diziam que o plano nunca limita o acesso ao que é do cliente, como a BR-06 e o GOAL-05. A DEV-0234 implementaria
    uma das leituras sem saber qual vale, num tema de acesso do titular aos próprios dados (LGPD).
  - **Correção:** a tabela separa os gráficos e as análises (90 dias no grátis) da lista dos registros (completa em
    qualquer plano), e o FR-62 e a BR-16 dizem o mesmo.
  - **Prevenção:** reler, antes do PR, cada trecho do PRD que trata do mesmo assunto da regra nova. Na primeira rodada
    do mesmo PR, o FR-64 já tinha divergido do BR-05 pelo mesmo motivo.
- **Revisão:** Code Review do PR #552, no SHA `4dcf03e` (MEDIUM: CHANGES_REQUESTED) — DEV-0291 (#550) · **PR:** #552
  - **Impacto:** a evolução com o histórico compartilhado passou a trazer as sessões da ficha própria, conforme a
    decisão do Tito de 01/12/2026. O PRD (FR-34, QUESTÃO-03) e o `estado-atual.md` ainda diziam que a ficha própria é
    invisível ao personal, e a decisão só estava citada no PR. A revisão não teve como confirmá-la.
  - **Correção:** o FR-65, o FR-34, a QUESTÃO-03, a linha da DEV-0069 e o comentário da V23 registram a decisão.
  - **Prevenção:** uma decisão do Tito que muda uma regra escrita entra no PRD no mesmo PR que a implementa. Antes do
    PR, procure no PRD e no `estado-atual.md` o que a mudança contradiz (aqui, "invisível ao personal").
- **Revisão:** Code Review do PR #563, no SHA `2577a00` (MEDIUM: CHANGES_REQUESTED) — DEV-0212 (#400) · **PR:** #563
  - **Impacto:** a projeção nova do nome do profissional passou a ser apagada no `ContaExcluida`. O ADR-012 e o
    `estado-atual.md` dizem que, na exclusão do lado cliente, o lado profissional da mesma conta fica. Os alunos desse
    profissional perderiam o "com <nome>" para sempre, porque o `ProfissionalCadastrado` só sai no cadastro.
  - **Correção:** a exclusão não toca a projeção `professional`. O `AccountDeletionConsumerTest` confere que a linha da
    mesma conta continua depois do `ContaExcluida`.
  - **Prevenção:** dado novo que guarda o id de uma conta entra na exclusão só depois de conferir no ADR-012 de qual
    lado da conta ele é. `ContaExcluida` é a exclusão do lado cliente, não da conta inteira.
- **Revisão:** Code Review do PR #565, no SHA `ee6973d` (MEDIUM: CHANGES_REQUESTED) — DEV-0294 (#564) · **PR:** #565
  - **Impacto:** o §5 novo dos Termos de uso dizia que o plano Início exige o registro conferido, e o §3, que o PR não
    tocou, continuava dizendo que o FitHub não confere o registro. A política nomeava a Hostinger e o servidor no Brasil
    como operador sem que nenhum documento oficial registrasse a escolha. As duas coisas iriam para a pessoa usuária.
  - **Correção:** o §3 dos Termos e a linha do registro na política descrevem a conferência (DEV-0231); a hospedagem
    entrou no ENGENHARIA §7; a política cita a v4 do termo de consentimento.
  - **Prevenção:** vale para os textos legais como para o PRD: ao mudar uma seção, ler o documento inteiro procurando o
    mesmo assunto (aqui, "registro" e "conselho"). Um fato novo num texto público (operador, local dos dados) é
    registrado antes na fonte oficial.
- **Revisão:** Code Review do PR #576, no SHA `c8c4345` (MEDIUM: CHANGES_REQUESTED; dois LOW) — DEV-0238 (#440) · **PR:** #576
  - **Impacto:** a exceção nova (as fotos de quem está no grátis e sem entrar há 6 meses saem) entrou no FR-62 e no
    ADR-012, mas a BR-16 ("nunca o acesso nem a exportação do que já é dele"), a tabela do grátis da seção 9.2 ("fotos:
    todo o histórico, sempre") e os termos de uso continuavam prometendo o contrário. A implementação teria de escolher
    qual leitura vale, num tema de acesso do titular aos próprios dados.
  - **Correção:** a BR-16, a BR-06, a jornada 8.4, as duas linhas da tabela e o §5 dos termos (v3) citam a exceção; o
    README legal mostra a v3 dos dois textos; a DEV-0297, de tamanho G, virou três issues M (DEV-0297 a DEV-0299).
  - **Prevenção:** regra que cria uma exceção procura as promessas absolutas sobre o mesmo dado ("sempre", "nunca",
    "todo o histórico", "qualquer plano") no PRD e nos textos legais antes do PR; cada uma ganha a exceção ou a razão de
    não precisar.
- **Revisão:** Code Review do PR #589, no SHA `3a07563` (MEDIUM: CHANGES_REQUESTED) — DEV-0302 (#581) · **PR:** #589
  - **Impacto:** o Plus criou uma assinatura recorrente no Asaas e quatro tabelas com o id do cliente, mas o consumo do
    `ContaExcluida` no account-service só apagava o login. Quem excluísse a conta com o Plus vivo continuaria cobrado
    todo mês, sem login para cancelar, e as linhas ficariam para sempre, contra o item 1 do ADR-012.
  - **Correção:** o `RemoveDeletedLogin` cancela no Asaas a assinatura viva e apaga o Plus do cliente, também quando o
    login fica e na reaplicação depois de uma restauração; o cancelamento tolera o 404 da reentrega. Testes em
    `ClientPlusTest` e `AsaasPaymentGatewayTest`, mutantes em `mutations/DEV-0302.json`, ADR-012, ADR-015 e a
    política de privacidade v4.
  - **Prevenção:** a regra acima vale também para tabela nova no account-service, e não só nos serviços de dados do
    cliente. Antes do PR, procurar `client_id` (ou o `sub`) na migration nova e conferir que cada tabela está no item
    1 do ADR-012 com o consumo do `ContaExcluida` que a apaga. Cobrança recorrente num serviço externo é cancelada
    lá também.
- **Revisão:** Code Review do PR #638, no SHA `bdfc52b` (MEDIUM: CHANGES_REQUESTED) — DEV-0314 (#608) · **PR:** #638
  - **Impacto:** a BR-18 nova apagava os totais de saúde depois de 13 meses, mas a BR-16 ainda dizia "a única
    exceção são as fotos", o FR-62 também, e a BR-06 prometia "todo o histórico". O ADR-012, fonte da retenção, não
    citava o health-service. Quem escrevesse a DEV-0318 ou a política de privacidade teria de escolher uma leitura.
  - **Correção:** a BR-16, o FR-62 e a BR-06 citam a exceção da BR-18; o ADR-012 ganhou o health-service no item 1 e a
    guarda de saúde no item 8, apontando para o ADR-019.
  - **Prevenção:** regra nova de guarda ou exclusão procura no PRD e no ADR-012 as palavras "única exceção",
    "exceção", "todo o histórico" e "sempre", e atualiza cada uma no mesmo PR. ADR novo que decide retenção deixa
    uma nota no ADR-012, que continua sendo o índice de toda retenção.
- **Revisão:** Code Review do PR #688, no SHA `e625b2b` (MEDIUM) — DEV-0355 (#686) · **PR:** #688
  - **Impacto:** a landing prometia, na pergunta sobre o fim do acompanhamento, que o cliente "continua com todo o
    histórico" e, no plano grátis, que "tudo o que você registrou continua visível e exportável", sem a exceção das
    fotos de quem está no grátis e fica 6 meses sem entrar (BR-06, BR-16, termos v3 §5, política v5 §6). Um texto
    público de venda contradizia os termos que a pessoa aceita no cadastro.
  - **Correção:** as duas frases citam a exceção das fotos, com o aviso por e-mail 30 dias antes; a abertura da seção
    do cliente deixou o "sempre". As outras frases absolutas da página (o "tudo do Plus" do acompanhado, o "sem
    limite" do Plus e o "nunca vendemos") foram conferidas e batem com os termos §5, a tabela de planos do PRD e a
    política §4. Um teste da `HomePage` fixa a exceção e recusa as promessas antigas.
  - **Prevenção:** a regra vale também para texto de marketing (landing, lojas, e-mail): antes do PR, procurar
    "sempre", "todo", "tudo", "nunca" e "qualquer" no texto novo e conferir cada promessa contra o PRD, os termos e a
    política; a que tem exceção cita a exceção ou perde o absoluto.
- **Revisão:** Code Review do PR #711, no SHA `c6c29f5` (MEDIUM: CHANGES_REQUESTED) — DEV-0334 (#628) · **PR:** #711
  - **Impacto:** a `account_block` nova guarda o motivo do bloqueio sobre o titular, mas o ADR-021, item 13, e o
    ADR-012, índice de toda retenção, não diziam quanto tempo ele fica, se sai na exclusão nem por que não é exportado;
    a decisão estava só no corpo do PR.
  - **Correção:** o ADR-021, item 13, registra a guarda (o motivo só existe com a conta bloqueada, sai com o login no
    `ContaExcluida`, fica com o login da conta que também é de profissional, não é exportado e por quê) e o ADR-012,
    item 1, a exclusão no account-service.
  - **Prevenção:** tabela nova com texto livre sobre uma pessoa, mesmo escrito pelo admin, entra no ADR-012 no mesmo PR,
    com o lado da conta conferido (`ContaExcluida` é a exclusão do lado cliente).

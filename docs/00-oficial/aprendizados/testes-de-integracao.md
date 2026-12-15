# Aprendizados — testes de integração (Testcontainers)

Postgres e RabbitMQ reais nos testes dos serviços, com o contexto do Spring em cache entre as classes.

## pool-de-conexoes-por-contexto

**Regra:** cada combinação diferente de configuração de teste (por exemplo, um `@TestConfiguration` próprio por
classe) sobe outro contexto do Spring, e cada contexto mantém o próprio pool de conexões aberto enquanto fica em
cache. Com o pool padrão (10), poucos contextos já estouram o `max_connections` do Postgres do Testcontainers, e a
classe que sobe por último falha com `FATAL: sorry, too many clients already`, sem relação com o que ela testa. Nos
testes, o pool fica pequeno (`spring.datasource.hikari.maximum-pool-size: 3` em
`src/test/resources/config/application.yml`, que soma à configuração principal em vez de substituí-la).

### Ocorrências

- **Origem:** validação local da DEV-0065 (#57), em 24/11/2026: com a 11ª classe de integração do training-service,
  o `PlanAlertsApiTest` (sem mudança) passou a falhar ao subir o contexto · **PR:** o da DEV-0065
  - **Impacto:** suíte vermelha por falta de conexão, apontando para uma classe que não mudou; o mesmo vai acontecer
    nos outros serviços conforme os testes crescerem.
  - **Correção:** pool de 3 conexões por contexto nos testes do training-service.
  - **Prevenção:** ao criar testes de integração num serviço, conferir se ele já tem o `config/application.yml` de
    teste com o pool pequeno; preferir reaproveitar a mesma configuração de token entre as classes, para o contexto
    ser um só.
- **Bug de validação:** CI do PR #592 (DEV-0305), em 08/12/2026 · **PR:** #592
  - **Impacto:** o `ReapplyDeletionsTest` (sem mudança) falhou ao subir o contexto com `too many clients already`:
    o `@MockitoSpyBean` do `ClientPaidPlusConsumerTest` novo, usado só para conferir que o evento fora do contrato
    não chegava ao caso de uso, criou mais um contexto em cache no client-service.
  - **Correção:** o teste de integração ficou sem o spy (confere só a fila de mensagens mortas e o banco) e as guardas
    do listener foram para o `ClientPlusChangedListenerGuardsTest`, unitário, sem banco nem broker.
  - **Prevenção:** `@MockitoBean` e `@MockitoSpyBean` mudam a chave do contexto como um `@Import` próprio; para
    provar que uma guarda de listener barra a mensagem, preferir o teste unitário do listener com as dependências
    nulas, que é o padrão do `ProfessionalRegistrationReviewedListenerGuardsTest`.
- **Bug de validação:** verify local da DEV-0330 (PR #693), em 14/12/2026 — DEV-0358 (#694) · **PR:** #696
  - **Impacto:** o account-service não tinha a configuração de pool dos testes, e o client-service também não. Com
    o `AdminAccountBillingTest` novo, o account passou a 9 contextos de 10 conexões, e o `SubscriptionPaymentTest`
    (sem mudança) falhou com `too many clients already` em 48 testes.
  - **Correção:** na DEV-0330, o teste novo reaproveitou o contexto do `AdminMetricsTest`; na DEV-0358, account e
    client ganharam o `src/test/resources/config/application.yml` com o pool de 3, como os outros três serviços.
  - **Prevenção:** todo serviço com banco nasce com essa configuração de teste; ao criar serviço novo, conferir que
    ela existe antes da primeira classe de integração.

## teste-de-tela-espera-a-tela-de-destino

**Regra:** quando uma ação muda de rota (salvar e ir para o endereço do registro, por exemplo), o teste de tela
espera a tela de destino terminar de carregar antes de interagir. O sinal é algo que só a tela nova faz: um pedido
que só ela dispara, seguido de `findBy` no elemento dela. Achar um elemento que existe nas duas telas (um alerta,
um aviso) não prova que a navegação terminou, e um `getBy` logo depois disputa a ordem das microtarefas com a
navegação: passa na máquina rápida e falha no runner do CI.

### Ocorrências

- **Bug de validação:** CI do merge da DEV-0067 (330e901) e dos PRs #251 e #261 — DEV-0157 (#252) · **PR:** a
  correção da DEV-0157
  - **Impacto:** o teste "cria o rascunho com exercício do catálogo, mostra o alerta e publica com confirmação"
    (`apps/web/src/features/plans/plans.test.tsx`) falhou ao menos 5 vezes no job Apps. O DOM mostrava só
    "Carregando a ficha…", e o CI dos PRs que rodam o Apps travava sem relação com a mudança.
  - **Correção:** o teste espera o `GET /exercises/{id}`, que só a tela da ficha dispara, e acha o botão
    "Publicar" com `findByRole`.
  - **Prevenção:** a regra acima. A ordem não deu para fixar no mock, porque a disputa é entre microtarefas, então
    a prova é a manual: 20 rodadas seguidas verdes e a leitura do DOM da falha no CI.

## data-de-teste-relativa-ao-relogio-do-codigo

**Regra:** quando o código testado lê o relógio real (um expurgo por prazo, um agendador), a data semeada no teste
é relativa a `Instant.now()`, nunca uma data absoluta. Para comparar com o que volta do banco, trunque para
microssegundos, a precisão do `timestamptz`. Data absoluta só com um relógio fixo injetado no contexto do teste.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #316, no SHA `cca507b` (MEDIUM) — DEV-0172 (#313) · **PR:** #316
  - **Impacto:** o `ReapplyDeletionsTest` do client-service semeava a exclusão em 20/11/2026. O expurgo de 30 dias
    roda com o relógio real antes de reaplicar, então a partir de 20/12/2026 o teste quebraria sozinho e travaria o
    Java Services de todo PR.
  - **Correção:** a data passou a ser `Instant.now().minus(1, DAYS).truncatedTo(MICROS)`, como no training e no
    nutrition.
  - **Prevenção:** esta regra.
- **Revisão:** Code Review APPROVED do PR #348, no SHA `9ffef79` (LOW) — DEV-0165 (#297) · **PR:** #348
  - **Impacto:** o `ClientEventsConsumerTest` do training e do nutrition semeava a lista `deleted_account` e os eventos
    em 23/11/2026. O expurgo da lista roda na subida do contexto e a cada 6 h, numa thread própria; a partir de
    23/12/2026, uma rodada no meio do teste apagaria a linha e faria o teste falhar às vezes.
  - **Correção:** os instantes do teste (exclusão e eventos) são relativos a `Instant.now().truncatedTo(MICROS)`.
  - **Prevenção:** vale também para o instante dentro do payload de evento, não só para a linha semeada no banco.
- **Revisão:** Code Review do PR #360, no SHA `7ee8d92` (MEDIUM) — DEV-0182 (#332) · **PR:** #360
  - **Impacto:** os testes do estorno confirmavam a cobrança com vencimento fixo em 10/12/2026, e o estorno compara com
    o relógio real. A partir de 11/01/2027, o período pago já teria terminado: o teste do evento quebraria o Java
    Services de todo PR, e o do chargeback passaria até sem o tratamento, deixando dois mutantes sem prova.
  - **Correção:** os vencimentos passaram a ser relativos a `LocalDate.now(ZONE)`, e o período esperado sai deles.
  - **Prevenção:** a regra vale para data de negócio (vencimento, validade), não só para instante: se o código compara
    com o agora, a data do teste é relativa ao agora.
- **Revisão:** Code Review do PR #494, no SHA `e7d18c5` (LOW) — DEV-0234 (#436) · **PR:** #494
  - **Impacto:** o `ClientEntitlementConsumerTest` do training semeava a exclusão em 01/12/2026. O expurgo de
    `deleted_account` roda com o relógio real; a partir de 31/12/2026, uma rodada no meio do teste deixaria o segundo
    evento ser gravado e faria o teste falhar às vezes.
  - **Correção:** a exclusão e os eventos do teste são relativos a `Instant.now().truncatedTo(MICROS)`.
  - **Prevenção:** teste novo que chama `accountDeleted` usa o mesmo molde do `ClientEventsConsumerTest`, com instantes
    relativos, mesmo quando os outros testes da classe usam datas fixas que nada expurga.
- **Revisão:** Code Review do PR #606, no SHA `6d62d13` (LOW) — DEV-0310 (#599) · **PR:** #606
  - **Impacto:** `theMealPhotosProjectionKeepsTheNewestStateAndDoesNotReviveADeletedAccount`, do client-service, semeava a
    exclusão em 01/11/2026, já com mais de 30 dias: o expurgo de `deleted_account`, com o relógio real, podia rodar no
    meio do teste, e os mutantes M7 e M8 dependiam dele.
  - **Correção:** os instantes do teste são relativos a `Instant.now().truncatedTo(MICROS)`.
  - **Prevenção:** terceira ocorrência com `deleted_account`: teste que semeia a lista de exclusão nunca usa data fixa.

## teste-nao-apaga-dado-do-banco-compartilhado

**Regra:** as classes de teste de um serviço dividem o mesmo banco (Testcontainers reaproveitado entre os contextos).
Um teste não apaga as linhas de uma tabela inteira para começar do zero: isso tira o dado que outra classe gravou e
quebra o que ela confere depois. Para contagens e agregados, o teste mede o acréscimo sobre o banco: lê antes, grava
os próprios dados com ids novos e lê de novo.

### Ocorrências

- **Validação local:** build completo da DEV-0113 (#105), antes do PR · **PR:** o da DEV-0113
  - **Impacto:** o `SubscriptionMetricsTest` apagava todos os profissionais. Os eventos de cadastro gravados no outbox
    por outra classe ficaram órfãos, e o `ProfessionalRegistrationTest.aRolledBackRegistrationLeavesNeitherTheRegistrationNorTheEvent`,
    que conta evento órfão do último minuto, falhou.
  - **Correção:** o teste das métricas confere o acréscimo, sem apagar nada, como os das outras métricas.
  - **Prevenção:** esta regra.

## cada-condicao-da-consulta-tem-mutante

**Regra:** numa consulta que define uma regra (métrica, filtro de acesso, expurgo), cada condição do `where` e do
`having` é uma guarda: a janela de tempo, o estado, o tipo e o "sem outro vínculo ativo". Antes do PR, liste as
condições de cada consulta e declare um mutante para cada uma no manifesto da tarefa, mesmo quando o teste já tem o
caso de limite. Sem o mutante, o PR não prova que o teste pega a condição.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #326, no SHA `0a97e3e` (MEDIUM) — DEV-0113 (#105) · **PR:** #326
  - **Impacto:** sete condições das métricas tinham teste, mas não tinham mutante. Eram a recusa de nome fora de
    `fithub.*`, o estado expirado, o "sem vínculo ativo" nos dois serviços, o dia do fim do vínculo na nutrição e as
    janelas de 30 dias. O critério de aceitação afirmava uma cobertura que não estava provada.
  - **Correção:** mutantes M11 a M18 de `mutations/DEV-0113.json`.
  - **Prevenção:** esta regra.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #326, no SHA `6ac1ced` (2 MEDIUM) — DEV-0113 (#105) · **PR:** #326
  - **Impacto:** a correção da rodada anterior cobriu só as condições apontadas. Sobraram condições sem teste:
    - o vínculo ativo nos vinculados da nutrição;
    - a janela do uso depois do vínculo na nutrição;
    - a janela de "profissionais que publicaram".

    Sobraram também condições com teste, mas sem mutante: o estado ativo, o tipo e o status nos dois lados.
  - **Correção:**
    - uma varredura de todas as condições de todas as consultas: 33 condições, cada uma com caso de teste e mutante
      (M19 a M30 nesta rodada);
    - a condição que nenhum teste consegue provar saiu, com o motivo no código: o autor em "profissionais que
      publicaram" do treino, que o `count(distinct)` de um id nulo já exclui.
  - **Prevenção:** a varredura é da consulta inteira, não do achado. Faça uma tabela condição, caso de teste e mutante
    antes de pedir revisão.
- **Revisão:** Code Review do PR #482, no SHA `818edcd` (MEDIUM) — DEV-0247 (#459) · **PR:** #482
  - **Impacto:** a condição do Início na métrica, `not coalesce(s.paid_until > :now, false)`, tinha só o mutante que
    troca a condição inteira; tirar só o `coalesce` (o termo que conta quem nunca pagou) não estava provado.
  - **Correção:** mutante M10 de `mutations/DEV-0247.json`.
  - **Prevenção:** `coalesce`, `is null` e `is distinct from` também são termos: um mutante para cada um.
- **Revisão:** Code Review do PR #461, no SHA `0da99f3` (MEDIUM) — DEV-0246 (#458) · **PR:** #461
  - **Impacto:** a CHECK `max_active_clients >= 0 and free_max_active_clients >= 0` e o ternário
    `paidUntil != null && now.isBefore(paidUntil) ? ... : ...` tinham mutante só para a guarda inteira (apagar a CHECK,
    trocar o ternário). Tirar um termo só não estava provado, embora os testes o derrubassem.
  - **Correção:** mutantes M18 a M23 de `mutations/DEV-0246.json`, nos dois serviços: um por termo da CHECK e um sem o
    `paidUntil != null`.
  - **Prevenção:** guarda composta (`and`, `&&`, `||`, CHECK com mais de uma coluna) tem um mutante que apaga a guarda
    inteira e um mutante por termo.
- **Revisão:** Code Review do PR #452, no SHA `d74c3eb` (MEDIUM) — DEV-0240 (#445) · **PR:** #452
  - **Impacto:** no upsert da renovação na projeção de vínculos (training e nutrition), o `where` tinha duas condições
    (`follow_up_at is null` ou evento mais novo) e o mutante apagava o `where` inteiro, que a renovação mais antiga
    derrubava. A primeira condição sozinha não tinha caso: sem ela, um vínculo projetado sem data nunca receberia a data
    pela renovação e ficaria com acesso sem prazo (BR-05). O `coalesce` do `activated_at` também não tinha mutante.
  - **Correção:** `aRenewalGivesTheDateToALinkProjectedWithoutIt` nos dois serviços e mutantes de cada condição do
    `where` e do `coalesce` (M35 a M40 de `mutations/DEV-0240.json`).
  - **Prevenção:** mutante que apaga uma expressão com `or` ou `and` não prova cada termo. Na tabela, uma linha por
    termo, com o caso que só ele recusa; o "nulo de antes da mudança" é um caso por si.
- **Revisão:** Code Review do PR #495, no SHA `b1f0233` (MEDIUM) — DEV-0256 (#470) · **PR:** #495
  - **Impacto:** o `followedByPersonal` do training tinha mutante para o estado e para a data do acompanhamento, mas não
    para o `client_id = :clientId`. Sem ele, o personal de um aluno travaria a ficha de todos; o teste só pegaria isso
    se outro teste tivesse gravado antes um vínculo ativo no banco compartilhado.
  - **Correção:** `anotherClientsPersonalDoesNotLockTheOwnPlan` grava o vínculo de outro aluno no próprio teste;
    mutante M11 de `mutations/DEV-0256.json`, rodando só esse teste.
  - **Prevenção:** o filtro pelo dono (`client_id`, `professional_id`) também é termo. O caso que o prova grava, no
    próprio teste, a linha de outra pessoa que passaria sem ele; não conta com dado deixado por outro teste.
- **Revisão:** Code Review do PR #552, no SHA `4dcf03e` (MEDIUM e LOW) — DEV-0291 (#550) · **PR:** #552
  - **Impacto:** em `TrainingProgress.ofClient`, o filtro que prende o início do vínculo ao período pedido não tinha
    caso nem mutante: nenhum teste tinha um vínculo não compartilhado mais antigo que o período. Os filtros
    `professional_id`, `status` e acompanhamento da consulta `historyStart` também não tinham mutante.
  - **Correção:** `withoutTheSharedHistoryALinkOlderThanThePeriodStillRespectsThePeriod` e os mutantes M10 a M13 de
    `mutations/DEV-0291.json`.
  - **Prevenção:** a regra vale também para o filtro em Java (`.filter` de um `Optional` ou de uma lista) que
    combina a consulta com o período pedido. Na tabela, o caso "o limite novo cai fora do período" é uma linha.
- **Revisão:** Code Review do PR #584, no SHA `f1f3487` (MEDIUM) — DEV-0232 (#434) · **PR:** #584
  - **Impacto:** a guarda `request == null || request.plan() == null` do `CheckoutController` tinha mutante para a
    expressão inteira e para o segundo termo, mas não para o `request == null`. Sem ele, o POST sem corpo, que a web
    atual manda, daria 500.
  - **Correção:** mutante M14 de `mutations/DEV-0232.json`, que tira o primeiro termo e cai no
    `aCheckoutWithoutPlanSellsTheUnlimited`.
  - **Prevenção:** a regra vale para o padrão de corpo opcional em Java: "sem corpo" e "corpo sem o campo" são dois
    termos, cada um com o seu mutante.
- **Revisão:** Code Review do PR #585, no SHA `b38c1b9` (MEDIUM) — DEV-0300 (#579) · **PR:** #585
  - **Impacto:** o filtro pelo dono de dois `UPDATE` novos (`payment_subscription` pelo `id` e `subscription` pelo
    `professional_id`) não tinha caso nem mutante. Sem eles, a troca de plano de uma conta regravaria o plano de todas,
    e a cobrança seguinte de cada uma estenderia o período no plano errado. O manifesto cobriu o dono só na leitura.
  - **Correção:** `aPlanChangeOnlyTouchesTheOwnSubscriptions` grava a assinatura de outra conta no próprio teste e
    confere que ela não muda; mutantes M23 e M24 de `mutations/DEV-0300.json`.
  - **Prevenção:** o filtro pelo dono vale para escrita como para leitura: cada `UPDATE` e `DELETE` novo entra na
    tabela de mutantes com o caso da outra conta.
- **Revisão:** Code Review do PR #597, no SHA `d1558a9` (MEDIUM) — DEV-0298 (#577) · **PR:** #597
  - **Impacto:** o `DELETE` das fotos de evolução e o `UPDATE` da marca nas avaliações, irreversíveis e sobre dado
    sensível, filtravam pelo cliente sem caso nem mutante; o mesmo nas leituras `noticesOf` e `lockLastAccess`. Sem o
    filtro, uma rodada do expurgo apagaria as fotos de todos os clientes. Os testes só apagavam um cliente por vez.
  - **Correção:** `theErasureAndTheReadsTouchOnlyThatClient` grava no próprio teste outro cliente com foto e aviso e
    confere que nada dele sai nem aparece na exportação do primeiro; mutantes M21 a M24 de `mutations/DEV-0298.json`.
  - **Prevenção:** segunda ocorrência em uma semana. Ao escrever o manifesto, percorrer cada `client_id = :client`
    das consultas novas, inclusive as de escrita em lote de um job, e dar a cada um o caso do outro cliente.
- **Revisão:** Code Review do PR #597, no SHA `8916bee` (MEDIUM) — DEV-0298 (#577) · **PR:** #597
  - **Impacto:** nas listas do job (`noticesDue`, `erasuresDue`), o cursor da paginação, o `exists` da exclusão e cada
    termo do filtro da reserva não tinham caso nem mutante próprio: o M4 apagava a expressão inteira. Sem o cursor, 100
    clientes pulados deixariam a rodada presa num laço, sem aviso, sem exclusão e sem log.
  - **Correção:** `theListsMoveFromTheCursorAndLeaveOutWhatIsNotDue` chama o repositório com o cursor, a reserva
    recente, o aviso enviado e o cliente já sem foto; casos com repositório e e-mail falsos para a reserva tomada, a falha
    inesperada do envio e a exclusão sem foto; mutantes M28 a M36 de `mutations/DEV-0298.json`.
  - **Prevenção:** em job paginado, o cursor (`id > :after`) é uma condição da consulta como as outras, e cada termo de
    um `or`/`and` recebe o seu mutante, não só a expressão inteira.

- **Revisão:** Code Review do PR #629, no SHA `fcab236` (MEDIUM) — DEV-0206 (#390) · **PR:** #629
  - **Impacto:** a comparação das access keys do training (`!= client && != nutrition`, no `start.sh` do SeaweedFS)
    tinha só o mutante que apagava a guarda inteira, e a regex local das mídias só o que tirava as aspas. Sem o termo do
    nutrition, o training poderia se autenticar como nutrition-service e ler as fotos do prato.
  - **Correção:** mutantes M12 a M14 de `mutations/DEV-0206.json`, um por termo e um que afrouxa a regex.
  - **Prevenção:** a regra vale também para script e configuração de infraestrutura: cada termo de um `&&`/`||` de
    guarda e cada regex de rota têm o próprio mutante, além do que apaga a linha.
- **Revisão:** Code Review do PR #640, no SHA `f7ccb6e` (MEDIUM) — DEV-0316 (#610) · **PR:** #640
  - **Impacto:** na projeção de vínculos do health-service, o `where` da renovação (`follow_up_at is null` ou evento
    mais novo) tinha só o mutante que trocava a expressão inteira, e nenhum teste renovava um vínculo projetado sem data:
    sem o primeiro termo, esse vínculo nunca ganharia o prazo pela renovação. O termo do nulo no `case` da ativação e os
    dois `coalesce` (`activated_at` e `ended_at`) também não tinham mutante. Era o mesmo achado do PR #452, copiado
    do training e do nutrition sem os mutantes da DEV-0240.
  - **Correção:** `aRenewalGivesTheDateToALinkProjectedWithoutIt` e `aSecondEndingKeepsTheInstantOfTheFirst` no
    `ClientEventsConsumerTest`; o instante da data na ativação passou a ser um `greatest`, para o `case` aparecer uma
    vez só no arquivo e ter mutante próprio; mutantes M42 a M48 de `mutations/DEV-0316.json`.
  - **Prevenção:** ao copiar um upsert de outro serviço, copie também as linhas do manifesto que o provam (aqui, M35 a
    M40 da DEV-0240) e adapte-as; o código copiado sem o manifesto perde a prova junto.
- **Revisão:** Code Review do PR #640, no SHA `26008cf` (MEDIUM) — DEV-0316 (#610) · **PR:** #640
  - **Impacto:** o filtro pelo titular (`client_id = :c`) no `delete` da exclusão e na consulta da lista de contas
    excluídas do health-service não tinha mutante; o M18 trocava o `where` inteiro. Sem o filtro na lista, a exclusão
    de uma conta descartaria os eventos de todos os clientes até aquele instante, e nenhum teste gravava no próprio
    teste a exclusão de outra pessoa. É a ocorrência do PR #495 repetida.
  - **Correção:** `anotherClientsDeletionDoesNotDiscardTheEventsOfThisClient` grava a exclusão de outro cliente,
    com instante depois dos eventos, e confere que os eventos deste são projetados; mutantes M60 (o `delete` sem o
    filtro) e M61 (a lista sem o filtro) de `mutations/DEV-0316.json`.
  - **Prevenção:** lista de bloqueio por id é consulta com dono: o `client_id` tem mutante próprio, e o caso que o
    prova grava a linha de outra pessoa no próprio teste.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #655, no SHA `51f5a3f3` (MEDIUM) — DEV-0325 (#619) · **PR:** #655
  - **Impacto:** as guardas compostas de plano da proteína e da adesão por dia (`dailyMine` e `dailyOfClient`) tinham
    só o mutante que trocava a guarda inteira por `if (false)`; tirar só o `clientPlan.isFree(...)` (o Plus preso à
    semana), só o `!chosen.freePlan()` (a semana do cliente no grátis bloqueada para a nutricionista) ou só o
    `clientId != null` não estava provado. No `left join meal_item_alternative`, nenhum mutante cobria
    `a.item_position = i.position` nem a posição da alternativa escolhida, e o plano dos testes tinha um alimento com
    uma alternativa só: sem o termo do alimento, a troca num alimento puxaria a alternativa de outro da mesma refeição.
  - **Correção:** `onlyTheChosenAlternativeOfTheSwappedItemCounts` (dois alimentos com duas alternativas cada, um dia
    com troca e um sem), `anAccountWithoutAClientIdGetsAnEmptyMonthInsteadOfThePlanLimit` e
    `withoutALinkTheMonthOfAFreeClientIsNotFoundBeforeThePlanLimit` (a ordem 404 antes do 403 do grátis); a condição
    da alternativa escolhida passou a `s.alternative = a.position`, para a linha ser única no arquivo; mutantes M29 a
    M35 de `mutations/DEV-0325.json`.
  - **Prevenção:** na tabela de termos, o `join` conta como o `where`: cada condição do `on` de um `left join` é um
    termo com mutante. O caso que prova o termo do alimento ou da posição tem mais de uma linha candidata no próprio
    teste (dois alimentos, duas alternativas); com uma só, o termo some sem mudar o resultado.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #663, no SHA `7df0349e` (MEDIUM) — DEV-0321 (#615) · **PR:** #663
  - **Impacto:** a regra vale também fora de consulta. No app, o `anyReadGranted` do Health Connect tinha dois termos
    (`accessType === 'read'` e a métrica na lista do E15) e só o primeiro tinha mutante; o `latest.current += 1` do
    pedido, que invalida a leitura começada antes dele, também não tinha, porque o mutante existente só trocava a
    comparação do ticket.
  - **Correção:** mutantes M27 (o `includes` da métrica trocado por `true`) e M28 (o incremento anulado) de
    `mutations/DEV-0321.json`, derrubados pelos testes que já existiam.
  - **Prevenção:** guarda composta em código de tela ou de adaptador (um `&&`, um contador que invalida leitura) lista
    os termos como a consulta lista as condições: um mutante por termo, e por cada lado de um par (o incremento e a
    comparação).
- **Revisão:** Code Review do PR #668 (MEDIUM) — DEV-0322 (#616) · **PR:** #668
  - **Impacto:** guardas compostas do app tinham só o mutante da guarda inteira: a faixa de FC (`>= 20` e `<= 250`),
    o total aceito (finito e não negativo), o `showMarker`, o intervalo de 15 minutos e o `total > 0` da leitura
    tolerante. A varredura achou mais do mesmo: o `!force`, o status 400 da API, o `sub` do token, o marco ausente no
    cofre, o dia e a lista de estágios ou de origens da leitura nativa, e o erro na tela. Três termos eram
    equivalentes (o `at !== undefined` do intervalo, o `total > 0` e o `!syncing` do erro): tirá-los não mudava nada,
    porque `NaN < x` já é falso, toda leitura embrulha todas as métricas e a sincronização que começa limpa o erro.
  - **Correção:** o intervalo virou `due` (`at === undefined || ...`), em que tirar o termo trava a sincronização; o
    `total > 0`, o `!syncing` e o `isFinite` da FC (a faixa já recusa NaN e infinito) saíram, com o motivo no código;
    casos novos para o status 400 de fora da API, o `sub` vazio, o cofre sem marco, o total sem dia, a sessão com
    estágios vazios, o total sem origens e o marco mais novo; mutantes M57 a M81 de `mutations/DEV-0322.json`.
  - **Prevenção:** na tabela de termos, um termo cujo mutante não muda o resultado (comparação com NaN, contador que
    nunca é zero, estado que outro passo já limpa) é sinal de código morto: ou sai, ou a expressão muda de forma
    para o termo decidir algo. O termo que só estreita o tipo para o TypeScript (`current &&`, `start === undefined`)
    fica, e o relatório diz por quê.
- **Revisão:** Code Review do PR #668, rodada 2 (MEDIUM e LOW) — DEV-0322 (#616) · **PR:** #668
  - **Impacto:** as guardas de dado inválido do app de saúde não tinham caso nem mutante: o trecho de sono com o fim
    antes do início (`segment.end > segment.start`) e a atividade com duração negativa (`Math.max(0, seconds)`). Sem
    elas, o dia sairia com minutos negativos e o servidor recusaria o lote inteiro, com os 31 dias junto. Ramos que já
    tinham teste também ficaram sem mutante: os `instanceof` da mensagem de erro, a troca da fase para o envio e a
    unidade da duração do HealthKit. E a leitura vazia mostrava "Sincronizado agora" sem nada enviado.
  - **Correção:** casos do sono invertido, da atividade negativa, da duração em minutos e da leitura vazia (no
    `healthSync` e na tela); o "há N min" só anda quando há dias; mutantes M82 a M88 de `mutations/DEV-0322.json`.
  - **Prevenção:** antes do PR, varrer o diff atrás de `filter`, `Math.max`/`Math.min`, `instanceof` e atribuições de
    estado novos: cada um é uma guarda e entra na tabela de termos com caso e mutante, como as condições do `if`.
- **Revisão:** Code Review do PR #688, no SHA `e625b2b` (MEDIUM) — DEV-0355 (#686) · **PR:** #688
  - **Impacto:** a landing tinha só o mutante da guarda inteira do protocolo (`url.protocol !== 'https:' &&
    url.protocol !== 'http:'`) e nenhum caso aceitando um `http://` informado: tirar o termo do `http:` passaria. O
    `siteUrl === null` do `og:image` não tinha mutante próprio (o M9 cobria só o `canonical`), e o ramo `mailto:` do
    `resolveHref` do Markdown não tinha caso nem mutante.
  - **Correção:** casos novos do `LANDING_WEB_URL` em `http://` e do link `mailto:` no Markdown; mutantes M13 e M14
    (um por termo do `&&`, mantendo o M1), M15 (`og:image`) e M16 (`mailto:`) de `mutations/DEV-0355.json`.
  - **Prevenção:** a tabela de termos vale para código de build e de site estático também: cada lado de um `&&` ou de
    um `||` de regex (`https?:|mailto:`) e cada variável derivada da mesma condição (`pageUrl` e `imageUrl`) ganham
    caso e mutante próprios.
- **Revisão:** Code Review do PR #690, no SHA `bff50604` (MEDIUM) — DEV-0329 (#623) · **PR:** #690
  - **Impacto:** as consultas dos números do admin tinham mutante só para parte das condições. Sem mutante ficaram, no
    client-service, o estado, a data e o tipo dos vínculos ativos (o mesmo `status = 'ACTIVE'` aparecia duas vezes, sem
    âncora única), o `exists` do cadastro no último acesso do profissional e o avanço da data; no account-service, cada
    termo do plano em vigor (`s.paid_until > :now`, `s.plan`), o `not coalesce` do Início (o achado do PR #482
    repetido), o mês de cada contagem mensal e o `join` do Plus nas conversões. O teste não tinha o Profissional
    vencido, o Ilimitado pago, a segunda pessoa no Plus nem o nutricionista registrado, então vários desses mutantes
    sobreviveriam. As janelas de data das consultas mensais eram equivalentes: o laço em Java já descartava o mês fora
    dos 12.
  - **Correção:**
    - os vínculos ativos viraram uma leitura só, com o tipo em `count(*) filter`, para cada condição aparecer uma vez;
    - as janelas mensais saíram, com o motivo no código; o `ended_at is not null` dos cancelamentos entrou no lugar e
      tem mutante (sem ele, o mês nulo derruba a resposta);
    - o `exists` do profissional ficou: sem ele a FK recusa a escrita como falha no log a cada requisição, e o teste
      confere o log;
    - casos novos nos dois `AdminMetricsTest` e mutantes M22 a M47 de `mutations/DEV-0329.json` (M48 a M51 provam a
      evolução da web sem o account-service).
  - **Prevenção:** terceira rodada da mesma regra em métricas (PRs #326, #482 e #690). Antes de abrir o PR, monte a
    tabela condição × caso de teste × mutante de cada consulta nova, termo a termo (`where`, `on` do `join`, `filter`,
    `coalesce`, `exists`, `on conflict ... do update`, a coluna que dá o mês), e confira três coisas em cada linha: a
    âncora é única no arquivo, o caso grava no próprio teste a linha que só aquele termo recusa, e o mutante cai.
    Condição que nenhum caso consegue derrubar (a janela que o Java já aplica) sai ou muda de forma.

## nome-com-precisao-de-segundo-colide-no-runner-rapido

**Regra:** um nome gerado pelo relógio com precisão de segundo (pasta de backup, arquivo, chave) colide quando duas
gerações rodam no mesmo segundo, e um runner rápido faz isso acontecer. O código que grava recusa um nome que já
existe, em vez de gravar por cima. O teste que gera dois nomes seguidos espera o segundo virar, ou fixa o relógio
para provar a recusa. Busca do item novo numa lista nunca sai em silêncio: lista vazia cai num `fail` com mensagem.

### Ocorrências

- **Bug de validação:** CI do job Local Infrastructure, cinco falhas em 27/11/2026 (PRs #337, #341 e três vezes no
  #352) — DEV-0185 (#342) · **PR:** #354
  - **Impacto:** o `backup.test.sh` parava sem mensagem e reprovava PRs sem relação com o backup. O mesmo cenário
    deixava o `backup.sh` gravar por cima de um backup completo: uma falha no meio daria uma pasta `COMPLETE` com dumps
    pela metade.
  - **Correção:** o `backup.sh` recusa a pasta que já existe; o teste espera o segundo virar, a busca do backup novo
    falha com mensagem, e um caso com o `date` fixo prova a recusa.
  - **Prevenção:** esta regra e a prova manual S1 do PR.

## checagem-que-nao-acha-o-que-procura-falha

**Regra:** numa checagem de ponta a ponta, todo passo que extrai algo da resposta para seguir (formulário, link, id,
mensagem) registra falha quando não acha, antes de sair. Um `if (!x) return;` sem `check` desliga em silêncio tudo que
vem depois, e é justamente a atualização da ferramenta testada (outro HTML, outro id) que faz o passo não achar. A
extração não depende de detalhe que não é contrato, como a ordem dos atributos.

### Ocorrências

- **Code Review:** PR #355, SHA `707256d` (MEDIUM) — DEV-0145 (#193) · **PR:** #355
  - **Impacto:** se o Keycloak mudasse o formulário de cadastro, a checagem pulava o redirecionamento para a
    verificação, a conta sem senha e o e-mail com a moldura, e o job `Local Infrastructure` ficava verde.
  - **Correção:** `check` do formulário antes do retorno, e o `action` lido de dentro da tag do formulário, em qualquer
    ordem de atributos.
  - **Prevenção:** esta regra e o controle C3 do PR (o id do formulário trocado faz a checagem falhar).
- **Revisão:** bug de validação, na stack local da DEV-0192 (#373), antes do primeiro commit · **PR:** o da DEV-0192
  - **Impacto:** a checagem dos alertas em `observability.test.sh` contava `"health":"ok"`, mas o Grafana devolve `ok`
    antes da primeira avaliação, com `lastEvaluation` zerada. Com uma regra de sintaxe quebrada, o teste passava.
  - **Correção:** a checagem espera não sobrar avaliação zerada e só então exige as cinco regras `ok`.
  - **Prevenção:** prova manual no PR (a expressão quebrada derrubou o teste e o arquivo foi restaurado). O estado
    inicial de um sistema pode parecer sucesso, então a checagem espera o evento acontecer antes de conferir o resultado.
- **QA:** PR #374, SHA `ab522bf` (INCONCLUSIVE no critério 4) — DEV-0192 (#373) · **PR:** #374
  - **Impacto:** mesmo esperando a avaliação, a checagem só provava que as regras rodam sem erro de consulta. Com
    `noDataState: OK`, uma regra com o rótulo errado (o `log_logger` da `.dlq`, a rota do webhook) fica `ok` para
    sempre e nunca avisa, e o CI continuava verde.
  - **Correção:** o `observability.test.sh` manda um sinal de teste para quatro regras (`.dlq`, erro inesperado,
    webhook do Asaas e 5xx), de um serviço fictício, e exige que cada uma chegue a `firing`.
  - **Prevenção:** prova manual no PR (o rótulo da `.dlq` e a rota do webhook trocados derrubaram o teste, e o arquivo
    foi restaurado). Para uma regra que só fala quando algo dá errado, "rodou sem erro" não é sucesso: a checagem
    provoca o erro e confere o aviso.

- **QA:** PR #570, SHA `e6af62e` (CHANGES_REQUESTED no critério 4; LOW no Code Review) — DEV-0296 (#569) · **PR:** #570
  - **Impacto:** a CLI do [check-test-names.mjs](../../../tools/repo-checks/check-test-names.mjs) falha quando a pasta
    não tem nenhum teste Java, mas essa guarda não tinha teste nem mutante, e a saída com erros não tinha mutante.
    O teste da CLI lia os manifestos reais de `mutations/` contra uma pasta temporária, então saía com 1 mesmo sem
    o nome em português: ele não isolava a guarda que dizia testar.
  - **Correção:** os testes da CLI em [ci-scripts.test.mjs](../../../tools/repo-checks/ci-scripts.test.mjs) rodam com
    uma pasta de manifestos vazia, conferem a saída 1 com a mensagem (nome em português e pasta sem teste) e a saída 0
    no caso aceito; mutantes M8 e M9 de `mutations/DEV-0296.json`.
  - **Prevenção:** a saída de erro de uma CLI de verificação é guarda como as outras: tem teste e mutante. O teste
    controla todas as entradas da CLI, para que só a guarda em teste decida a saída.
  - **Segunda rodada do QA** (SHA `445d4c0`): faltavam a saída 2 da CLI sem pasta e os dois ramos de `isRetired`
    (arquivo ausente e mutante sem `file`/`find`). Correção: testes e mutantes M10 a M12, e, para não deixar outro
    ramo de fora, M13 a M17 (ciclo de vida, filtro de `src/test`, `target`, lista com `+` e curinga `*`).
    Prevenção: antes do PR, cada `if`, `catch` e `return` de decisão do script ganha mutante, não só as regras
    que o critério cita.

## falha-no-meio-acontece-dentro-da-transacao

**Regra:** o teste que prova "falha no meio não deixa estado pela metade" provoca a falha depois do primeiro efeito
da transação, não numa checagem que roda antes dela. Uma recusa antecipada (convite já usado, recusado na leitura)
nunca chega ao efeito que o rollback deveria desfazer, e o teste passa igual sem a transação. Para chegar ao meio, o
teste monta o caso de uso com os beans reais e troca só a dependência que deve falhar (um `Proxy` da interface do
repositório basta). O mutante que tira o efeito da transação (`TransactionOperations.withoutTransaction()`) prova o
teste.

### Ocorrências

- **Revisão:** Code Review do PR #456, no SHA `766124c` (MEDIUM) — DEV-0227 (#429) · **PR:** #456
  - **Impacto:** o critério "falha no meio da troca não deixa o cliente sem vínculo nem com dois" citava um teste em
    que o convite já usado era recusado antes de a transação abrir; o encerramento do vínculo atual nunca rodava.
  - **Correção:** o teste usa um convite válido e um repositório cujo `markAccepted` recusa, depois do encerramento;
    confere o vínculo atual ativo e nenhum `VinculoEncerrado` no outbox. Mutante M8 de `mutations/DEV-0227.json`.
  - **Prevenção:** antes de citar um teste de rollback como evidência, conferir em que linha ele falha e se algum
    efeito da transação já rodou ali.

## ramo-que-so-roda-na-corrida-tem-teste

**Regra:** o ramo que só roda numa corrida (o estado mudou entre o commit de uma ação e a trava da seguinte) é uma
guarda como as outras. O teste não precisa provocar a corrida com threads: grava direto no banco o estado que a corrida
deixaria e chama o passo seguinte, conferindo o efeito. O mutante troca o ramo.

### Ocorrências

- **Revisão:** Code Review do PR #711, no SHA `c6c29f5` (MEDIUM: CHANGES_REQUESTED) — DEV-0334 (#628) · **PR:** #711
  - **Impacto:** na retentativa do bloqueio, o ramo `if (current.blocked())` leva ao Keycloak um bloqueio que chegou
    depois de um desbloqueio pendente. Sem teste nem mutante, trocá-lo por "sempre reativa" deixaria a conta
    `blocked=true` com o login liberado, e a retentativa nunca mais a veria.
  - **Correção:** `aBlockTheKeycloakHasNotSeenIsTakenThereByTheRetry` grava a linha bloqueada com `applied=false`,
    chama `applyPending` e confere o login desativado e as sessões encerradas; mutante M17 de
    `mutations/DEV-0334.json`.
  - **Prevenção:** antes do PR, listar os ramos de cada passo que trava a linha e relê o estado (retentativa,
    reaplicação, consumidor) e conferir que cada um tem um teste que monta o estado no banco.

## ausencia-de-dado-pelo-campo-nao-pelo-texto

**Regra:** para provar que um dado não saiu num payload (altura, registro, dado de saúde), o teste confere as chaves do
JSON e os valores dos campos que podem levar o dado, nunca um trecho curto no texto inteiro. O texto inteiro tem ids
aleatórios (UUID), e um número curto aparece neles por acaso: o teste falha às vezes, sem defeito no código.

### Ocorrências

- **Bug de validação:** CI do PR #496, run `46849962504`, em 02/12/2026 — DEV-0273 (#497) · **PR:** o da DEV-0273 (branch `fix/DEV-0273-teste-do-cliente-atualizado`)
  - **Impacto:** o `ClientUpdatedEventTest` conferia `doesNotContain("165")` no payload do `ClienteAtualizado`, e o
    UUID do cliente (`55d2fcad-37b7-4183-8af2-165949965ce0`) tinha 165. O Java Services reprovou um PR sem relação, e a
    chance era de cerca de 0,7% por rodada em qualquer PR do client-service.
  - **Correção:** o teste confere as chaves exatas do payload e que nenhum valor além do id tem a altura; o mesmo no
    `ProfessionalRegistrationTest` do account-service, com o registro; mutante M1 de `mutations/DEV-0273.json`.
  - **Prevenção:** o `tools/repo-checks/check-fragile-asserts.mjs` roda no CI e reprova todo `doesNotContain` cujo trecho
    cabe num UUID (hexadecimal minúsculo, com os hífens onde os grupos permitem), com mutantes M2 a M9.

## ferramenta-de-dados-tem-teste-no-ci

**Regra:** a ferramenta que confere um arquivo de dados versionado (ids, contagem, campos) tem teste próprio, rodado
no CI e com mutante por condição. O relato do PR de que "a conferência passou localmente" não é evidência, e a
correção manual do arquivo por PR passa ao largo da ferramenta.

### Ocorrências

- **Revisão:** Code Review (MEDIUM, não bloqueante) e QA (CHANGES_REQUESTED) do PR #630, no SHA `d7d3539` — DEV-0313 (#607) · **PR:** #630
  - **Impacto:** as guardas do `merge.cjs` (todo id traduzido, passos iguais ao original, nomes únicos, campos e
    tamanhos) não tinham teste nem rodavam no CI; o critério 3 ficou sem evidência verificável. O QA também achou
    "reverse grip" com três traduções, contra o glossário.
  - **Correção:** `tools/exercises-dataset/merge.test.cjs` no CI, mutantes M8 a M19 de `mutations/DEV-0313.json`, e a
    regra da rosca inversa no glossário, com os nomes alinhados.
  - **Prevenção:** ao versionar dados gerados por ferramenta, o teste da ferramenta entra no mesmo PR; e, depois de
    traduzir em lotes paralelos, varra os termos do glossário que mudam de sentido conforme o movimento.

## mutante-equivalente-no-armazenamento-de-teste

**Regra:** o mutante troca o valor por um que o armazenamento do teste guarda como está. O SeaweedFS trata
`application/octet-stream` como "sem tipo" e, na leitura, deduz o tipo pela extensão; um mutante que grava esse valor
num `.gif` é equivalente, e o teste que confere `image/gif` não tem como derrubá-lo. Mutante que depende de
Testcontainers e não roda na máquina local é conferido no primeiro CI antes de o PR seguir para revisão.

### Ocorrências

- **Validação:** CI do PR #635, passo `Mutation (java)`, no SHA `008144a` — DEV-0207 (#391) · **PR:** #635
  - **Impacto:** M42 sobreviveu e reprovou o `Java Services`; a guarda (GIF gravado com `image/gif`) e o teste estavam
    certos.
  - **Correção:** o M42 grava `text/plain`, um tipo errado que o SeaweedFS guarda e o teste confere.
  - **Prevenção:** em mutante de tipo, formato ou valor padrão, escolha um valor que o backend do teste não normalize.
- **Validação:** CI do PR #643, passo `Mutation (java)`, no SHA `8695a9a` — DEV-0318 (#612) · **PR:** #643
  - **Impacto:** quatro mutantes sobreviveram e reprovaram o `Java Services`. Três tiravam o `not null` de colunas
    da chave primária da V7 (`client_id`, `day`, `metric`): no Postgres a chave primária já recusa o nulo, então
    eram equivalentes. O quarto (passos ausentes apagando os guardados) era um caso sem teste: o
    `anAbsentMetricKeepsTheStoredOne` sempre mandava os passos no segundo lote.
  - **Correção:** os três mutantes equivalentes saíram do `mutations/DEV-0318.json` (a chave primária já tem o
    mutante dela); o teste ganhou um lote só com a distância, que confere os passos guardados.
  - **Prevenção:** `not null` de coluna da chave primária não leva mutante próprio; o mutante da chave basta. No
    caso "ausente não muda", cada métrica precisa de um lote em que ela esteja ausente.

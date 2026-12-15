# Aprendizados — mensageria (outbox, consumidores, eventos)

Problemas confirmados na mensageria entre serviços (ADR-003) e como não repeti-los. Formato no
[README](README.md).

## ordem-de-eventos-exige-publicador-unico

**Regra:** a garantia de ordem do outbox precisa valer com **várias instâncias** do serviço.
`FOR UPDATE SKIP LOCKED` sozinho divide o trabalho entre instâncias e quebra a ordem: a segunda
instância publica eventos posteriores enquanto a primeira ainda tenta um anterior. Serialize o
publicador por banco de serviço (lock consultivo do Postgres) e ordene por uma sequência
monotônica de gravação, nunca só por timestamp. Isso importa principalmente quando a ordem decide
acesso (`VinculoEncerrado` antes de `VinculoAtivado` deixaria o acesso aberto).

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/175#pullrequestreview-6010511272 (MEDIUM) — DEV-0014 (#6) · **PR:** #175
  - **Impacto:** o README da lib prometia ordem e várias instâncias ao mesmo tempo; com duas instâncias, eventos do mesmo serviço podiam sair fora de ordem.
  - **Correção:** `pg_try_advisory_xact_lock` no início de cada ciclo (quem não obtém o lock sai sem publicar) e coluna `sequence bigserial` como ordem de publicação.
  - **Prevenção:** teste `onlyOnePublisherRunsAtATimeAcrossInstances` (outra conexão segura o lock e nada é publicado) e `eventsArePublishedInTheOrderTheyWereWritten`, provados por mutação.

## instante-do-evento-depois-da-trava

**Regra:** quando o consumidor fica com o evento mais novo (`occurredAt`), o instante de um evento que resume o estado
de um dono é tirado **depois** da trava que serializa esse dono, nunca antes dela. Um fluxo concorrente que já travou
a linha grava o evento dele antes; se o instante do segundo foi tirado antes de esperar a trava, ele sai mais velho e
perde, mesmo trazendo o estado novo. Vale também para o dado lido sem trava no evento do outro fluxo (o catálogo dos
planos, por exemplo): o evento que leva o valor novo precisa sair depois. O teste segura a trava em outra transação,
solta, e confere que o evento mais novo pelo `occurredAt` tem o valor novo; o mutante volta o instante para antes da
trava. A mesma regra para o direito do cliente está em [idempotencia-e-posse.md](idempotencia-e-posse.md) (DEV-0233).
O dado que a escrita sob a trava grava e o evento leva (o plano da assinatura do Asaas, por exemplo) também é lido
depois da trava: lido antes, ele grava o valor velho por cima do que o fluxo que segurava a trava acabou de gravar
(DEV-0304). Com várias linhas travadas no caminho, a trava do dono vem antes de toda gravação, na mesma ordem dos
outros fluxos, para as transações nunca se esperarem em ciclo.

### Ocorrências

- **Revisão:** Code Review do PR #701, no SHA `2c65dfad` (MEDIUM) — DEV-0331 (#625) · **PR:** #701
  - **Impacto:** a troca do catálogo pelo admin republica o `AssinaturaAlterada` de todos com o instante tirado antes
    de travar as assinaturas. Um pagamento em andamento, com a linha já travada, gravava o evento com os limites
    antigos (a troca ainda não tinha commit) e instante mais novo; o training e o nutrition ficariam com o limite de
    clientes ativos antigo do profissional até o próximo evento dele, que pode levar um ciclo de cobrança.
  - **Correção:** o `RepublishPlanLimits` tira o instante depois de `subscriptions.all()` travar as linhas. O catálogo
    não é travado no caminho do pagamento (`for share` daria deadlock com a troca, que trava o catálogo e espera a
    assinatura).
  - **Prevenção:** esta regra, o teste
    `SubscriptionApiTest.anAdminChangeDuringAPaymentInProgressPublishesTheNewLimitAsTheNewestEvent` (relógio real) e o
    mutante M26 de `mutations/DEV-0331.json`.
- **Revisão:** Code Review do PR #585, no SHA `5aff4f4` (LOW) — DEV-0304 (#586) · **PR:** PR da DEV-0304
  - **Impacto:** o webhook de pagamento lia o plano da assinatura do Asaas sem trava; só o `extendPaidUntil` esperava
    a linha de `subscription`. Uma cobrança confirmada durante uma troca de plano estendia o período, e publicava o
    `AssinaturaAlterada`, com o plano de antes da troca: o limite de clientes ativos do ciclo saía errado, e na subida
    o profissional voltava ao plano menor por cima da troca já gravada.
  - **Correção:** o `HandlePaymentEvent` trava a assinatura do profissional (`lockByProfessional`, a trava da troca)
    antes de gravar a cobrança e relê a assinatura do Asaas depois dela. A ordem fica `subscription` →
    `subscription_payment` → `payment_subscription`, a mesma da troca de plano e da conferência do valor (DEV-0361);
    o instante do evento continua tirado depois do update.
  - **Prevenção:** esta regra, o teste
    `SubscriptionPaymentTest.aConfirmationDuringAPlanChangeWaitsAndExtendsThePeriodWithTheNewPlan` (a troca segura a
    trava na chamada ao Asaas; a confirmação espera e estende no plano novo) e os mutantes M1 (sem a trava), M2 (a
    leitura antes da trava) e M3 (sem reler depois da trava) de `mutations/DEV-0304.json`.

## guarda-de-entrada-de-mensagem-tem-teste

**Regra:** toda validação de entrada da mensageria (exchange, routing key, consumidor, id do evento,
`messageId` da mensagem) tem teste que falha sem ela. Mensagem malformada é rejeitada **sem
reentrega** (`AmqpRejectAndDontRequeueException`); se virar uma exceção comum, volta para a fila sem
fim (mensagem venenosa). O teste precisa **chegar à guarda**: payload que quebra antes, no
desserializador, não prova nada sobre as checagens que vêm depois. Use JSON válido que só a guarda
recusa (campo faltando, valor fora do enum, texto em branco) e declare o mutante que a remove.

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/175#pullrequestreview-6010511272 (MEDIUM) — DEV-0014 (#6) · **PR:** #175
  - **Impacto:** as guardas existiam, mas nenhum teste as derrubava; uma regressão passaria despercebida.
  - **Correção:** `MessagingGuardsTest` cobre cada guarda sem banco nem broker.
  - **Prevenção:** mutações N5 a N9 no PR, uma por guarda.
- **Revisão:** Code Review do PR #206 em 23/11/2026 (MEDIUM) — DEV-0039 (#31) · **PR:** #206
  - **Impacto:** o único teste de payload inválido usava um `clientId` que não era UUID e parava no Jackson; as
    guardas de `parseLink` e `parseClient` (tipo de profissional, nome em branco, campos nulos) ficaram sem
    teste. Sem a de tipo, um evento desconhecido seria marcado como processado e perdido em silêncio.
  - **Correção:** casos com JSON válido fora do contrato em `ClientEventsConsumerTest`, conferindo a `.dlq`, a
    projeção intacta e que a mensagem não conta como processada.
  - **Prevenção:** mutantes M7 e M8 em `mutations/DEV-0039.json`.
- **Revisão:** Code Review do PR #286, no SHA `9beb87e` (MEDIUM) — DEV-0101 (#93) · **PR:** #286
  - **Impacto:** as guardas do `AccountEventsListener` novo (routing key e `professionalId`, `active` e
    `occurredAt` nulos), no training e no nutrition, não tinham mutante. O teste de integração com payload sem `active`
    passava com ou sem a guarda: sem ela, o unboxing lança NPE dentro do `processOnce`, o listener tenta de novo e a
    mensagem termina na `.dlq` do mesmo jeito.
  - **Correção:** `AccountEventsListenerGuardsTest` nos dois serviços chama o listener sem banco nem broker e exige
    `AmqpRejectAndDontRequeueException` para cada caso; mutantes M18 a M25 de `mutations/DEV-0101.json`.
  - **Prevenção:** chegar à `.dlq` não prova a guarda, porque as retentativas também levam a mensagem até lá. Teste a
    guarda pelo tipo da exceção (sem reentrega), sem broker, e declare um mutante por condição.
- **Revisão:** Code Review do PR #494, no SHA `e7d18c5` (MEDIUM) — DEV-0234 (#436) · **PR:** #494
  - **Impacto:** o `parseEntitlement` novo do training tinha três condições (`clientId`, `linked` e `occurredAt`
    nulos), e só a do `linked` tinha mutante, provada por um teste pelo broker. Sem as outras duas, a mensagem também
    acabaria na `.dlq`, mas pela NPE ou pelo NOT NULL, depois das tentativas.
  - **Correção:** `entitlementWithoutARequiredFieldIsRejectedWithoutRedelivery` no `ClientEventsListenerGuardsTest`,
    um payload por campo faltando; mutantes M20, M25 e M26 de `mutations/DEV-0234.json` rodando esse teste.
  - **Prevenção:** quarta ocorrência. Ao criar um `parse` novo no listener, o teste de guardas sem broker entra junto,
    com um caso e um mutante por condição do `if`, antes do PR.
- **Revisão:** Code Review do PR #547, no SHA `5048fdf` (MEDIUM) — DEV-0268 (#485) · **PR:** #547
  - **Impacto:** o `parse` do consumidor do `RegistroConferido` validava a situação com `fromContract`, mas a prova era
    só pelo broker (chegar à `.dlq` e o caso de uso não ser chamado). Sem a linha, a situação inválida lançava ao montar
    os argumentos dentro do `processOnce`, ia para as retentativas e também acabava na `.dlq`, com o teste verde.
  - **Correção:** `ProfessionalRegistrationReviewedListenerGuardsTest`, sem broker, exige
    `AmqpRejectAndDontRequeueException` para situação desconhecida, ausente, sem profissional, sem data e JSON inválido;
    mutante M14 de `mutations/DEV-0268.json`.
  - **Prevenção:** quinta ocorrência. Um spy que prova "o caso de uso não rodou" não substitui o teste sem broker:
    a validação que lança antes do caso de uso também deixa o spy limpo.

## dado-de-evento-tem-retencao

**Regra:** tabelas técnicas que guardam payload de evento (outbox) ou rastro de consumo têm expurgo
com retenção configurável. Payload pode carregar dado pessoal (LGPD), e a tabela cresce sem fim. A
retenção do registro de consumo precisa cobrir o maior atraso de reentrega, senão a deduplicação
deixa de funcionar.

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/175#pullrequestreview-6010511272 (MEDIUM, não bloqueante) — DEV-0014 (#6) · **PR:** #175
  - **Impacto:** eventos publicados e registros de consumo ficariam guardados para sempre.
  - **Correção:** `OutboxPublisher.purgeExpired` a cada hora: publicados com mais de 7 dias e consumos com mais de 30 dias (configuráveis); pendentes nunca são expurgados.
  - **Prevenção:** teste `purgeRemovesOnlyRowsOlderThanTheRetention`, provado por mutação (N3, N4).

## apagar-o-agregado-nao-dispensa-o-evento-de-estado

**Regra:** quem apaga um agregado cujo estado outros serviços projetam (vínculo ativo, assinatura) publica antes o
evento que fecha esse estado (ex.: `VinculoEncerrado`), na mesma transação. Não conte com o consumo de um evento
mais amplo (ex.: `ContaExcluida`) para cortar acesso: o consumidor pode ainda não existir, estar atrasado ou cair na
`.dlq`, e a projeção continua liberando o acesso.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #294 (SHA `e43fcf2`, HIGH) — DEV-0105 (#97) · **PR:** #294
  - **Impacto:** a exclusão da conta apagava os vínculos ativos sem `VinculoEncerrado`; training e nutrition
    continuariam liberando ao personal e à nutricionista os dados do cliente excluído.
  - **Correção:** `DeleteClientAccount` encerra cada vínculo ativo pelo cliente e grava o `VinculoEncerrado` antes de
    apagar, como o encerramento comum.
  - **Prevenção:** teste `osVinculosAtivosSaoEncerrados…` e mutantes M23 a M25 de `mutations/DEV-0105.json`.

## lista-de-bloqueio-por-id-compara-o-instante

**Regra:** uma lista que faz o consumidor descartar eventos de um id (conta excluída, por exemplo) descarta só os
eventos **anteriores** à entrada do id na lista, comparando o `occurredAt` do evento com o instante gravado. Um id
pode voltar a valer (a conta que também é de profissional mantém o login e o id ao excluir o lado cliente), e o
evento descartado é marcado como processado, então a projeção nunca mais se recupera. Os dois instantes precisam vir
do mesmo relógio (o do produtor dos eventos), e o teste cobre o evento posterior e o do mesmo instante.

### Ocorrências

- **Revisão:** Code Review do PR #348, no SHA `77e3e61` (HIGH) — DEV-0165 (#297) · **PR:** #348
  - **Impacto:** no training e no nutrition, o `VinculoAtivado` de quem voltou como cliente nos 30 dias da lista
    `deleted_account` seria descartado: o profissional com vínculo ativo e consentimento receberia 404, sem aviso.
  - **Correção:** `ClientErasure.deletedAtOrAfter(clientId, occurredAt)`, com `deleted_at >= :at`; o `deleted_at` é o
    `occurredAt` do `ContaExcluida`, do mesmo client-service.
  - **Prevenção:** esta regra, o teste `aLinkOfAnAccountThatCameBackAfterDeletionIsProjected` e os mutantes M4, M5, M9 e
    M10 de `mutations/DEV-0165.json`.
- **Revisão:** Code Review do PR #352, no SHA `1a67505` (LOW) — DEV-0174 (#317) · **PR:** #352
  - **Impacto:** a reaplicação depois de restaurar limpava pelo hash da lista o e-mail de todo convite da pessoa,
    inclusive o criado depois da exclusão, quando ela voltou com uma conta nova.
  - **Correção:** só os convites com `created_at <= deleted_at`, os dois do relógio do client-service.
  - **Prevenção:** a regra vale para qualquer lista de bloqueio, não só para eventos: o que a lista apaga ou descarta é
    comparado com o instante da entrada. Teste do convite posterior e mutante M6 de `mutations/DEV-0174.json`.
- **Revisão:** Code Review do PR #592, no SHA `813b5c9` (MEDIUM) — DEV-0305 (#588) · **PR:** #592
  - **Impacto:** o `PlusDoClienteAlterado` de quem excluiu o lado cliente e assinou o Plus de novo nos 30 dias da lista
    seria descartado e marcado como processado: o cliente pagaria e ficaria no grátis no client-service, no training
    e no nutrition.
  - **Correção:** o upsert do `JdbcPaidPlusRecords` descarta só com `deleted_at >= :occurredAt`. Aqui os relógios
    são de serviços diferentes (o `deleted_at` do client-service e o `occurredAt` do account-service), o que fica
    registrado no código; a assinatura nova vem de uma cobrança bem depois da exclusão, então a diferença de relógio
    não decide o caso real.
  - **Prevenção:** o teste `anEventUpToTheDeletionIsIgnoredAndALaterOneApplies` (evento anterior, do mesmo instante
    e posterior) e os mutantes M7, M23 e M24 de `mutations/DEV-0305.json`. A regra já existia: ao criar consumidor
    novo com recusa por `deleted_account`, copiar a comparação, não só o `not exists`.

## valor-novo-de-enum-conferido-contra-a-regra-de-versao

**Regra:** antes de mexer num schema de evento, leia a seção "Versionamento" do README dos contratos. Valor novo em
`enum` é mudança incompatível: versão nova, ou a exceção do README (campo que nenhum consumidor lê), que exige em cada
consumidor um teste que consome o evento com o valor novo e confere o efeito, com mutante. "Os consumidores não leem
o campo" só vale com esse teste.

### Ocorrências

- **Revisão:** Code Review do PR #453, no SHA `a260a0a` (MEDIUM) — DEV-0241 (#446) · **PR:** #453
  - **Impacto:** o `endedBy` do `VinculoEncerrado` v1 ganhou `system` sem versão nova e sem prova do lado dos
    consumidores. Se training ou nutrition validassem o campo, o encerramento pelo sistema iria para a `.dlq` e o
    profissional manteria o acesso (BR-05).
  - **Correção:** a exceção registrada no README e `anEndingByTheSystemEndsTheProjectionAndCutsTheAccess` nos dois
    consumidores, com os mutantes M10 e M11 de `mutations/DEV-0241.json` (consumidor que recusa o valor novo).
  - **Prevenção:** esta regra.

## migration-que-muda-o-que-o-evento-leva-republica

**Regra:** uma migration que muda um dado que outro serviço projeta por evento (o limite do plano, a situação de um
vínculo) precisa fazer o evento sair de novo para cada linha afetada. A leitura local muda na hora, mas a projeção dos
outros continua com o valor antigo até o próximo evento, que pode não vir. Quando o serviço já tem uma republicação
na subida, a migration invalida o gatilho dela; senão, grava o evento no outbox na própria migration ou numa rotina
que roda uma vez.

### Ocorrências

- **Revisão:** Code Review do PR #487 (MEDIUM) — DEV-0231 (#433) · **PR:** #487
  - **Impacto:** a V11 deixava todo cadastro existente como "declarado", o limite do Início caía para zero no
    account-service, mas training e nutrition continuavam com o limite antigo (3), e o profissional seguia
    prescrevendo sem o registro conferido.
  - **Correção:** a V11 apaga `plan_catalog_state`, e a subida republica o `AssinaturaAlterada` de todos (DEV-0230),
    com o teste `theRegistrationReviewMigrationForcesTheRepublicationOfThePlanLimits` e o mutante M16.
  - **Prevenção:** ao escrever uma migration que muda um campo de evento (ou o que o produtor usa para montá-lo),
    procurar quem projeta o evento e como a mudança chega até lá.

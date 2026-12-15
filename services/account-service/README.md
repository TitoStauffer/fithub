# account-service

Dono de: profissional (tipo, CREF/CRN), organização e assinatura.

Esqueleto da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)). Responsabilidades e eventos: [ENGENHARIA.md §2–3](../../docs/00-oficial/ENGENHARIA.md).

## Cadastro do profissional (DEV-0029)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /professionals/me` | Qualquer conta autenticada | 201 cria; 200 se o mesmo cadastro já existia; 409 se a conta já tem cadastro diferente; 400 com o campo inválido |
| `GET /professionals/me` | Qualquer conta autenticada | 200 com o cadastro da própria conta; 404 se não houver |

- A conta é sempre o `sub` do token. Não existe leitura do cadastro de outra pessoa.
- O id do profissional é o próprio `sub` da conta (DEV-0149, [ADR-009](../../docs/00-oficial/adr/ADR-009-identidade-comum-entre-servicos.md)):
  os outros serviços reconhecem o profissional pelo token. Domínio e CHECK no banco (V4) garantem.
- Corpo do `POST`: `type` (`PERSONAL` ou `NUTRITIONIST`), `registrationNumber` (1 a 6 dígitos),
  `registrationState` (UF) e, só no CREF, `registrationCategory` (`G` ou `P`).
- O nome do profissional vem do perfil do Keycloak (claim `name`, ou nome e sobrenome); sem ele, 400 com o
  campo `name`.
- O cadastro grava o evento `ProfissionalCadastrado` (`account.professional-registered.v1`) no outbox, na
  mesma transação, só na primeira vez ([libs/event-contracts](../../libs/event-contracts/README.md)).
- Depois do cadastro, o serviço atribui o papel no Keycloak ([ADR-008](../../docs/00-oficial/adr/ADR-008-atribuicao-de-papel-pelo-account-service.md)).
  Enquanto `roleStatus` for `PENDING`, o token ainda não traz o papel: o front renova a sessão.
- Configuração: `fithub.keycloak-admin.*` (URL do Keycloak e client) e o secret em
  `FITHUB_ACCOUNT_SERVICE_SECRET`; no compose local o padrão já casa com o realm. A retentativa roda a
  cada `fithub.professional.role-retry.interval` (30 s) e desliga com
  `fithub.professional.role-retry.enabled=false`.

## Conferência do registro (DEV-0231, FR-60)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/professionals?situation=DECLARED` | admin | Profissionais com o registro na situação (por padrão, os não conferidos), do cadastro mais antigo, até 200: nome, tipo, conselho, número, categoria, UF e data, sem e-mail |
| `POST /admin/professionals/{id}/registration` | admin | `{"situation": "VERIFIED"\|"REJECTED"}`; grava quem conferiu e quando; repetir não muda nada; 400 para outro valor, 403 para quem confere o próprio registro, 404 sem o profissional |

- O admin confere o CREF ou o CRN na consulta pública do conselho (não há API oficial). Só o registro `VERIFIED`
  libera o Início: sem ele, o limite de clientes ativos do Início é zero, no `AssinaturaAlterada` e em
  `GET /professionals/me/subscription` (campo `registration`). Os planos pagos não exigem a conferência.
- A mudança grava, na mesma transação, o `RegistroConferido` (`account.professional-registration-reviewed.v1`, para o
  selo do cliente na DEV-0268) e republica o `AssinaturaAlterada` com o limite novo.
- A conferência trava a assinatura (`for update`) antes de gravar e só então toma o instante dos eventos (DEV-0270):
  um pagamento ou estorno em andamento, que leu o registro antigo, termina antes e sai mais velho; um que chega depois
  espera o commit e já lê o registro conferido.
- O papel `admin` do realm é dado à mão no Keycloak, e o login de quem o tem exige OTP (roteiro no
  [infra/README.md](../../infra/README.md), ADR-021); no ambiente local, o seed cria `admin@fithub.test`.
- **Auditoria do admin** (DEV-0245, [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md)): cada conferência
  que muda a situação grava em `admin_action_log` (V15), na mesma transação, quem conferiu (o `sub`), quando, a ação
  `REGISTRATION_REVIEWED`, o profissional e a situação anterior e a nova. Repetir o resultado ou ter a conferência
  recusada não grava nada. As próximas ações do painel usam a mesma porta (`AdminAudit`).
- A V11 deixa os cadastros existentes como declarados e apaga `plan_catalog_state`: a subida republica o
  `AssinaturaAlterada` de todos, já com o limite do Início em zero até a conferência.
- A V16 (DEV-0359) apaga `plan_catalog_state` de novo: a subida republica o `AssinaturaAlterada` de todos uma vez,
  para o consumidor novo do client-service (o plano pago na lista do admin) receber quem já existe. Training e
  nutrition recebem os mesmos valores, com um `occurredAt` mais novo.

## Números do negócio (DEV-0329)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/metrics` | admin | Só contagens e somas: profissionais cadastrados, assinaturas pelo plano em vigor (`start`, `professional`, `unlimited` e `plus`, o Plus pago valendo) e, para cada um dos últimos 12 meses de São Paulo (o atual em curso), profissionais novos, assinaturas novas, receita confirmada sem estorno, conversões para pago e para o Plus e cancelamentos |

- As regras de contagem estão no [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md) ("Números do
  negócio"). A receita sai das cobranças já gravadas pelo webhook, sem consultar o Asaas. A web junta estes números com
  os do client-service.

## Detalhe da conta no admin (DEV-0330)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/accounts/{accountId}` | admin | A parte do account-service no detalhe da conta: o cadastro de profissional (tipo, situação do registro, data) com o plano em vigor, o estado, até quando vale o período pago e o plano da assinatura viva do Asaas; o Plus pago (se vale, até quando, ciclo que renova); e as 10 últimas cobranças confirmadas, do plano e do Plus (valor, vencimento, data e `CONFIRMED` ou `REFUNDED`). Os campos que não se aplicam não vêm; a conta desconhecida responde só `payments: []` |

- Cada leitura grava `ACCOUNT_VIEWED` em `admin_action_log`, com o admin, a conta e o instante, na mesma transação.
  Nome, e-mail, papéis, vínculos e último acesso vêm do client-service; a web junta as duas respostas (ADR-021).

## Lista de contas no admin (DEV-0354)

| Rota | Quem | Resultado |
|---|---|---|
| `POST /admin/accounts/billing` | admin | `{"accountIds": [...]}`, até 50 (a página da lista do client-service): para cada conta com cadastro de profissional ou com o Plus, o plano em vigor do profissional e, do profissional e do Plus, a próxima cobrança (`nextChargeOn`) e o atraso (`overdue`). Sem ordem; a conta sem nada aqui não vem. 400 acima de 50 |

- Próxima cobrança: o dia anterior ao fim do período pago, em São Paulo, só com a assinatura viva do Asaas. Atraso: a
  assinatura viva sem período pago valendo (ADR-021 item 10).
- Cada conta pedida grava `ACCOUNT_LISTED` em `admin_action_log`, tenha algo aqui ou não, na mesma transação.

## Bloqueio da conta no admin (DEV-0334)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/accounts/{accountId}/block` | admin | `blocked`, o `reason` do bloqueio em vigor, `changedAt` e `pending` (o estado ainda não chegou ao Keycloak). A conta nunca bloqueada vem `blocked: false`. Leitura sem auditoria: só mostra o que o admin escreveu |
| `POST /admin/accounts/{accountId}/block` | admin | `{"reason": "..."}` (1 a 200 caracteres, sem espaços nas pontas): desativa o login no Keycloak e encerra todas as sessões da conta. 200 com o estado; 400 sem motivo; 403 `SELF_BLOCK` na própria conta; 409 `ACCOUNT_ALREADY_BLOCKED`, ou `ACCOUNT_NOT_BLOCKABLE` quando o Keycloak recusa a conta (admin, fora do grupo `app-accounts`, ou sem login); 503 se o Keycloak não responder. No 409 do Keycloak e no 503, nada é gravado |
| `POST /admin/accounts/{accountId}/unblock` | admin | `{"reason": "..."}`: reativa o login. 200 com o estado (`pending: true` se o Keycloak não respondeu: a retentativa reativa depois); 400 sem motivo; 409 `ACCOUNT_NOT_BLOCKED` |

- Bloquear não é excluir: nenhum dado da conta sai, em nenhum serviço. O estado fica em `account_block` (V19), uma
  linha por conta, e o histórico em `admin_action_log`: `ACCOUNT_BLOCKED` (`blocked=false` para
  `blocked=true;reason=...`) e `ACCOUNT_UNBLOCKED` (o bloqueio que valia para `blocked=false;reason=...`), na mesma
  transação do estado.
- O estado nunca diz "bloqueada" com o login liberado: o bloqueio grava e desativa o login no Keycloak na mesma
  transação, com a linha da conta travada, e desfaz tudo se o Keycloak falhar. O desbloqueio grava primeiro e reativa
  depois; se o Keycloak não responder, a mesma tarefa da retentativa dos papéis (`fithub.professional.role-retry.*`)
  reativa o login a cada rodada até conseguir. Se o Keycloak recusar a reativação (403: a conta saiu do grupo
  `app-accounts`), a retentativa desiste da conta, com aviso no log, e o login volta pela administração do Keycloak.
- Se o Keycloak desativar o login e falhar ao encerrar as sessões, o bloqueio responde 503 e nada é gravado: o login
  fica desativado com o painel dizendo "não bloqueada". Bloquear de novo resolve (ADR-021, item 13).
- O bloqueio, com o motivo, sai na exclusão da conta (`ContaExcluida`) junto com o login, também na reaplicação
  depois de uma restauração; quando a conta também é de profissional, o login e o bloqueio ficam (ADR-012, item 1).
- O access token já emitido vale até vencer (5 minutos, `accessTokenLifespan` do realm): os serviços validam o token
  sem consultar o Keycloak. Com as sessões encerradas, o refresh falha, e o próximo login mostra a mensagem de conta
  bloqueada do tema (`accountDisabledMessage`), na web e no app.

## Catálogo dos planos no admin (DEV-0331)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/plan-catalog` | admin | Os números em vigor (`plans.start`, `plans.professional`, `plans.unlimited`, cada um com `price` e `maxActiveClients`, nulo sem limite), a partir de quando o preço novo vale (`priceChange: NEXT_CHARGE`: nos checkouts e trocas de plano seguintes e, na assinatura viva, a partir da próxima cobrança confirmada, DEV-0361) e as 20 últimas trocas (`changes`: `adminId`, `changedAt`, `previous` e `current`) |
| `PUT /admin/plan-catalog` | admin | Troca o catálogo inteiro (o corpo é o `plans`). 200 com a mesma resposta do `GET`; repetir o catálogo em vigor não muda nada. 400 com o campo em `errors[]` (por exemplo `professional.maxActiveClients`) e a mensagem da regra do catálogo, ou com preço de mais de duas casas ou plano faltando |

- A troca, com o catálogo travado, grava o novo, audita `PLAN_CATALOG_CHANGED` em `admin_action_log` (o admin, o
  instante e o catálogo de antes e o novo, em texto) e, se os limites mudaram, republica o `AssinaturaAlterada` de
  todos, numa transação só. Vale sem reiniciar: cada caso de uso lê o catálogo em vigor.
- A tela "Planos" do admin na web (DEV-0332) usa só estas duas rotas: o histórico é o `changes`, lido do texto da
  auditoria em números, sem rota própria. As recusas da regra do catálogo (`errors[].message` e `detail`) dizem o
  nome do plano como a pessoa lê (Início, Profissional, Ilimitado) e "alunos ou pacientes ativos", e a tela as mostra
  no campo.

## Assinatura e planos (DEV-0099, DEV-0230)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /professionals/me/subscription` | profissional | Plano em vigor (`START`, `PROFESSIONAL`, `UNLIMITED`), estado (`ACTIVE` com período pago, `FREE` no Início), período pago, limite de clientes ativos do plano em vigor (`maxActiveClients`, nulo é sem limite) os planos do catálogo (`plans`: plano, preço e limite de cada um, com o limite do Início pela conferência do registro), o plano que a assinatura do Asaas cobra (`billingPlan`, nulo sem assinatura ou depois do cancelamento; diferente do `plan` com descida agendada) (DEV-0301), o valor mensal que a assinatura do Asaas cobra (`billingValue`, nulo sem assinatura viva ou com o valor ainda desconhecido) e o preço que ela passa a cobrar quando o catálogo mudou (`nextBillingValue`, nulo sem mudança) (DEV-0361) e o `offer`, obsoleto desde a DEV-0232 e não lido pela web; 404 sem cadastro |

- **Catálogo dos planos** na tabela `plan_catalog` (V17, DEV-0331): preço mensal e limite de clientes ativos do
  Início, do Profissional e do Ilimitado. A primeira leitura com a tabela vazia grava os valores de `fithub.plans.*`
  (`application.yml`), cada um sobrescrito por variável de ambiente (`FITHUB_PLAN_START_MAX_CLIENTS`,
  `FITHUB_PLAN_PROFESSIONAL_PRICE` etc.); depois disso, as variáveis não mudam mais nada, e quem troca os números é
  o admin (`PUT /admin/plan-catalog`). Limite vazio é sem limite, e zero é aceito. Catálogo incoerente (Início pago,
  plano pago grátis, plano mais caro com limite menor) é recusado na troca e, na configuração, impede o serviço de
  subir.
- Todo profissional novo nasce no Início, sem prazo, na mesma transação do cadastro: o teste de 14 dias saiu. A V9 levou
  quem estava no teste para o Início e quem pagou o plano antigo para o Ilimitado, até o fim do período pago.
- O plano em vigor não é guardado: sai das datas na leitura. Período pago no futuro vale o plano pago; senão, o Início.
  O pagamento confirmado vale como o plano do checkout que gerou a assinatura (DEV-0232).
- O cadastro e cada mudança do período pago gravam o `AssinaturaAlterada` (`account.subscription-changed.v1`) no
  outbox, na mesma transação, com `active: true`, sem `validUntil`, e os limites: o do plano pago até o `paidUntil`
  e o do Início (`freeMaxActiveClients`) depois. Training e nutrition trocam de limite sozinhos quando o período pago
  acaba, sem rotina agendada aqui; o bloqueio pela contagem de clientes é a DEV-0246.
- Ao subir e na troca do catálogo pelo admin, se os limites não são os já publicados (`plan_catalog_state`), o serviço
  republica o evento de todos os profissionais, na transação que registra os limites novos: uma vez por mudança, mesmo
  com duas instâncias.
  Mudar só o preço não republica nada. A republicação trava as linhas das assinaturas (`for update`): um pagamento
  ou estorno em andamento termina antes e é lido por ela; o que chega depois espera, e o evento dele leva o instante de
  depois do `update`, mais novo que o da republicação (DEV-0247). O instante da republicação também é tirado depois
  da trava: o evento de um pagamento que travou a linha antes, com os limites de antes da troca, sai mais velho
  (Code Review do PR #701).
- O período pago só muda pelo pagamento (DEV-0100), que estende e nunca encurta.

## Pagamento pelo Asaas (DEV-0100)

[ADR-015](../../docs/00-oficial/adr/ADR-015-pagamento-asaas.md). Só cartão de crédito, em cobrança recorrente mensal,
pelo checkout hospedado do Asaas: o pagador informa os dados, inclusive o CPF/CNPJ, na página do Asaas, e o FitHub não
guarda nenhum deles.

| Rota | Quem | Resultado |
|---|---|---|
| `POST /professionals/me/subscription/checkout` | profissional | Corpo `{ "plan": "PROFESSIONAL" | "UNLIMITED" }` (DEV-0232); sem corpo ou sem plano, o Ilimitado. 201 com o link do checkout, o plano e o valor; 400 com o Início ou plano inválido; 404 sem cadastro; 409 com período pago valendo ou com assinatura viva no Asaas. O checkout aberto de até 23 h é reaproveitado com o plano dele |
| `PUT /professionals/me/subscription/plan` | profissional | Troca de plano (DEV-0300), corpo `{ "plan": ... }`. 200 com o plano, quando ele vale (`effectiveAt`), o limite novo e se algo mudou: subir vale na hora, descer no fim do período pago, `START` cancela a assinatura no Asaas. O pedido repetido não muda nada. 400 sem plano; 404 sem cadastro; 409 com plano pago sem assinatura no Asaas |
| `POST /webhooks/asaas` | o Asaas | 200; 401 sem o token certo no header `asaas-access-token`; 400 sem o tipo do evento. Fora do JWT e do OpenAPI |

- **Primeira cobrança:** vence hoje (o teste grátis saiu na DEV-0230).
- **Valor:** o preço do plano no catálogo em vigor (`plan_catalog`, DEV-0331). O preço de lançamento saiu (DEV-0232).
- **Preço novo na próxima cobrança (DEV-0361, decisão do Tito em 14/12/2026):**
  - `payment_subscription.value` (V18) guarda o valor que a assinatura do Asaas cobra: o do checkout na ligação, o do
    catálogo na troca de plano e em cada atualização. As assinaturas ligadas antes da V18 ficam com o valor nulo
    (desconhecido), e a primeira cobrança confirmada depois dela as leva ao preço do catálogo;
  - a cobrança confirmada (gravada pela primeira vez) só pede a conferência (`value_sync_requested_at`), na transação
    do webhook, que nunca chama o Asaas por isso;
  - o `SubscriptionValueSyncJob` roda a cada `fithub.payment.value-sync.interval` (padrão 5 min,
    `FITHUB_PAYMENT_VALUE_SYNC_INTERVAL`), até 50 assinaturas por rodada, cada uma na sua transação e com a trava da
    troca de plano: valor diferente do preço do plano no catálogo (ou desconhecido) vira um
    `PUT /v3/subscriptions/{id}` com `updatePendingPayments`, e a cobrança seguinte vem no preço novo; valor igual não
    chama o Asaas; a assinatura terminada só sai do pedido;
  - a falha no Asaas desfaz a conferência e fica contada (`value_sync_attempts`); a rodada seguinte tenta de novo, até
    24 tentativas, e depois a próxima cobrança confirmada pede de novo, do zero. Repetir é seguro: a troca grava o
    valor, não cobra;
  - `fithub.payment.value-sync.enabled=false` desliga a rodada (os testes a chamam direto);
  - o Plus do cliente fica de fora: o preço dele continua em `fithub.plus.price.*` e só vale para checkout novo.
- **Plano:** o checkout guarda o plano, e cada cobrança confirmada da assinatura estende o período pago com ele. Os
  checkouts anteriores à DEV-0232 valem como o Ilimitado (migration V12).
- **Webhook:**
  - `PAYMENT_CONFIRMED` e `PAYMENT_RECEIVED` de uma cobrança da assinatura gravam o pagamento uma vez só, pelo id
    dela;
  - cada pagamento estende o `paid_until` até o vencimento seguinte, com 1 dia de folga, e grava o
    `AssinaturaAlterada`. Antes de gravar, ele trava a assinatura do profissional (a trava da troca de plano) e só
    então lê o plano da assinatura do Asaas: a confirmação que chega durante uma troca espera e estende no plano novo
    (DEV-0304). As travas seguem a ordem `subscription` → `payment_subscription` da troca e da conferência do valor;
  - `PAYMENT_REFUNDED`, `PAYMENT_CHARGEBACK_REQUESTED` e `PAYMENT_CHARGEBACK_DISPUTE` de uma cobrança gravada
    marcam a cobrança como estornada uma vez só e encerram o `paid_until` no momento do evento, nunca depois do que já
    estava, com o `AssinaturaAlterada` (DEV-0182). A assinatura do Asaas continua viva: a próxima cobrança dela reabre o
    período, e o checkout novo só abre depois do fim dela. O estorno de uma cobrança não gravada é ignorado com aviso;
  - `SUBSCRIPTION_CREATED` liga a assinatura ao checkout; `SUBSCRIPTION_INACTIVATED` e `SUBSCRIPTION_DELETED` registram
    o fim e liberam um checkout novo;
  - evento sem os campos de que precisa é ignorado com aviso de ids (um erro faria o Asaas reentregar sem fim);
  - os demais eventos são aceitos e ignorados.
- **Ligação:** a assinatura do Asaas é ligada ao profissional pelo `checkoutSession` dela, consultado na criação da
  assinatura (ou no primeiro pagamento, se a criação não chegou). Uma assinatura viva por profissional: duas
  cobrariam o cartão todo mês.
- **Configuração:**
  - `fithub.payment.asaas.base-url` (padrão o sandbox);
  - `api-key` e `webhook-token`, só do ambiente (`ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`);
  - `success-url` e `cancel-url`, a volta para a tela de assinatura da web.
- **Métricas:** `fithub.professionals.registered` e `converted` (conversão do Início para pago, DEV-0247), e
  `fithub.professionals.paid.last.month` e `retained` (retenção mensal), só agregadas por tipo (DEV-0113).

## Plus do cliente (DEV-0302)

[ADR-015](../../docs/00-oficial/adr/ADR-015-pagamento-asaas.md), item 7. O mesmo checkout hospedado do Asaas, só com
cartão recorrente, mensal ou anual. Só ids do Asaas, valores e datas ficam no FitHub.

| Rota | Quem | Resultado |
|---|---|---|
| `GET /clients/me/plus` | conta com o papel `client` | 200 com até quando o Plus está pago (`paidUntil`, nulo se nunca pagou), se vale agora (`active`), o ciclo da assinatura viva (`renewingCycle`, nulo sem ela ou depois de cancelar) e os preços (`prices`) |
| `POST /clients/me/plus/checkout` | conta com o papel `client` | Corpo `{ "cycle": "MONTHLY" | "YEARLY" }`. 201 com o link, o ciclo e o valor; 400 sem ciclo ou com ciclo inválido; 409 "Plus ativo" com o Plus pago valendo e "Assinatura em andamento" com a assinatura viva. O checkout aberto de até 23 h é reaproveitado com o ciclo dele |
| `GET /clients/me/plus/export` | conta com o papel `client` | 200 com tudo o que o FitHub guarda do Plus da conta (NFR-01): `paidUntil` e `updatedAt` (nulos se nunca pagou), `checkouts`, `subscriptions` (com o `endedAt`) e `payments` (valor, vencimento, confirmação e `refundedAt`) |
| `DELETE /clients/me/plus/subscription` | conta com o papel `client` | 200 com o estado do Plus: a assinatura do Asaas é apagada, e o período pago continua; 409 "Sem assinatura" |

- **Primeira cobrança:** vence hoje. Cada cobrança confirmada estende o Plus pago até o vencimento seguinte do ciclo
  (1 mês ou 1 ano), com 1 dia de folga, nunca para trás, e grava o `PlusDoClienteAlterado`
  (`account.client-plus-changed.v1`) no outbox.
- **Webhook:** o mesmo `POST /webhooks/asaas`. A assinatura é do Plus quando o checkout que a gerou é do Plus. O
  estorno e o chargeback encerram o Plus pago no momento do evento, uma vez só por cobrança, com o evento; o fim da
  assinatura libera um checkout novo.
- **Exclusão da conta:** o `ContaExcluida` cancela a assinatura viva no Asaas e apaga checkouts, assinaturas, cobranças
  e o período pago do cliente, mesmo quando o login fica por ser também de profissional (ADR-012). A reaplicação
  depois de uma restauração apaga o Plus de novo, sem chamar o Asaas. O id do checkout ainda aberto fica 2 dias em
  `plus_deleted_checkout`, sem o cliente, e a assinatura que ele gerar depois é cancelada quando chega.
- **Configuração:**
  - `fithub.plus.price.monthly` e `yearly` (`FITHUB_PLUS_MONTHLY_PRICE` e `FITHUB_PLUS_YEARLY_PRICE`, padrão
    R$ 14,90 e R$ 119,90); o serviço não sobe sem os dois, nem com preço que não é positivo;
  - `fithub.payment.asaas.plus-success-url` e `plus-cancel-url`, a volta para a página /plus da web (DEV-0303).

## Login de quem excluiu a conta (DEV-0161)

O account-service consome o `ContaExcluida` (`client.account-deleted.v1`, fila `account.client-events`, com
`.dlq`) e aplica o [ADR-012](../../docs/00-oficial/adr/ADR-012-retencao-e-exclusao.md):

- **Conta só de cliente:** o usuário é apagado no Keycloak (`DELETE /admin/realms/fithub/users/{id}`), com o mesmo
  client confidencial que atribui os papéis. Usuário que já não existe conta como apagado.
- **Conta que também é de profissional:** o login fica, porque o lado profissional continua. O papel `client` vem do
  papel padrão do realm e fica com ela.
- **Consumo idempotente** pela `java-commons`. Falha do Keycloak volta para a fila (3 tentativas) e, esgotadas, vai
  para a `.dlq`. Payload fora do contrato vai direto para a `.dlq`. Nada do payload vai para log.

## Lista de logins apagados (DEV-0173)

O banco do Keycloak volta do backup com o usuário de quem excluiu a conta depois do backup (ADR-012, item 4):

- O consumo do `ContaExcluida` que apaga o login grava o id na lista `deleted_account`, com a data do evento. A conta
  que também é de profissional não entra. Gravar de novo o mesmo id mantém uma linha, com a data mais recente.
- Depois de restaurar um backup, a `infra/backup/restore.sh` grava um marcador em `restore_pending`. O expurgo
  periódico (`fithub.deleted-accounts.purge-interval`, 6 h), que também roda na subida, reapaga no Keycloak cada login
  da lista e apaga o marcador no fim. O usuário já ausente conta como apagado. Falha do Keycloak (ou do banco) mantém
  o marcador, e a rodada é tentada de novo em 1 minuto (`fithub.deleted-accounts.retry-interval`), não no ciclo de
  6 h; quando ela passa, o intervalo volta ao do expurgo (DEV-0175). Sem marcador, nada é reapagado.
- O id sai da lista depois de 30 dias, quando nenhum backup tem mais o usuário. O log traz só quantidades.

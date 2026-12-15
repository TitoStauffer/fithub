# ADR-015 — Pagamento da assinatura pelo checkout do Asaas

- **Status:** aceita. O meio e as formas de pagamento foram decididos pelo Tito; o desenho da integração é decisão do
  Agent, para revisão.
- **Data:** 26/11/2026
- **Tarefa:** DEV-0100 (#92), a partir da DEV-0098 (#90)
- **Revisão de 30/11/2026 (DEV-0223):** o Tito trocou o plano único pelos planos por faixa de clientes ativos e criou
  o Plus do cliente (PRD, seção 9.2). O checkout hospedado, o cartão recorrente e o webhook idempotente continuam; os
  valores abaixo (R$ 200 e R$ 150) e a troca de valor no 3º pagamento saem na DEV-0230 e na DEV-0232.
- **Revisão de 07/12/2026 (DEV-0232):** o checkout vende o plano escolhido (Profissional ou Ilimitado), com o preço
  do catálogo (`fithub.plans.*`), e o período pago vale como o plano da assinatura. O preço de lançamento saiu do
  código e da configuração (item 5).
- **Revisão de 07/12/2026 (DEV-0300):** troca de plano pelo profissional (item 5, "Troca de plano"), pela decisão do
  Tito do mesmo dia.
- **Revisão de 14/12/2026 (DEV-0331):** o catálogo dos planos sai da configuração para o banco e muda pelo painel de
  admin, sem reiniciar (item 5, "Catálogo no banco"). O preço novo não muda a assinatura já viva no Asaas.
- **Revisão de 14/12/2026 (DEV-0361):** pela decisão do Tito do mesmo dia, o preço novo chega à assinatura viva na
  próxima cobrança (item 5, "Preço novo e assinatura viva").

## Contexto

O profissional paga um plano mensal (PRD, seção 9.2):

- R$ 200/mês, com R$ 150/mês nos 3 primeiros meses pagos para quem assinar até a data de corte do lançamento;
- 14 dias grátis sem cartão.

Desde a DEV-0230 e a DEV-0232, os planos são por faixa de clientes ativos (Início grátis, Profissional e Ilimitado), sem
teste nem preço de lançamento.

O Tito escolheu o Asaas.

O checkout hospedado do Asaas só aceita **cartão** em cobrança recorrente: Pix e boleto não entram na recorrência por
ali. Pela API de assinaturas, Pix e boleto exigiriam guardar o CPF/CNPJ do pagador no FitHub e o pagamento manual a
cada mês. Também não existe desconto nativo para as N primeiras cobranças.

## Decisão

1. **Checkout hospedado, só cartão recorrente (decisão do Tito):**
   - o account-service cria o checkout (`POST /professionals/me/subscription/checkout`) sem os dados do pagador;
   - o pagador informa os dados, inclusive o CPF/CNPJ, na página do Asaas, e nada disso passa pelo FitHub;
   - Pix e boleto ficam para depois do MVP.
2. **Ligação com o profissional:** o checkout fica gravado com o profissional. Quando o Asaas avisa que a assinatura foi
   criada (ou, se esse aviso falhar, no primeiro pagamento), o account-service consulta a assinatura e liga pelo
   `checkoutSession` dela. O sandbox confirmou que o `externalReference` do checkout não chega à assinatura, por isso
   ele não é usado para ligar.
   - **Uma assinatura viva por profissional:** com uma assinatura ligada e não encerrada, o checkout novo dá 409, e o
     checkout aberto de até 23 h é reaproveitado. Sem isso, um segundo checkout pago no teste grátis geraria duas
     cobranças recorrentes no cartão (Code Review do PR #328).
3. **Webhook (`POST /webhooks/asaas`):**
   - fica fora do JWT e só aceita o token configurado no header `asaas-access-token`, comparado em tempo constante;
   - sem token, ou com token de menos de 32 caracteres, recusa tudo;
   - é idempotente pelo id da cobrança: o Asaas entrega pelo menos uma vez, e o `PAYMENT_CONFIRMED` e o
     `PAYMENT_RECEIVED` da mesma cobrança contam uma vez só.
4. **Período pago:** cada cobrança confirmada estende o `paid_until` até o vencimento seguinte, com 1 dia de folga
   para a próxima cobrança confirmar. Um pagamento mais antigo que chega depois nunca encurta o período. O
   `AssinaturaAlterada` já leva o novo `validUntil` aos serviços de prescrição.
   - **Estorno e chargeback (DEV-0182, decisão do Tito em 27/11/2026):** o `PAYMENT_REFUNDED`, o
     `PAYMENT_CHARGEBACK_REQUESTED` e o `PAYMENT_CHARGEBACK_DISPUTE` de uma cobrança gravada encerram o período pago
     no momento do evento, nunca depois do que já estava, e gravam o `AssinaturaAlterada`. O profissional volta ao
     estado vencido, a menos que o teste grátis ainda corra. O que já foi entregue continua com o cliente (BR-14).
   - O estorno não encerra a assinatura do Asaas. Enquanto ela estiver ativa lá, a próxima cobrança confirmada dela
     reabre o período, e o checkout novo continua recusado (409, uma assinatura viva por profissional). Um checkout novo
     só abre depois do `SUBSCRIPTION_INACTIVATED` ou do `SUBSCRIPTION_DELETED` (Code Review do PR #360).
   - A cobrança estornada fica no histórico, com a data do estorno. Conta uma vez só: o estorno repetido, ou o
     chargeback que chega depois, não encerra um período pago por uma cobrança nova. A confirmação da mesma cobrança
     entregue de novo também não reabre o período. O estorno de uma cobrança que não foi gravada é ignorado com aviso.
   - **Limite:** o estorno que chegasse antes da confirmação da mesma cobrança seria ignorado, e a confirmação depois
     estenderia o período. A fila sequencial do webhook no Asaas (Consequências) entrega os eventos de uma cobrança
     na ordem, então isso não acontece com a configuração prevista. Se a fila deixar de ser sequencial, o estorno de
     cobrança desconhecida precisa ser guardado (Code Review do PR #360).
5. **Plano e preço (DEV-0232):**
   - o checkout recebe o plano pago escolhido e cobra o preço dele no catálogo (`fithub.plans.*`, em configuração);
     o Início é grátis e não tem checkout (400);
   - o checkout guarda o plano, e a assinatura do Asaas que ele gera vale como esse plano: cada cobrança confirmada
     estende o período pago com ele, e o `AssinaturaAlterada` leva o limite dele;
   - o checkout aberto de até 23 h é reaproveitado com o plano dele, mesmo que outro seja pedido: o link aberto
     continua pagável, e dois checkouts gerariam duas assinaturas;
   - os checkouts anteriores à DEV-0232 venderam o plano único de então, que vale como o Ilimitado;
   - o preço de lançamento (R$ 150 nos 3 primeiros meses e a troca para R$ 200 no 3º pagamento) saiu. A troca de
     valor no Asaas (`PUT /v3/subscriptions/{id}`, com `updatePendingPayments`) passou a servir à troca de plano.
   - **Troca de plano (DEV-0300, decisão do Tito em 07/12/2026):** `PUT /professionals/me/subscription/plan`. O plano
     que a assinatura do Asaas paga fica nela (`payment_subscription.plan`, V13), e a troca muda esse plano e o
     valor no Asaas, com `updatePendingPayments`: a próxima cobrança, já gerada, vem no valor novo. O período pago não
     muda e não há cobrança de diferença.
   - **Catálogo no banco (DEV-0331):** os números ficam na tabela `plan_catalog` (V17), semeada pela configuração
     (`fithub.plans.*`) na primeira leitura; daí em diante, só o admin os muda (`PUT /admin/plan-catalog`), com as
     regras do `PlanCatalog`, auditoria (`PLAN_CATALOG_CHANGED`) e, se os limites mudam, a republicação do
     `AssinaturaAlterada` de todos na mesma transação. Cada caso de uso lê o catálogo em vigor, sem cache.
   - **Preço novo e assinatura viva (DEV-0331, DEV-0361):** o Asaas cobra sozinho o valor gravado na assinatura
     recorrente, e o catálogo não muda esse valor lá. O preço novo vale para o checkout novo e para a troca de plano
     (que chama `PUT /v3/subscriptions/{id}` com o preço em vigor); o checkout aberto de até 23 h mantém o valor dele.
     Na assinatura viva, pela decisão do Tito em 14/12/2026 (DEV-0361), o preço novo vale na próxima cobrança, e a
     resposta do admin diz isso (`priceChange: NEXT_CHARGE`):
     - `payment_subscription.value` (V18) guarda o valor que a assinatura cobra: o do checkout na ligação, o do
       catálogo na troca de plano e em cada atualização. As assinaturas ligadas antes da V18 ficam com o valor nulo,
       porque o FitHub nunca gravou o que o Asaas cobra delas depois de uma troca de plano; o desconhecido conta como
       diferente, e a primeira cobrança confirmada depois da entrega as leva ao preço do catálogo, com uma chamada.
     - A cobrança confirmada pela primeira vez grava só o pedido de conferência (`value_sync_requested_at`), na
       transação do webhook, depois do update da assinatura do FitHub (a mesma ordem de travas da conferência e da
       troca de plano). O webhook nunca chama o Asaas por isso, então a confirmação não falha nem demora por causa
       dele; a reentrega da mesma cobrança não pede de novo.
     - O `SyncSubscriptionValue`, rodado a cada 5 min (`fithub.payment.value-sync.interval`), confere cada pedido na
       sua transação, com a trava da linha da assinatura do profissional (a da troca de plano: as duas nunca se cruzam
       no Asaas). Valor diferente do preço do plano no catálogo, ou desconhecido, vira o `PUT` com
       `updatePendingPayments`, e a cobrança seguinte, já gerada ou não, vem no preço novo; valor igual não chama; a
       assinatura terminada só sai do pedido.
     - Falha no Asaas desfaz a conferência e soma uma tentativa (`value_sync_attempts`); cada rodada tenta de novo,
       até 24 tentativas (2 h), e depois a próxima cobrança confirmada pede de novo, do zero. Repetir é seguro: o `PUT`
       grava o valor, não cobra nem soma.
     - **Quando vale:** o preço que o admin troca hoje chega à assinatura na próxima cobrança confirmada dela, e é a
       cobrança seguinte a essa que vem no preço novo. A que já confirmou foi no valor antigo; se a próxima já estava
       gerada, o `updatePendingPayments` a atualiza. A alternativa de trocar todas as assinaturas no momento da troca
       do catálogo cobraria o preço novo na cobrança já agendada, sem o aviso de um ciclo.
     - `GET /professionals/me/subscription` traz `billingValue` (o valor que a assinatura cobra hoje, nulo se
       desconhecido) e `nextBillingValue` (o preço do catálogo, quando difere).
     - **Plus do cliente:** fica de fora. O preço dele continua em `fithub.plus.price.*` e muda só com reinício, para os
       checkouts novos; se passar a ser editável, segue a mesma regra.
     - **Subir** vale na hora: o plano pago passa ao novo, e o `AssinaturaAlterada` leva o limite maior.
     - **Descer** vale no fim do período pago: o plano atual fica, e a primeira cobrança confirmada do valor menor
       estende o período já no plano novo. Como a cobrança vence no último dia do período (o `paid_until` tem 1 dia
       de folga), o plano novo começa com o período seguinte.
     - **Voltar ao Início** cancela a assinatura no Asaas (`DELETE /v3/subscriptions/{id}`) e a encerra no FitHub. O
       plano pago vale até o fim do período, e o checkout novo abre depois dele.
     - Pedir o plano que a assinatura já paga não muda nada, nem no Asaas; a troca é serializada por profissional
       pela trava da linha da assinatura. A cobrança confirmada pega a mesma trava antes de ler o plano da
       assinatura do Asaas: a que chega durante a troca espera e estende o período no plano novo (DEV-0304). Plano pago sem assinatura viva dá 409: a assinatura começa pelo checkout.
     - O account-service não conhece os clientes ativos: a resposta traz o limite do plano pedido, e a tela compara.
       Acima do limite valem as travas que já existem (DEV-0246).
     - **Limite:** uma cobrança do plano anterior que chegue depois da troca estende o período com o plano novo. A
       fila sequencial do webhook entrega os eventos na ordem, então isso só acontece se a cobrança atrasar.
6. **Histórico das cobranças confirmadas:** alimenta as métricas de conversão para pago e de retenção mensal
   (DEV-0113, PRD seção 19), só agregadas. Desde a DEV-0247, sem o teste grátis, a conversão é do Início para pago
   (profissionais cadastrados com ao menos uma cobrança confirmada); a definição que vale é a da seção 19 do PRD.
7. **Plus do cliente (DEV-0302, PRD seção 9.2):** o mesmo checkout hospedado, só com cartão recorrente, mensal ou
   anual, com o preço de `fithub.plus.price.*`. O cliente é a conta (o `sub` do JWT), sem cadastro próprio no
   account-service.
   - Tabelas próprias (V14: `plus_checkout`, `plus_subscription`, `plus_payment` e `client_plus`), separadas das do
     profissional: a mesma pessoa pode ter as duas assinaturas, e cada uma tem as suas regras.
   - O webhook é um só. A assinatura do Asaas é do profissional ou do Plus conforme a tabela do checkout que a gerou
     (`checkoutSession`); as regras de cobrança, estorno e fim são as mesmas, nas tabelas do Plus.
   - Cada cobrança confirmada estende o `client_plus.paid_until` até o vencimento seguinte do ciclo, com 1 dia de
     folga, nunca para trás; o estorno o encerra no momento do evento. Cada mudança grava o
     `PlusDoClienteAlterado` (`account.client-plus-changed.v1`) no outbox, que o client-service junta ao direito do
     cliente (consumido desde a DEV-0305).
   - Com o Plus pago valendo ou com a assinatura viva, não há checkout novo; o checkout aberto de até 23 h é
     reaproveitado com o ciclo dele. Cancelar apaga a assinatura no Asaas e mantém o período pago.
   - O vínculo com um profissional não impede a assinatura (decisão do Tito em 07/12/2026): a página avisa, e o
     cliente cancela se quiser.
   - A exclusão da conta (`ContaExcluida`) cancela a assinatura viva no Asaas e apaga o Plus do cliente (ADR-012,
     item 1). O cancelamento de uma assinatura que o Asaas já não tem (404) conta como feito, para a reentrega do
     evento não travar a fila. A assinatura gerada depois da exclusão por um checkout que estava aberto é cancelada
     quando chega.
   - `GET /clients/me/plus/export` mostra tudo o que o FitHub guarda do Plus da conta (NFR-01): o período pago, os
     checkouts, as assinaturas e as cobranças, com os estornos.

## Alternativas consideradas

- **API de assinaturas com Pix e boleto:** mais formas de pagamento, mas com o CPF guardado no FitHub (mais dado
  pessoal sob responsabilidade do produto) e pagamento manual a cada mês, que é onde a pessoa mais esquece.
- **Cupom de desconto por 3 meses no Asaas:** o desconto da assinatura não é documentado como limitado a N cobranças.
- **Idempotência pelo id do evento:** redundante com a da cobrança. Nenhum teste conseguiria provar a diferença, então
  ficou só a da cobrança.

## Consequências

- A conta de produção do Asaas pede CNPJ (MEI serve) e conta bancária; o sandbox é gratuito.
- O **Tito** cria a conta e cadastra o webhook no painel do Asaas (URL `https://<domínio>/api/account/webhooks/asaas`,
  fila sequencial e o token do `.env`).
- A ligação pelo `checkoutSession` foi conferida no sandbox: a assinatura criada pelo checkout traz o id dele.
- O cartão renova sozinho. Uma cobrança recusada não estende o período, e a assinatura vence no dia seguinte ao
  vencimento.

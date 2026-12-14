# health-service

Dono de: os totais diários de saúde que o app lê do celular (HealthKit e Health Connect) e o aceite dos dados de saúde
por profissional ([ADR-019](../../docs/00-oficial/adr/ADR-019-dados-de-saude.md), PRD seção 9.15).

Esqueleto da DEV-0315, com o template da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)):
banco `health`, porta 8085, exchange `fithub.health` e a rota `/api/health` na borda. Não publica evento.

## Projeções (DEV-0316)

O serviço consome do client-service, na fila `health.client-events` (DLQ `health.client-events.dlq`, bindings em
`infra/compose/rabbitmq/topology`), com consumo idempotente:

| Evento | Routing key | Efeito |
|---|---|---|
| `VinculoAtivado` | `client.link-activated.v1` | vínculo ativo em `client_link`, dos dois tipos (`PERSONAL_TRAINER`, `NUTRITIONIST`), com a data do acompanhamento quando vem |
| `VinculoRenovado` | `client.link-renewed.v1` | nova data do acompanhamento; o vencimento não gera evento, e a leitura confere a data |
| `VinculoEncerrado` | `client.link-ended.v1` | vínculo encerrado; o encerramento vence a ativação atrasada; o aceite dos dados de saúde ligado é desligado (DEV-0317) |
| `DireitoDoClienteAlterado` | `client.entitlement-changed.v1` | `client_entitlement`: último dia do vínculo e até quando vale o Plus |
| `ContaExcluida` | `client.account-deleted.v1` | apaga tudo do titular e guarda o id em `deleted_account` por 30 dias |

- **Ordem:** evento antigo não sobrescreve o mais novo. A data do vínculo e o direito valem pelo evento mais novo (no
  direito, com o mesmo instante, vale o último a chegar), e nada reativa um vínculo encerrado.
- **Conta excluída:** evento com `occurredAt` até a exclusão é descartado e não recria dado; o posterior é de uma conta
  que voltou e é projetado.
- **Exclusão:** o `JdbcClientErasure` apaga cada tabela da lista `CLIENT_TABLES`. Tabela nova com dado do titular
  (os aceites e o histórico deles, da DEV-0317; os totais da DEV-0318) entra nessa lista; o `AccountDeletionConsumerTest` falha se uma
  tabela com `client_id` ficar de fora (menos a auditoria das leituras, da DEV-0319, que fica até o prazo de 6 meses).
- **Backup:** depois de uma restauração (marcador `restore_pending` da `infra/backup/restore.sh`), o expurgo periódico,
  que também roda na subida, reaplica a exclusão de quem está na lista (ADR-012, item 4).

O payload nunca vai para log, e o que está fora do contrato vai direto para a DLQ.

## Aceite dos dados de saúde (DEV-0317)

O cliente liga ou desliga, por profissional vinculado, se ele vê os dados de saúde (FR-68, ADR-019, item 5). O texto é
o [termo dos dados de saúde](../../docs/00-oficial/legal/termo-dados-de-saude.md), igual ao `HealthDataTerms`.

| Método e caminho | Quem | O que faz |
|---|---|---|
| `GET /me/health/consents` | cliente | o termo vigente e cada vínculo ativo (`ACTIVE`, dentro da data do acompanhamento) com o aceite: `linkId`, `professionalId`, tipo, ligado, versão e quando mudou |
| `PUT /me/health/consents/{professionalId}` | cliente | liga (`granted: true` com a `termsVersion` vigente) ou desliga; 404 sem vínculo ativo deste cliente, 409 com outra versão |
| `GET /me/export` | cliente | os aceites de todos os vínculos, o histórico das mudanças, os totais diários guardados e as leituras pelos profissionais (`accessLog`, DEV-0319) |

- **Chave:** o aceite pertence ao vínculo (`health_consent.link_id`). Vínculo novo, mesmo com o mesmo profissional,
  não tem linha e começa desligado; a renovação é o mesmo vínculo e mantém o aceite. Entre os vínculos ativos, cada
  par (cliente, profissional) tem um vínculo, então um aceite.
- **Fim do vínculo:** o consumo do `VinculoEncerrado` desliga o aceite ligado. O vencimento não gera evento: a lista
  e o `PUT` conferem a data no calendário de São Paulo.
- **Auditoria:** cada mudança de estado grava uma linha em `health_consent_history` (ligado, versão, momento, origem
  `CLIENT` ou `LINK_ENDED`), que só recebe linhas novas. Pedir o estado que já está não grava nada. Duas mudanças
  simultâneas do mesmo vínculo se enfileiram na trava da linha do vínculo.
- **Nome do profissional:** não fica no health. O app junta pelo `linkId` com `GET /links` do client-service, que
  traz `professionalName`.

## Totais diários (DEV-0318)

O app manda os totais de cada dia que leu do Apple Saúde ou do Health Connect em `PUT /me/health/days` (papel
cliente, conta do token, sem aceite; ADR-019, itens 3, 4 e 9). Resposta 204; 400 em Problem Details com o campo em
`errors[]`, sem o valor enviado.

- **Modelo:** `health_day_metric`, uma linha por (cliente, dia, métrica), com o valor em `jsonb` no formato do
  domínio: número para `STEPS`, `DISTANCE` (metros) e `ACTIVE_CALORIES` (kcal); objeto para `SLEEP` (minutos:
  total e estágios) e `HEART_RATE` (média, mínima, máxima, repouso); lista para `ACTIVITIES` (tipo, minutos,
  sessões). O dia é o do fuso do aparelho.
- **Gravação:** cada métrica presente no dia substitui a guardada (upsert pela chave), então o reenvio não duplica e
  a exclusão feita no app de saúde aparece; as atividades, quando vêm, substituem a lista do dia (`[]` limpa); a
  métrica ausente fica como estava. Com dois aparelhos, vale o último envio. As linhas são gravadas em ordem de dia e
  métrica, para dois envios simultâneos não se travarem.
- **Regras** (`HealthDayRules`, conferidas antes de gravar; um dia inválido recusa o lote inteiro):

  | Regra | Limite |
  |---|---|
  | Lote | de 1 a 31 dias, sem dia repetido |
  | Dia | até amanhã no calendário de São Paulo (fusos a leste) e não antes do corte de 13 meses |
  | Passos | 0 a 200 mil |
  | Distância e calorias | não negativas |
  | Sono | total obrigatório; total e cada estágio de 0 a 24 h |
  | Frequência cardíaca | ao menos um valor, cada um de 20 a 250; mínima ≤ média ≤ máxima quando os dois vêm |
  | Atividade | tipo `[a-z][a-z0-9_]{0,63}` sem repetir no dia, 0 a 24 h, ao menos 1 sessão |

- **Guarda de 13 meses:** o `HealthDayPurgeScheduler` roda na subida e a cada 24 h
  (`fithub.health-days.purge-interval`) e apaga os dias anteriores a hoje (São Paulo) menos 13 meses; o dia do corte
  fica. O log traz só a quantidade.
- **Exportação e exclusão:** os totais entram em `days` no `/me/export` e a tabela está em `CLIENT_TABLES`. O
  `HealthDataExportAndErasureTest` confere de ponta a ponta (DEV-0328) que os totais, os aceites e o histórico entram
  na exportação e saem no `ContaExcluida`, e que a auditoria das leituras fica até o prazo.

## Resumo por período (DEV-0319)

| Método e caminho | Quem | O que faz |
|---|---|---|
| `GET /me/health/summary?period=week\|month\|12w` | cliente | os totais, as médias e o último envio do próprio cliente |
| `GET /clients/{clientId}/health/summary?period=...` | personal ou nutricionista | o mesmo resumo do cliente vinculado, com o aceite ligado |

- **Janelas:** terminam hoje no calendário de São Paulo (o mesmo "hoje" da sincronização). `week`: os últimos 7 dias,
  um total por dia; `month`: os últimos 30 dias, um total por dia; `12w`: 12 blocos de 7 dias corridos, o último
  terminando hoje (não a semana ISO). `grouping` diz `DAY` ou `WEEK`. Período fora desses três, 400 com `period` em
  `errors[]`.
- **Agregação** (`HealthSummary`, calculada na leitura, nunca gravada):

  | Métrica | No bloco (dia ou 7 dias) | Na média do período (por dia) |
  |---|---|---|
  | Passos, distância, calorias ativas | soma | média dos dias com a métrica |
  | Sono (total e estágios) | média por dia com sono | média por dia com sono; cada estágio só dos dias em que veio |
  | Frequência cardíaca | média das médias e das de repouso; menor mínima; maior máxima | o mesmo, no período |
  | Atividades | soma dos minutos e das sessões por tipo | minutos de cada tipo por dia com atividades sincronizadas |

  Médias arredondadas para o inteiro mais próximo. Dia ou período sem a métrica não traz a chave (nunca zero nem
  `null`); `lastSyncedAt` some se o cliente nunca sincronizou.
- **Grátis:** só a `week`. `month` e `12w` respondem 403, título "Limite do plano grátis", com a explicação no
  `detail`, como o E17 nos outros serviços; vale também para o profissional que lê um cliente do grátis. O plano vem
  da projeção do direito (`client_entitlement`): Plus até o último dia do vínculo ou antes do fim do Plus. Os avisos
  também são do Plus (DEV-0344): no grátis, `alerts` vem vazio.
- **Profissional**, nesta ordem: sem vínculo ativo dentro da data, 404 (igual para o cliente que não existe); com o
  vínculo e o aceite desligado, 403 "Dados de saúde não liberados"; depois o limite do grátis. O tipo vem do vínculo
  na projeção: o personal recebe tudo; a nutricionista, só passos, calorias ativas e sono (sem distância, frequência
  cardíaca e atividades, nos totais e nas médias).
- **Auditoria:** cada leitura do profissional que devolve o resumo grava em `professional_access_log` (V8) quem leu,
  de quem, o recurso, o período e quando, nunca o valor; a do cliente e a negada não entram. Vai para o `/me/export`
  (`accessLog`), sai depois de 6 meses (`AccessLogPurgeScheduler`, `fithub.access-log.purge-interval`, padrão 6 h) e
  fica depois da exclusão da conta até o prazo (ADR-012, item 6), por isso não está em `CLIENT_TABLES`.

## Avisos (DEV-0320)

O resumo traz `alerts`, os avisos por regra fixa, sem IA (`NON-GOAL-03`, ADR-019, item 8): a última semana do
cliente comparada com a base, a média por dia das 4 semanas anteriores dele mesmo (`HealthAlert`, calculado na
leitura, nunca gravado).

| Tipo | Quando sai | `current` e `baseline` |
|---|---|---|
| `SLEEP_BELOW_NORMAL` | média do sono total dos últimos 3 dias 15% ou mais abaixo da base | minutos por dia |
| `ACTIVITY_BELOW_NORMAL` | média diária de passos da semana 30% ou mais abaixo da base | passos por dia |
| `RESTING_HEART_RATE_HIGH` | média da frequência cardíaca de repouso dos últimos 3 dias 10% ou mais acima da base | bpm |
| `DATA_STALE` | nenhuma sincronização há 3 dias ou mais (`lastSyncedAt`) | ausentes |

- **Janelas:** terminam **ontem** no calendário de São Paulo, porque hoje ainda está em andamento (os passos de hoje,
  pela manhã, dariam o aviso todo dia). Os "últimos 3 dias" são os 3 dias até ontem; a semana, os 7 dias até ontem;
  a base, os 28 dias antes da semana (do 8º ao 35º dia antes de hoje). No Plus, a leitura do resumo alcança, então,
  os 35 dias antes de hoje, em qualquer período, sempre filtrada pelo cliente; o resumo ignora o dia fora da janela
  dele. No grátis, ela fica na semana.
- **Médias:** por dia, contando só os dias com a métrica, na janela e na base. Os passos comparam média diária com
  média diária, então o dia da semana sem passos não pesa como zero.
- **Limite inclusivo:** a média exatamente no limiar já dá o aviso (com base de 400 min de sono, 340 min avisa e
  341 não). A comparação é em inteiros, sem arredondar; `current` e `baseline` saem arredondados para o inteiro mais
  próximo.
- **Base insuficiente:** com menos de 14 dias com a métrica na base de 28 dias, o aviso daquela métrica não sai; a
  contagem é por métrica. Sem nenhum dia com a métrica na janela recente, também não. Base com média zero não dá
  aviso de queda. Os dados parados não dependem da base.
- **Dados parados:** o último envio do app, de qualquer dia, a 3 dias (72 h) ou mais do instante da leitura. O
  cliente que nunca sincronizou não recebe esse aviso: não há o que parar.
- **Contrato:** `alerts` vem sempre, na ordem da tabela; sem aviso, a lista vem vazia (`[]`), nunca ausente. No
  `DATA_STALE`, `current` e `baseline` ficam fora do JSON, não nulos.
- **Visibilidade:** só no Plus (decisão do Tito em 13/12/2026, DEV-0344), com o plano da mesma projeção do limite do
  grátis, em que o vínculo ativo conta como Plus. No grátis, `alerts` vem vazio (`[]`) em `/me/health/summary` e na
  leitura do profissional, e os avisos nem são calculados. No Plus, em qualquer período. A nutricionista recebe os avisos de sono, de passos e de dados parados, com os valores, que ela vê; o de
  frequência cardíaca nunca chega a ela. A leitura do profissional continua com uma linha de auditoria, sem os
  valores dos avisos.

## Próximas entregas

- **DEV-0321 a DEV-0328:** a leitura no app e os painéis do app e da web.

Como nos outros serviços, toda leitura de profissional confere o vínculo ativo, e o dado de saúde nunca vai para log.

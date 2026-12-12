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
  tabela com `client_id` ficar de fora.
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
| `GET /me/export` | cliente | os aceites de todos os vínculos, o histórico das mudanças e os totais diários guardados |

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
- **Exportação e exclusão:** os totais entram em `days` no `/me/export` e a tabela está em `CLIENT_TABLES`.

## Próximas entregas

- **DEV-0319 em diante:** a leitura do profissional com o aceite ligado, os painéis e os avisos.

Como nos outros serviços, toda leitura de profissional confere o vínculo ativo, e o dado de saúde nunca vai para log.

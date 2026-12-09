# health-service

Dono de: os totais diários de saúde que o app lê do celular (HealthKit e Health Connect) e o aceite dos dados de saúde
por profissional ([ADR-019](../../docs/00-oficial/adr/ADR-019-dados-de-saude.md), PRD seção 9.15).

Esqueleto da DEV-0315, com o template da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)):
banco `health`, porta 8085, exchange `fithub.health` e a rota `/api/health` na borda. Ainda não tem endpoint nem
publica evento.

## Projeções (DEV-0316)

O serviço consome do client-service, na fila `health.client-events` (DLQ `health.client-events.dlq`, bindings em
`infra/compose/rabbitmq/topology`), com consumo idempotente:

| Evento | Routing key | Efeito |
|---|---|---|
| `VinculoAtivado` | `client.link-activated.v1` | vínculo ativo em `client_link`, dos dois tipos (`PERSONAL_TRAINER`, `NUTRITIONIST`), com a data do acompanhamento quando vem |
| `VinculoRenovado` | `client.link-renewed.v1` | nova data do acompanhamento; o vencimento não gera evento, e a leitura confere a data |
| `VinculoEncerrado` | `client.link-ended.v1` | vínculo encerrado; o encerramento vence a ativação atrasada |
| `DireitoDoClienteAlterado` | `client.entitlement-changed.v1` | `client_entitlement`: último dia do vínculo e até quando vale o Plus |
| `ContaExcluida` | `client.account-deleted.v1` | apaga tudo do titular e guarda o id em `deleted_account` por 30 dias |

- **Ordem:** evento antigo não sobrescreve o mais novo. A data do vínculo e o direito valem pelo evento mais novo (no
  direito, com o mesmo instante, vale o último a chegar), e nada reativa um vínculo encerrado.
- **Conta excluída:** evento com `occurredAt` até a exclusão é descartado e não recria dado; o posterior é de uma conta
  que voltou e é projetado.
- **Exclusão:** o `JdbcClientErasure` apaga cada tabela da lista `CLIENT_TABLES`. Tabela nova com dado do titular
  (os aceites da DEV-0317, os totais da DEV-0318) entra nessa lista; o `AccountDeletionConsumerTest` falha se uma
  tabela com `client_id` ficar de fora.
- **Backup:** depois de uma restauração (marcador `restore_pending` da `infra/backup/restore.sh`), o expurgo periódico,
  que também roda na subida, reaplica a exclusão de quem está na lista (ADR-012, item 4).

O payload nunca vai para log, e o que está fora do contrato vai direto para a DLQ.

## Próximas entregas

- **DEV-0317 e DEV-0318:** o aceite por profissional e a sincronização dos totais (`PUT /me/health/days`), com a guarda
  de 13 meses.

Como nos outros serviços, toda leitura de profissional confere o vínculo ativo, e o dado de saúde nunca vai para log.

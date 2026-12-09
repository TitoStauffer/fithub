# health-service

Dono de: os totais diários de saúde que o app lê do celular (HealthKit e Health Connect) e o aceite dos dados de saúde
por profissional ([ADR-019](../../docs/00-oficial/adr/ADR-019-dados-de-saude.md), PRD seção 9.15).

Esqueleto da DEV-0315, com o template da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)):
banco `health`, porta 8085, exchange `fithub.health` e a rota `/api/health` na borda. Ainda não tem endpoint nem
consumidor:

- **DEV-0316:** projeções dos vínculos, do Plus e das contas excluídas, consumidas do client-service e do
  account-service. O `HealthServiceSkeletonTest` declara que o serviço ainda não consome de outro
  (`consumesFromOtherServices()`); o primeiro consumidor derruba o teste até essa troca sair.
- **DEV-0317 e DEV-0318:** o aceite por profissional e a sincronização dos totais (`PUT /me/health/days`), com a guarda
  de 13 meses.

Como nos outros serviços, toda leitura de profissional confere o vínculo ativo, e o dado de saúde nunca vai para log.

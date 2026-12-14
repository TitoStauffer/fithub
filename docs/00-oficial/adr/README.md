# Architecture Decision Records

Decisões técnicas relevantes do FitHub. Uma decisão nova vira um ADR numerado (AGENTS.md); um ADR
superado ganha status "substituído por ADR-NNN" em vez de ser apagado.

| ADR | Decisão | Status |
|---|---|---|
| [ADR-001](ADR-001-microsservicos.md) | Microsserviços independentes desde o MVP | aceito |
| [ADR-002](ADR-002-java-25-spring-boot-4.md) | Java 25 e Spring Boot 4 | aceito |
| [ADR-003](ADR-003-rabbitmq-outbox.md) | RabbitMQ com outbox transacional | aceito |
| [ADR-004](ADR-004-keycloak.md) | Keycloak como provedor de identidade | aceito |
| [ADR-005](ADR-005-deploy-compose-vps.md) | Deploy inicial com Docker Compose em VPS | aceito |
| [ADR-006](ADR-006-seaweedfs-s3-local.md) | SeaweedFS como S3 compatível no ambiente local | aceito |
| [ADR-007](ADR-007-papeis-e-clients-do-realm.md) | Papéis e clients do realm `fithub` | aceito |
| [ADR-008](ADR-008-atribuicao-de-papel-pelo-account-service.md) | Atribuição do papel de profissional pelo account-service | aceito |
| [ADR-009](ADR-009-identidade-comum-entre-servicos.md) | O `sub` do Keycloak é o id da pessoa em todos os serviços | aceito |
| [ADR-010](ADR-010-base-de-exercicios.md) | Base de exercícios inicial: dados do wger, mídia só com licença explícita | aceito |
| [ADR-011](ADR-011-base-de-alimentos-taco.md) | Base de alimentos inicial: Tabela TACO em CSV versionado | aceito |
| [ADR-012](ADR-012-retencao-e-exclusao.md) | Retenção e exclusão dos dados do cliente | aceito |
| [ADR-013](ADR-013-observabilidade.md) | Observabilidade: logs e traces centralizados no Grafana (Loki e Tempo) | aceito |
| [ADR-014](ADR-014-borda-e-deploy.md) | Borda e deploy em produção: um domínio, Traefik sem socket do Docker, deploy manual por SSH | aceito |
| [ADR-015](ADR-015-pagamento-asaas.md) | Pagamento da assinatura pelo checkout do Asaas, só cartão recorrente | aceito |
| [ADR-016](ADR-016-alertas.md) | Alertas no Grafana, com o envio por e-mail desligado até o e-mail do domínio | aceito |
| [ADR-017](ADR-017-identidade-visual.md) | Identidade visual acolhedora e tokens de design compartilhados entre a web e o app | aceito |
| [ADR-018](ADR-018-midia-dos-exercicios.md) | Catálogo e mídia dos exercícios pelo exercises-dataset, com os GIFs num bucket público sem listagem | aceito |
| [ADR-019](ADR-019-dados-de-saude.md) | Dados de saúde no health-service, em totais diários por métrica, com aceite por profissional | aceito |
| [ADR-020](ADR-020-icone-alternativo-do-app.md) | Ícone alternativo do app (escuro e mono) pelo `expo-alternate-app-icons`, só no Plus | aceito |
| [ADR-021](ADR-021-painel-de-admin.md) | Painel de admin: papel `admin` com OTP obrigatório, `/admin/**` em cada serviço com duas guardas e auditoria no serviço que age | aceito |

Formato: contexto, decisão, alternativas consideradas e consequências.

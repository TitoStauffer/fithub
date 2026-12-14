# Backlog — FitHub MVP

**Versão:** 1.0.0
**Data:** 2026-11-21
**Status:** Em revisão

> Épicos e tarefas derivados do [PRD.md](PRD.md), seguindo a arquitetura e o
> método de [ENGENHARIA.md](ENGENHARIA.md). Cada tarefa vira uma issue no
> GitHub. Cada épico vira um milestone.

Chave: toda tarefa é identificada por `DEV-NNNN` (4 dígitos, sequencial),
que é o prefixo do título da issue no GitHub. Novas issues recebem a chave
automaticamente (DEV-0004).

Tamanho: **P** = até meio dia · **M** = até 2 dias.
Dependência = o que precisa estar pronto antes. Tarefas sem dependência entre
si podem ser feitas em paralelo.

---

## Visão dos épicos

| ID | Épico | Entrega demonstrável | Depende de |
|---|---|---|---|
| W0 | Workflow e automação | PR de baixo risco passa por título, CI, Code Review, QA, Coordinator e Merge Readiness automaticamente | — |
| E0 | Fundação | `docker compose up` sobe tudo; serviço esqueleto com CI verde | DEV-0001 |
| E1 | Identidade e contas | Profissional e cliente fazem login (e-mail e Google) na web e no app | E0 |
| E2 | Cliente e vínculo | Profissional convida, cliente aceita com consentimento e pode encerrar | E1 |
| E3 | Avaliação corporal | Avaliação presencial e online, fotos e comparativo | E2 |
| E4 | Treino: exercícios | Personal busca na base e cadastra exercícios próprios | E1 |
| E5 | Treino: prescrição | Personal publica ficha ABC com restrições e versões | E2, E4 |
| E6 | Treino: execução | Aluno vê o próximo treino, registra por série, recordes, ficha própria | E5 |
| E7 | Nutrição: alimentos | Nutri busca na TACO e cadastra alimentos próprios | E1 |
| E8 | Nutrição: plano | Nutri publica plano com alternativas e versões | E2, E7 |
| E9 | Nutrição: registro | Paciente registra refeições (feita/parcial/não, alternativa, desvio) | E8 |
| E10 | Evolução e painéis | Telas de evolução dos três lados e lista de inativos | E3, E6, E9 |
| E11 | Assinatura | Profissional assina; sem assinatura não prescreve | E1 |
| E12 | LGPD e operação | Exportar e excluir dados, auditoria, backup, observabilidade | E2 |
| E13 | Lançamento | Beta fechado com profissionais reais, app nas lojas | E10, E11, E12, E17 |
| E14 | Identidade visual e UI | App e web com a identidade acolhedora (areia e laranja pêssego), tokens compartilhados e o app em abas | E10 |
| E15 | Dados de saúde | O cliente conecta o Apple Saúde ou o Health Connect e vê passos, sono, atividade e coração cruzados com o treino e a dieta; os profissionais veem com o aceite dele | E2, E10, E17 |
| E16 | Mídia dos exercícios | Catálogo do exercises-dataset em português, com o GIF de cada exercício no app e na web | E4 |
| E17 | Planos e vínculo | Vínculo com data de renovação e troca em um passo; planos do profissional por faixa de clientes e do cliente (grátis, Plus e acompanhado) | E2, E11 |
| E20 | Painel de admin | O admin vê os números do negócio, busca contas e age no suporte (planos, Plus de cortesia, bloqueio), sem nunca ver dado de saúde e com toda ação auditada | E11, E17 |

### Dependências e trilhas paralelas

```
E0 → E1 ─┬→ E2 ─┬→ E3 ──────────────┐
         │      ├→ E5 → E6 ─────────┤
         ├→ E4 ─┘                   ├→ E10 ─┐
         │      ┌→ E8 → E9 ─────────┘       │
         ├→ E7 ─┘ (E8 também depende de E2) ├→ E13
         ├→ E11 ────────────────────────────┤
         ├→ E17 (também depende de E2) ─────┤
         └────── E2 → E12 ──────────────────┘
```

- **Trilha treino** (E4 → E5 → E6) e **trilha nutrição** (E7 → E8 → E9) são
  independentes entre si.
- E3, E11 e E12 podem andar em paralelo às trilhas.
- E17 (planos e vínculo) depende de E2 e E11 e vem antes do E13, porque o lançamento cobra pelos planos novos.
- E15 (dados de saúde) depende de E2 (vínculo), E10 (as telas de evolução onde entram os painéis) e E17 (o limite do
  grátis). No E15, o backend (health-service) e o development build do app andam em paralelo.

### Sugestão de lançamento em duas ondas (decisão do Tito)

O lado personal sozinho já valida a hipótese principal (profissional paga pela
ferramenta). Uma opção é:

- **Onda 1:** E0–E6 + E10 (parte treino) + E11 + E12 → beta com personais.
- **Onda 2:** E7–E9 + E10 (parte nutrição) → abre para nutricionistas.

A alternativa é lançar tudo junto (E13 depois de todos).

---

## W0 — Workflow e automação

Workflow inspirado no repositório CashIn: chave DEV, template de PR, validação
de título e branch, bots de Code Review e QA, Quality Gate Coordinator e Merge
Readiness. O repositório é privado no plano gratuito, então nada bloqueia o
merge: a regra "merge só com READY_TO_MERGE" fica escrita no `AGENTS.md`.

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0001 | Commitar o estado atual do repositório como base (hoje quase tudo está sem commit) e mover `backend/` e `frontend/` para `legacy/` como referência | P | — |
| DEV-0002 | `AGENTS.md` com as regras do projeto (padronização, git, PR, papéis, Code Review, achados não bloqueantes, Merge Readiness), `CLAUDE.md` apontando para ele e ajuste do ENGENHARIA.md | M | DEV-0001 |
| DEV-0003 | Template de PR adaptado do CashIn e templates de issue (história, bug, tarefa técnica) | P | DEV-0001 |
| DEV-0004 | Bot da chave DEV: Action que dá o próximo número `[DEV-xxxx] - ` a toda issue nova | M | DEV-0001 |
| DEV-0005 | Workflow `PR title`: valida título, branch e issue vinculada com a mesma chave DEV | P | DEV-0001 |
| DEV-0006 | Automação do quadro (status por evento), pós-merge e responsável automático do PR | M | DEV-0001 |
| DEV-0007 | Portar o `tools/github-reviewer` do CashIn: Code Review, QA, Quality Gate Coordinator e Merge Readiness | M | DEV-0002, DEV-0005 |
| DEV-0008 | Runner self-hosted do fithub na máquina do Tito, GitHub App instalado no repositório e secrets | P | DEV-0001 |
| DEV-0009 | Validação ponta a ponta do workflow com um PR de baixo risco | P | DEV-0003, DEV-0005, DEV-0006, DEV-0007, DEV-0008 |

## E0 — Fundação

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0010 | Remover da árvore a documentação da primeira versão (recuperável pelo histórico do Git, ver `docs/HISTORICO.md`) e deixar `docs/00-oficial/` como fonte única | P | DEV-0001 |
| DEV-0011 | Criar a estrutura do monorepo (`services/`, `libs/`, `apps/`, `packages/`, `infra/`), o parent POM (Java 25, Boot 4 BOM) e o `pnpm-workspace` | M | DEV-0001 |
| DEV-0012 | `infra/compose/docker-compose.dev.yml` com Postgres (um banco por serviço), RabbitMQ, Keycloak, S3 local (SeaweedFS, ADR-006) e Mailpit | M | DEV-0011 |
| DEV-0013 | `libs/java-commons`: resource server JWT, Problem Details, logging JSON com traceId | M | DEV-0011 |
| DEV-0014 | `libs/java-commons`: outbox transacional e consumidor idempotente, com testes Testcontainers | M | DEV-0013 |
| DEV-0015 | Template de serviço (esqueleto hexagonal + ArchUnit + Flyway + Actuator + OpenAPI) aplicado aos 4 serviços | M | DEV-0013 |
| DEV-0016 | GitHub Actions: build e testes por caminho para serviços e apps | M | DEV-0015 |
| DEV-0017 | Publicar imagem Docker no GHCR no merge na master | P | DEV-0016 |
| DEV-0018 | `libs/event-contracts` com JSON Schema e validação em teste | P | DEV-0011 |
| DEV-0019 | Templates de issue e PR, rótulos e GitHub Project (quadro Kanban) | P | — |
| DEV-0020 | `apps/web`: React + Vite + TS + TanStack Query + shadcn/ui, com lint e testes | M | DEV-0011 |
| DEV-0021 | `apps/mobile`: Expo + TS, com lint e testes | M | DEV-0011 |
| DEV-0022 | `packages/api-types`: geração de tipos TS a partir do OpenAPI dos serviços | P | DEV-0015, DEV-0020 |
| DEV-0023 | ADR-001 a ADR-005 registrando as decisões de stack de ENGENHARIA.md | P | — |
| DEV-0116 | Verificação por mutação no CI com mutantes declarados (manifesto por tarefa, como no CashIn) | M | DEV-0016 |

## E1 — Identidade e contas

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0024 | Realm `fithub` no Keycloak versionado (clients web e mobile, papéis, política de senha, e-mail via Mailpit) | M | DEV-0012 |
| DEV-0025 | Login com Google no Keycloak | P | DEV-0024 |
| DEV-0026 | Tela de login e cadastro do Keycloak com a identidade visual do FitHub (tema) | M | DEV-0024 |
| DEV-0027 | Web: login PKCE, refresh, logout e rotas protegidas por papel | M | DEV-0020, DEV-0024 |
| DEV-0028 | Mobile: login PKCE com `expo-auth-session`, armazenamento seguro do token | M | DEV-0021, DEV-0024 |
| DEV-0029 | account-service: cadastro do profissional (tipo personal/nutri, CREF/CRN), com organização de 1 pessoa | M | DEV-0015, DEV-0024 |
| DEV-0030 | account-service: evento `ProfissionalCadastrado` | P | DEV-0014, DEV-0029 |
| DEV-0031 | Web: onboarding do profissional (completar dados após o primeiro login) | M | DEV-0027, DEV-0029 |

## E2 — Cliente e vínculo

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0032 | client-service: perfil do cliente (nome, nascimento, gênero, altura, objetivo) | M | DEV-0015, DEV-0024 |
| DEV-0033 | client-service: perfil de saúde (condições gerais + texto livre) | P | DEV-0032 |
| DEV-0034 | client-service: evento `ClienteAtualizado` | P | DEV-0014, DEV-0032 |
| DEV-0035 | client-service: convite por e-mail, link e código do profissional | M | DEV-0032 |
| DEV-0036 | client-service: aceite com consentimento registrado (escopo, data, versão do termo) e regra 1 personal + 1 nutri | M | DEV-0035 |
| DEV-0037 | client-service: encerramento do vínculo (pelo cliente ou pelo profissional) | P | DEV-0036 |
| DEV-0038 | client-service: eventos `VinculoAtivado` e `VinculoEncerrado` | P | DEV-0014, DEV-0036 |
| DEV-0039 | training e nutrition: consumidores que mantêm a projeção de vínculos e clientes, e verificação de acesso por vínculo | M | DEV-0038, DEV-0034 |
| DEV-0040 | client-service: autorização de leitura do perfil e saúde pelo profissional vinculado | P | DEV-0036 |
| DEV-0041 | Mobile: cadastro do perfil e do perfil de saúde | M | DEV-0028, DEV-0033 |
| DEV-0042 | Mobile: aceitar convite (link e código), tela de consentimento, ver e encerrar vínculos | M | DEV-0028, DEV-0037 |
| DEV-0043 | Web: convidar cliente, lista de clientes, ver perfil e saúde, encerrar vínculo | M | DEV-0027, DEV-0040 |

## E3 — Avaliação corporal

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0044 | client-service: avaliação com tipo (presencial/online), peso e circunferências, autor identificado | M | DEV-0040 |
| DEV-0045 | client-service: dobras cutâneas e cálculo de % de gordura por Pollock 3 e 7 dobras | M | DEV-0044 |
| DEV-0046 | client-service: estimativa de % de gordura pela fórmula da Marinha dos EUA | P | DEV-0044 |
| DEV-0047 | client-service: % de gordura de bioimpedância manual | P | DEV-0044 |
| DEV-0048 | client-service: upload de fotos padronizadas (frente/lado/costas) em bucket privado e URL pré-assinada | M | DEV-0044 |
| DEV-0049 | Web: registrar avaliação presencial (com dobras) e ver histórico | M | DEV-0043, DEV-0045 |
| DEV-0050 | Mobile: avaliação online guiada (como medir cada circunferência) e fotos | M | DEV-0041, DEV-0046, DEV-0048 |
| DEV-0051 | Web e mobile: comparativo de fotos lado a lado entre duas datas | M | DEV-0048 |

## E4 — Treino: exercícios

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0052 | **Spike:** validar licença, custo e termos da base de exercícios externa (QUESTÃO-07) e escolher a fonte | P | — |
| DEV-0053 | training-service: modelo de exercício (grupos musculares, equipamento, instruções, mídia por URL) | M | DEV-0015 |
| DEV-0054 | training-service: importação da base externa para cópia local (job reexecutável) | M | DEV-0052, DEV-0053 |
| DEV-0055 | training-service: busca e filtro por nome, grupo muscular e equipamento | P | DEV-0053 |
| DEV-0056 | training-service: exercícios próprios do personal (visíveis só para ele) | P | DEV-0053 |
| DEV-0057 | Web: catálogo de exercícios com busca, vídeo e cadastro de exercício próprio | M | DEV-0027, DEV-0055, DEV-0056 |

## E5 — Treino: prescrição

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0058 | training-service: restrições de mobilidade do aluno (região + descrição) | P | DEV-0039 |
| DEV-0059 | training-service: ficha com N divisões em sequência, validade em semanas, rascunho e publicação | M | DEV-0039, DEV-0053 |
| DEV-0060 | training-service: prescrição por exercício (séries, reps ou faixa, carga, descanso, observação, técnica) e alternativas | M | DEV-0059 |
| DEV-0061 | training-service: versionamento ao editar ficha publicada | M | DEV-0059 |
| DEV-0062 | training-service: alerta ao incluir exercício de região restrita | P | DEV-0058, DEV-0060 |
| DEV-0063 | Web: editor de ficha (divisões, exercícios, prescrição, alternativas, alertas) | M | DEV-0057, DEV-0060, DEV-0062 |
| DEV-0064 | Web: restrições de mobilidade na ficha do aluno e lista de fichas vencendo | P | DEV-0058, DEV-0059 |

## E6 — Treino: execução pelo cliente

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0065 | training-service: próximo treino da sequência e avanço ao finalizar | P | DEV-0059 |
| DEV-0066 | training-service: registro de execução por série (idempotente, vinculado à versão da ficha) | M | DEV-0061 |
| DEV-0067 | training-service: troca por alternativa e comentário do treino | P | DEV-0066 |
| DEV-0068 | training-service: detecção de recordes (maior carga e 1RM estimado) e recorde manual | M | DEV-0066 |
| DEV-0069 | training-service: ficha própria do cliente sem personal | M | DEV-0059 |
| DEV-0070 | Mobile: tela "treino de hoje" com vídeo dos exercícios | M | DEV-0041, DEV-0065 |
| DEV-0071 | Mobile: registro por série com pré-preenchimento (um toque para repetir o prescrito) | M | DEV-0066, DEV-0070 |
| DEV-0072 | Mobile: histórico de treinos e recordes | M | DEV-0068 |
| DEV-0073 | Mobile: montar ficha própria | M | DEV-0069 |

## E7 — Nutrição: alimentos

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0074 | nutrition-service: modelo de alimento (macros por 100 g, etiqueta vegano) | P | DEV-0015 |
| DEV-0075 | nutrition-service: importação da Tabela TACO | M | DEV-0074 |
| DEV-0076 | nutrition-service: medidas caseiras e conversão para gramas/ml | M | DEV-0074 |
| DEV-0077 | nutrition-service: alimentos e receitas próprios da nutri | M | DEV-0074 |
| DEV-0078 | nutrition-service: busca com filtro vegano | P | DEV-0074 |
| DEV-0079 | Web: catálogo de alimentos e cadastro de alimento ou receita própria | M | DEV-0027, DEV-0077, DEV-0078 |

## E8 — Nutrição: plano alimentar

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0080 | nutrition-service: restrições alimentares e preferências do paciente | P | DEV-0039 |
| DEV-0081 | nutrition-service: plano com refeições (nome, horário, ordem), alimentos e quantidades, cálculo de macros da refeição e do dia | M | DEV-0039, DEV-0076 |
| DEV-0082 | nutrition-service: até 2 alternativas por alimento com diferença de macros | M | DEV-0081 |
| DEV-0083 | nutrition-service: versionamento ao editar plano publicado | M | DEV-0081 |
| DEV-0084 | nutrition-service: alerta de alimento conflitante com alergia ou intolerância | P | DEV-0080, DEV-0081 |
| DEV-0085 | Web: editor de plano (refeições, alimentos, alternativas, macros, alertas) | M | DEV-0079, DEV-0082, DEV-0084 |
| DEV-0086 | Web: restrições e preferências na ficha do paciente | P | DEV-0080 |

## E9 — Nutrição: registro pelo paciente

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0087 | nutrition-service: registro de refeição (feita/parcial/não feita, alternativa usada), idempotente e vinculado à versão | M | DEV-0083 |
| DEV-0088 | nutrition-service: desvio em texto livre e foto opcional do prato | P | DEV-0087 |
| DEV-0089 | Mobile: "refeições de hoje" com macros e alternativas | M | DEV-0041, DEV-0082 |
| DEV-0090 | Mobile: registrar refeição, alternativa usada e desvio | M | DEV-0087, DEV-0089 |

## E10 — Evolução e painéis

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0091 | training-service: consultas de aderência, evolução de carga e volume | M | DEV-0066 |
| DEV-0092 | nutrition-service: consultas de aderência, alternativas mais usadas e desvios | M | DEV-0087 |
| DEV-0093 | client-service: série histórica de peso, medidas e % de gordura por método | P | DEV-0044 |
| DEV-0094 | Web personal: painel do aluno (aderência, cargas, recordes, evolução corporal) | M | DEV-0091, DEV-0093 |
| DEV-0095 | Web nutri: painel do paciente (aderência, alternativas, desvios, evolução corporal) | M | DEV-0092, DEV-0093 |
| DEV-0096 | Mobile: tela de evolução do cliente (treino, dieta, corpo) | M | DEV-0091, DEV-0092, DEV-0093 |
| DEV-0097 | Web: lista de clientes com sinalização de inativos há X dias | P | DEV-0091, DEV-0092 |

## E11 — Assinatura

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0098 | **Decisão:** planos, preço, teste grátis e meio de pagamento (QUESTÃO-01) | P | — |
| DEV-0099 | account-service: plano e estado da assinatura (teste, ativa, vencida) | M | DEV-0029 |
| DEV-0100 | account-service: integração com o meio de pagamento escolhido (checkout e webhook idempotente) | M | DEV-0098, DEV-0099 |
| DEV-0101 | account-service: evento `AssinaturaAlterada` e bloqueio de criação de prescrições em training e nutrition | M | DEV-0099, DEV-0039 |
| DEV-0102 | Web: tela de plano e assinatura | M | DEV-0100 |

## E12 — LGPD e operação

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0103 | Termos de uso e política de privacidade (texto) e versão do termo no consentimento | P | — |
| DEV-0104 | Exportação dos dados do cliente (todos os serviços, via evento e agregação) | M | DEV-0038 |
| DEV-0105 | Exclusão de conta com evento `ContaExcluida` e anonimização em cada serviço | M | DEV-0038, DEV-0107 |
| DEV-0106 | Auditoria de acesso de profissionais a dados sensíveis | M | DEV-0040 |
| DEV-0107 | **Decisão:** política de retenção (QUESTÃO-06) | P | — |
| DEV-0108 | Backup diário dos bancos e teste de restauração documentado | M | DEV-0012 |
| DEV-0109 | Observabilidade centralizada (logs e traces) | M | DEV-0013 |
| DEV-0110 | `docker-compose.prod.yml`, Traefik com TLS e workflow de deploy por SSH | M | DEV-0017 |

## E13 — Lançamento

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0111 | Recrutar 3 a 5 profissionais para o beta | P | — |
| DEV-0112 | Contas de desenvolvedor Apple e Google e publicação em teste fechado (TestFlight e teste interno) | M | DEV-0021 |
| DEV-0113 | Instrumentação das métricas de sucesso do PRD | M | E10 |
| DEV-0114 | Beta fechado e coleta de feedback | M | DEV-0111, DEV-0112, DEV-0110 |
| DEV-0115 | Publicação nas lojas | M | DEV-0114 |

## E14 — Identidade visual e UI

Decisão do Tito em 29/11/2026, depois de rodar o app no iPhone (DEV-0187): a interface estava feia e pouco
prática. A identidade está no [guia de identidade visual](identidade-visual.md) e no
[ADR-017](adr/ADR-017-identidade-visual.md). Ordem: identidade e tokens, depois o app, por fim a web.

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0193 | Identidade visual: guia no vault e ADR | P | — |
| DEV-0194 | Tokens de design compartilhados entre a web e o app | P | DEV-0193 |
| DEV-0195 | App: tema, fonte Plus Jakarta Sans e componentes base | M | DEV-0194 |
| DEV-0196 | App: navegação por abas (Hoje, Treino, Dieta, Evolução e Perfil) | M | DEV-0195 |
| DEV-0197 | App: tela Hoje, com o treino e as refeições do dia | M | DEV-0196 |
| DEV-0198 | App: treino no novo visual, com a sessão pensada para a academia | M | DEV-0196 |
| DEV-0199 | App: dieta no novo visual | M | DEV-0196 |
| DEV-0200 | App: evolução e perfil no novo visual, com ilustrações nos estados vazios | M | DEV-0196 |
| DEV-0210 | App: telas nos componentes base do tema | M | DEV-0195 |
| DEV-0201 | Web: tema da identidade visual e componentes base | M | DEV-0194 |
| DEV-0202 | Web: telas do profissional no novo visual (refinar e quebrar) | M | DEV-0201 |
| DEV-0213 | Web: estrutura da área do profissional, com o menu lateral | M | DEV-0202 |
| DEV-0214 | Web: clientes, convites e detalhe do cliente | M | DEV-0213 |
| DEV-0215 | Web: exercícios e ficha do personal | M | DEV-0213 |
| DEV-0216 | Web: alimentos e plano alimentar da nutricionista | M | DEV-0213 |
| DEV-0217 | Web: avaliação, evolução e assinatura | M | DEV-0213 |
| DEV-0218 | Telas de login (Keycloak) na paleta do guia | P | DEV-0201 |
| DEV-0203 | Modo escuro: paleta escura nos tokens e no guia | P | DEV-0194 |
| DEV-0219 | App: modo escuro e a escolha do tema no Perfil | M | DEV-0203 |
| DEV-0220 | Web: modo escuro e a escolha do tema | M | DEV-0203, DEV-0213 a DEV-0217 |

O refinamento da DEV-0202 (29/11/2026) quebrou as telas da web em DEV-0213 a DEV-0217, por área, cada uma de até 2
dias, e a DEV-0218 traz as telas de login para a mesma paleta. A DEV-0213 (estrutura e menu lateral, escolhido pelo
Tito) vem primeiro, porque as outras se encaixam nela. O modo escuro tem as decisões do Tito (fundo espresso, pêssego
mais claro e a escolha do tema nas configurações), registradas na issue #385, e foi quebrado em três partes: a paleta
nos tokens (DEV-0203), o app (DEV-0219) e a web (DEV-0220).

---

## E15 — Dados de saúde

Decisões do Tito em 29/11/2026 (DEV-0204, #388) e no refinamento de 08/12/2026, quando o épico saiu do pós-MVP: ele é
desenvolvido agora e testado pelo Tito no iPhone quando houver a conta Apple Developer (DEV-0112), e no emulador
Android com o Health Connect. Produto no PRD (seção 9.15, BR-17 e BR-18); arquitetura no
[ADR-019](adr/ADR-019-dados-de-saude.md).

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0314 | PRD e ADR dos dados de saúde | P | — |
| DEV-0315 | Health-service: esqueleto do serviço novo | M | DEV-0314 |
| DEV-0316 | Health-service: projeção de vínculos, Plus e contas excluídas | M | DEV-0315 |
| DEV-0317 | Health-service: aceite dos dados de saúde por profissional | M | DEV-0316 |
| DEV-0318 | Health-service: sincronização dos totais diários | M | DEV-0316 |
| DEV-0319 | Health-service: resumo por período, limite do grátis e leitura do profissional | M | DEV-0317, DEV-0318 |
| DEV-0320 | Health-service: os quatro avisos por regra | M | DEV-0319 |
| DEV-0321 | App: development build e conexão com o app de saúde | M | DEV-0314 |
| DEV-0322 | App: sincronização ao abrir e pelo botão | M | DEV-0318, DEV-0321 |
| DEV-0323 | App: cartão Seu dia no Hoje | M | DEV-0319, DEV-0320, DEV-0322 |
| DEV-0324 | App: painel Saúde na Evolução | M | DEV-0319, DEV-0320, DEV-0322, DEV-0325 |
| DEV-0325 | Nutrition: proteína estimada e adesão por dia | M | DEV-0314 |
| DEV-0326 | Web: painel de saúde do cliente para o personal | M | DEV-0319, DEV-0320 |
| DEV-0327 | Web: painel de saúde do paciente para a nutricionista | M | DEV-0319, DEV-0320, DEV-0325 |
| DEV-0328 | Privacidade, termo e roteiro das lojas dos dados de saúde | P | DEV-0317, DEV-0318 |

---

## E16 — Mídia dos exercícios

Conversa com o Tito em 29/11/2026, revista no refinamento de 08/12/2026: a fonte passa a ser o
[exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset), com o texto em MIT e os GIFs da Gym visual
([ADR-018](adr/ADR-018-midia-dos-exercicios.md)). Texto e GIF são desenvolvidos juntos; GIF em produção só com a
licença por escrito.

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0205 | **Tito:** licença por escrito da mídia (Gym visual) | — | — |
| DEV-0206 | ADR e bucket das mídias de exercício, público e sem listagem | P | — |
| DEV-0313 | Tradução para o português, com glossário, versionada com o aviso MIT | M | — |
| DEV-0207 | Importação do conjunto, com o wger desligado e a mídia ligável | M | DEV-0206, DEV-0313 |
| DEV-0208 | App: GIF do exercício | M | DEV-0207 |
| DEV-0209 | Web: GIF do exercício no catálogo e nas fichas | P | DEV-0207 |

---

## E17 — Planos e vínculo

Decisões do Tito em 30/11/2026 (DEV-0223, PRD seção 9.2 e FR-60 a FR-65), depois de uma pesquisa de preços do mercado.
Elas substituem o plano único de R$ 200/mês da DEV-0098. A ordem também é dele: primeiro o vínculo com data de renovação
e a troca de profissional, que não dependem de cobrança nova; os planos depois. O lançamento (E13) passa a depender
deste épico, porque o lançamento já cobra pelos planos novos.

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0223 | **Decisão:** planos de cliente e profissional e vínculo com data de renovação (PRD e backlog) | P | — |
| DEV-0224 | client-service: vínculo com data de renovação (ativo, vencido e encerrado) | M | DEV-0036 |
| DEV-0240 | Eventos do vínculo com a data: `validUntil` no `VinculoAtivado`, `client.link-renewed.v1` e as projeções do training e do nutrition | M | DEV-0224 |
| DEV-0241 | client-service: encerramento automático do vínculo vencido há mais de 30 dias | P | DEV-0224, DEV-0240 |
| DEV-0242 | client-service: termo de consentimento v3 com a data do acompanhamento | P | DEV-0224 |
| DEV-0244 | Aviso por e-mail 7 dias antes da data do acompanhamento (origem do e-mail a decidir pelo Tito) | M | DEV-0241 |
| DEV-0225 | Web: data de renovação no aceite e na tela do cliente, com o aviso de vencimento | M | DEV-0224 |
| DEV-0226 | App: vínculo vencendo e vencido, com o aviso ao cliente | P | DEV-0224 |
| DEV-0227 | Troca de profissional em um passo | M | DEV-0036 |
| DEV-0228 | Compartilhar o histórico de treinos e recordes com o novo personal | M | DEV-0227 |
| DEV-0229 | Convite que cadastra: o link leva ao cadastro com o e-mail preenchido e depois ao aceite | M | DEV-0035 |
| DEV-0230 | account-service: planos do profissional por faixa de clientes ativos | M | DEV-0099, DEV-0224 |
| DEV-0231 | Conferência do registro CREF/CRN para o plano Início | M | DEV-0029 |
| DEV-0232 | Asaas: checkout por plano do profissional (Profissional e Ilimitado); a troca e a tela saíram para a DEV-0300 e a DEV-0301 | M | DEV-0230, DEV-0100 |
| DEV-0233 | Direitos do cliente: grátis, Plus e acompanhado | M | DEV-0224 |
| DEV-0234 | training: limites do cliente grátis (fichas, histórico e recordes manuais) | M | DEV-0233 |
| DEV-0235 | client-service: limites do cliente grátis (medidas online e fotos novas) | M | DEV-0233 |
| DEV-0236 | Cliente: 30 dias de Plus ao fim do vínculo; a assinatura e a página saíram para a DEV-0302 e a DEV-0303 | M | DEV-0233 |
| DEV-0237 | App: o que é Plus e os estados de limite, sem preço nem link de pagamento | M | DEV-0233 |
| DEV-0238 | **Decisão:** retenção das fotos de quem não paga (QUESTÃO-11, ADR-012) | P | DEV-0107 |
| DEV-0297 | client-service: registro do último acesso do cliente (expurgo das fotos do grátis, ADR-012 item 7) | M | DEV-0238 |
| DEV-0298 | Aviso e expurgo das fotos de evolução de quem está no grátis e sem entrar há 6 meses, com o evento ao nutrition | M | DEV-0297, DEV-0233, DEV-0244 |
| DEV-0299 | nutrition: apagar as fotos do prato no expurgo do grátis | M | DEV-0298 |
| DEV-0300 | Troca de plano do profissional: subir na hora, descer no fim do período | M | DEV-0232 |
| DEV-0301 | Web: tela de plano com escolha, troca e clientes ativos | M | DEV-0232, DEV-0300 |
| DEV-0302 | Cliente Plus: assinatura no Asaas, mensal ou anual, com o evento ao client-service | M | DEV-0236, DEV-0100 |
| DEV-0303 | Web: página /plus para o cliente assinar e cancelar o Plus | M | DEV-0302 |

As issues nascem em Backlog e passam pela Definition of Ready antes de começar.

A DEV-0224 foi dividida no refinamento, para caber em PRs de uma tarefa só: ela entrega a data no client-service (convite,
vínculo, acesso e renovação); a DEV-0240 leva a data aos eventos e às projeções do training e do nutrition; a DEV-0241
faz o encerramento automático; a DEV-0244 manda os avisos por e-mail, que saíram da DEV-0241 porque o client-service não
conhece o e-mail das contas e a origem dele é decisão do Tito; a DEV-0242 publica a versão nova do termo de consentimento, que diz a data
e a renovação. Até a DEV-0240, o training e o nutrition seguem autorizando pelo vínculo sem a data.

---

## E20 — Painel de admin

Refinamento da DEV-0245 com o Tito em 08/12/2026 (PRD seção 9.16, [ADR-021](adr/ADR-021-painel-de-admin.md)). A
primeira versão tem os números do negócio, a busca e a lista de contas, a edição dos números dos planos e as ações de
suporte. Regra do painel: o admin nunca vê dado de saúde; vê conta, plano, assinatura, vínculo e números agregados, e
toda ação dele fica auditada.

| ID | Tarefa | Tam. | Depende |
|---|---|---|---|
| DEV-0245 | Admin: papel com OTP obrigatório, área `/admin` na web, guardas de `/admin/**` e auditoria do admin | M | DEV-0231 |
| DEV-0329 | Admin: números do negócio | M | DEV-0245 |
| DEV-0330 | Admin: busca de usuários e detalhe da conta | M | DEV-0245 |
| DEV-0331 | Admin: catálogo dos planos no banco, editável sem reiniciar | M | DEV-0245 |
| DEV-0332 | Web admin: tela de edição dos números dos planos | M | DEV-0245, DEV-0331 |
| DEV-0333 | Admin: Plus de cortesia | M | DEV-0245, DEV-0330 |
| DEV-0334 | Admin: bloquear conta e reenviar convite | M | DEV-0245, DEV-0330 |
| DEV-0354 | Admin: lista filtrável de usuários | M | DEV-0245, DEV-0330 |

---

## Primeiras tarefas sugeridas

1. **DEV-0001** commitar a base e mover o legado (bloqueia todo o resto)
2. **W0 (DEV-0002 a DEV-0009)** workflow e bots, antes de começar a E0

Em paralelo, sem código:

- **DEV-0052** spike da base de exercícios
- **DEV-0098** decisão de assinatura e preço (decisão de negócio)
- **DEV-0111** conversar com profissionais (validação da PREMISSA-01)

# Revisão automatizada (bots de Code Review e QA)

**Última revisão:** 22/11/2026 (DEV-0016)

Como os bots decidem o que revisar e quando o PR pode ser integrado. As regras de
trabalho estão no `AGENTS.md` (seções **Trilho de revisão**, **Processo de Code
Review**, **Processo de QA** e **Merge Readiness**); esta nota aponta para o código
que as implementa, para que agentes e pessoas confirmem a regra na fonte.

## Política do repositório

O que difere do CashIn, de onde o reviewer veio, fica num único módulo: checks
exigidos, ausência de SonarQube e de proteção de branch, raiz do vault, snapshots
de CI e checks voláteis excluídos da evidência.

- Fonte: [repository-policy.ts](../../tools/github-reviewer/src/repository-policy.ts)

### Checks exigidos (DEV-0016)

O workflow `CI` tem um job por área, e os quatro são exigidos no HEAD, vindos do
app das GitHub Actions: `GitHub Reviewer`, `Java Services`, `Apps` e
`Local Infrastructure` (`REQUIRED_AGENT_CHECKS`, `REQUIRED_CI_JOBS`). O status
`PR title` também é exigido. Os mesmos quatro jobs, mais o `Java Build` (DEV-0363),
são os `KNOWN_TEST_JOBS`, cujas etapas verificadas vão para o QA; o tamanho dessa
lista é o teto de jobs com etapas no contexto dos agentes. O `Java Services` é um
agregador: passa só se o `Java Build` (build, testes e imagens) e todos os
fragmentos `Java Mutation (i/n)` (mutantes java, ENGENHARIA.md §9) passaram. Os
fragmentos entram no contexto com estado e conclusão, como os outros checks.

- O job `Detect changes` roda
  [ci-changes.mjs](../../tools/repo-checks/ci-changes.mjs) e decide as áreas pelo
  diff do PR. O diff é lido com `--no-renames -z`, para que arquivo movido e nome
  com acento não escapem da área (aprendizado `diff-por-caminho-sem-renomeacao`).
  Push na master roda tudo, e mudança no próprio CI ou em `tools/repo-checks/`
  também.
- Cada job de área **sempre roda**. Quando a área não mudou, o passo `Skip` termina
  com sucesso e os passos de verdade aparecem como pulados. Se o detector falhar ou
  não disser `false`, o job fica sem sucesso, e o merge bloqueia. Job pulado
  inteiro (`skipped`) nunca conta como sucesso.
- **Mutação (DEV-0116):** o `Detect changes` publica os manifestos `mutations/<CHAVE>.json`
  alterados no PR e liga as áreas que eles citam. O `GitHub Reviewer`, os fragmentos `Java Mutation (i/n)`
  (agregados pelo `Java Services`, DEV-0363) e o `Apps` rodam
  [mutations.mjs](../../tools/repo-checks/mutations.mjs) com os mutantes da sua área (`tools`, `java`,
  `apps`). Cada comando roda antes sem mutante e precisa passar. Mutante que sobrevive, comando
  que já falha ou não executa, trecho não único ou arquivo não restaurado derruba o job.
  Formato no ENGENHARIA.md §9.
- Os jobs `Java Build` e `Apps` rodam a guarda contra teste pulado
  ([check-skipped-tests.mjs](../../tools/repo-checks/check-skipped-tests.mjs)) nos
  relatórios JUnit. Teste pulado precisa de `DEV-xxxx` na justificativa, e sem
  nenhum teste a guarda falha. O JUnit do Vitest não grava motivo, então nos apps
  a issue vai no nome do teste: `it.skip('motivo DEV-xxxx', ...)`.
- O `GitHub Reviewer` roda a guarda de asserção frágil
  ([check-fragile-asserts.mjs](../../tools/repo-checks/check-fragile-asserts.mjs), DEV-0273) nos testes Java de
  `services/` e `libs/`: `doesNotContain` com trecho que cabe num UUID reprova, porque falha quando o id aleatório o
  contém. A ausência de um dado se confere pelo campo do JSON.
- O `GitHub Reviewer` também roda a guarda dos nomes de teste
  ([check-test-names.mjs](../../tools/repo-checks/check-test-names.mjs), DEV-0296), com os testes em
  [ci-scripts.test.mjs](../../tools/repo-checks/ci-scripts.test.mjs):
  - em `services/` e `libs/` (as pastas do passo `Check test names` do `ci.yml`, desde a DEV-0243), método de teste Java (e de ciclo de vida) com sublinhado,
    acento ou palavra da lista em português reprova. A lista é heurística: barra o português comum, sem palavra que
    também exista em inglês, e não prova que o nome é inglês;
  - em todos os manifestos de `mutations/`, o `-Dtest=` precisa citar classe e método de teste que existem, para que
    renomear ou apagar um teste não quebre um manifesto. Mutante aposentado (o trecho que ele muta saiu do código) não
    é conferido: o manifesto fica como evidência do PR em que entrou;
  - um PR que afirma "todo teste da pasta X está em inglês" ou "os manifestos continuam válidos" prova isso com o
    check verde e a pasta X no passo do `ci.yml`, não citando cada arquivo (o orçamento de contexto corta as citações,
    como no PR #566).
- Desde a DEV-0020
  o `Apps` exige relatório (o `apps/web` publica em `reports/junit.xml`) e roda
  lint, typecheck, testes e build.
- Snapshots de CI (`CI_SNAPSHOT_PATHS`):
  - o `ci.yml`, sem os valores de `env`;
  - os `scripts` do `package.json` do reviewer, dos apps `web` e `mobile` (DEV-0021) e do `packages/api-types` (DEV-0022);
  - os dois scripts acima, inteiros.

  Arquivo sem projeção conhecida falha fechado (`projectCiSnapshot`).
- Testes: `requires each per-area CI job from GitHub Actions on the current HEAD`
  ([agent-review-inputs.test.mjs](../../tools/github-reviewer/test/agent-review-inputs.test.mjs)),
  `requires every per-area CI job from GitHub Actions on the current HEAD`
  ([merge-readiness.test.mjs](../../tools/github-reviewer/test/merge-readiness.test.mjs)),
  `coordinator never approves a summary that lacks a per-area CI job`
  ([agent-stage-policy.test.mjs](../../tools/github-reviewer/test/agent-stage-policy.test.mjs))
  e [ci-scripts.test.mjs](../../tools/repo-checks/ci-scripts.test.mjs).

## Trilho de revisão

O trilho é **leve** só quando todo arquivo alterado é inerte: `*.md`, testes
(`*.test.{ts,tsx,js,jsx,mjs,cjs}`, `*Test.java`, `*IT.java`) ou o mapa do vault
`docs/00-oficial/context-map.json` (decisão do Tito na DEV-0133). Qualquer outro
caminho exige o trilho **completo**. O leve dispensa só o QA.

- Fonte: [review-track.ts](../../tools/github-reviewer/src/review-track.ts) —
  `LIGHT_TRACK_EXACT`, `TEST_FILE` e `LIGHT_TRACK_RULE`.
- Testes: [review-track.test.mjs](../../tools/github-reviewer/test/review-track.test.mjs) —
  inclusive `the FitHub vault context map takes the light track and is named in the published rule`.

## Merge Readiness

Publica `READY_TO_MERGE`, `BLOCKED` ou `INCONCLUSIVE` no HEAD. Sem proteção de
branch disponível no plano, não consulta nem exige branch protection e diz isso
nas evidências.

- Fonte: [merge-readiness.ts](../../tools/github-reviewer/src/merge-readiness.ts)

## Tamanho do PR

- Até **32 arquivos novos ou alterados** por PR têm o conteúdo completo no contexto;
  acima disso o Code Review falha fechado (`INCONCLUSIVE`): quebre o PR.
- **Arquivos removidos** não contam nesse limite quando ele seria excedido: entram só
  pelo caminho e pelo número de linhas removidas (DEV-0137).
- Acima de **300 arquivos**, o GitHub não entrega o diff completo (erro 406); o reviewer
  monta o diff a partir da lista de arquivos, com o patch de cada arquivo alterado; os removidos
  entram num bloco inicial, uma linha por caminho (DEV-0138).
- O diff entregue ao modelo tem teto de **350.000 caracteres**; acima disso o estágio falha fechado.
- A cobertura do Code Review (`changedFilesReviewed`) aceita até **200 arquivos**. Acima disso, os
  removidos saem da matriz de cobertura e os novos e alterados continuam obrigatórios. O trilho
  segue classificado pela lista completa, removidos incluídos (DEV-0140, `selectReviewCoverageFiles`).
- A lista de arquivos do GitHub para em **3000 arquivos**; se ela não bater com o total que o
  PR informa (`changed_files`), a revisão falha fechado em vez de revisar só parte do PR.
- **Lockfiles** (`package-lock.json` e `pnpm-lock.yaml`, na raiz ou em subpasta) não entram crus:
  - no diff, a seção vira um marcador com tamanho e SHA-256;
  - no contexto de fonte, entra um resumo determinístico com o total de pacotes, os resolvidos fora
    do registry oficial (tarball, git, diretório) e os sem hash de integridade, todos como literais JSON;
  - o `pnpm-lock.yaml` é lido por linha, só no formato 9; outra versão falha fechado (DEV-0142).

  Que o lockfile bate com os manifestos, quem garante é o `install --frozen-lockfile` do CI, não o modelo.

- **Binários** são recusados (o Code Review falha fechado), com duas exceções que chegam ao modelo
  só como marcador com caminho, tamanho e SHA-256, no contexto de fonte e no diff:
  - a fonte `woff2` do tema do Keycloak, na pasta `login/resources/fonts`, com a assinatura `wOF2`
    (DEV-0222);
  - as imagens do app, só arquivo direto na pasta, nome em minúsculas e com a assinatura do formato:
    `apps/mobile/assets/*.png`, `apps/web/public/*.png` e `apps/web/public/*.ico` (DEV-0350).

  Imagem em subpasta, em outra pasta, com outra extensão ou sem a assinatura continua recusada.
  O modelo nunca vê a imagem; quem confere o conteúdo é o teste do app.

- Fonte: [agent-review-inputs.ts](../../tools/github-reviewer/src/agent-review-inputs.ts) —
  `readPullRequestDiff`, `synthesizeDiffFromFiles`, `MAX_SOURCE_FILES`, `summarizeNpmLockfile`,
  `summarizePnpmLockfile`, `THEME_FONT_PATH` e `APP_IMAGE_PATHS`; teto do diff em
  [agent-stage-cli.ts](../../tools/github-reviewer/src/agent-stage-cli.ts).

## Aprovação reaproveitada (DEV-0283)

Decisão do Tito em 05/12/2026: commit que só traz a `master` não roda o modelo de novo.

- Cada etapa calcula, além do `contextHash`, a `contentHash` do conteúdo próprio do PR
  ([agent-evidence.ts](../../tools/github-reviewer/src/agent-evidence.ts), `computeAgentContentHash`): título,
  descrição (com os checkboxes normalizados), diff do PR contra a `master`, lista e conteúdo dos arquivos alterados e
  AGENTS.md. Commit, base, vault e CI ficam de fora, então ela não muda quando a branch só recebe a `master`.
- A `contentHash` vai no bloco de evidências do resultado publicado, sempre a calculada pela automação: a que viesse
  do modelo é descartada (`withContentHash`).
- Antes de chamar o modelo, o Code Review e o QA procuram o último resultado do bot da etapa num commit anterior
  ([agent-stage-policy.ts](../../tools/github-reviewer/src/agent-stage-policy.ts), `selectCarriedStageResult`).
  Ele só é reaproveitado se for aprovação, tiver a mesma `contentHash`, nenhum pedido de ajustes tiver vindo depois
  e passar na validação de completude do commit atual. Nesse caso, é reemitido no commit novo com o `contextHash`
  novo e a nota "Aprovação reaproveitada do commit …", e o job registra `model_calls = 0`.
- Qualquer outra situação roda a revisão completa. Os checks obrigatórios do CI continuam exigidos antes de qualquer
  etapa.
- Cada etapa escreve no log "GitHub API: N consultas nesta etapa" (`gitHubRequestCount` do
  [github-api-client.ts](../../tools/github-reviewer/src/github-api-client.ts)).

## Leituras reaproveitadas pelo QA (DEV-0284)

Decisão do Tito em 05/12/2026: o QA não relê da API o que o Code Review do mesmo run já leu.

- O Code Review grava `agent-review-inputs.json` no próprio artefato (`agent-code-review-<run>`), ao lado do
  `agent-result.json`. O pacote leva o repositório, o número do PR, o HEAD, a base, o `contextHash`, o sha256 das
  entradas e as entradas lidas (diff, arquivos, vault, checks e configuração do CI)
  ([agent-review-inputs-pack.ts](../../tools/github-reviewer/src/agent-review-inputs-pack.ts)). Nada de token ou
  credencial: só o que já vai ao modelo.
- O QA recebe o caminho em `REVIEW_INPUTS_PACK_PATH` e relê só o Pull Request. Ele usa o pacote quando o
  repositório, o PR, o HEAD e a base batem, as entradas estão íntegras e o `contextHash` recalculado com o PR atual é
  o mesmo do Code Review (`acceptReviewInputsPack`). Descrição alterada depois do Code Review muda a impressão.
- Sem o pacote, ou com qualquer divergência, o QA lê tudo da API como antes e escreve o motivo no log ("Entradas do
  Code Review recusadas (outro HEAD): leitura da API."). A conferência da revisão formal do Code Review no mesmo HEAD
  continua igual.
- O ganho aparece no "GitHub API: N consultas nesta etapa" do QA.
- DEV-0286: todas as leituras de entradas passam por `loadReviewInputsReusing`. O Quality Gate e as três publicações
  recebem o mesmo pacote (`REVIEW_INPUTS_PACK_PATH`), e a conferência final de cada etapa ou publicação reaproveita a
  leitura feita no início da mesma execução quando o PR, o HEAD e a base são os mesmos. O `contextHash` continua
  recalculado com o Pull Request relido, então mudança de título, descrição, HEAD ou base é detectada como antes. As
  publicações também escrevem "GitHub API: N consultas nesta publicação".

## Cota da API dos agentes (DEV-0274)

O `github.token` do Actions tem 1.000 requisições por hora para o repositório inteiro, divididas com o CI, o
Merge Readiness e o quadro. Com dois PRs em revisão ao mesmo tempo, a cota acabava no meio da hora, e o Code Review,
o QA ou a publicação respondiam 403 até a hora virar (02/12/2026).

- O **Code Review** e o **QA** geram no próprio job um token de instalação do GitHub App
  (`actions/create-github-app-token`), com cota própria de pelo menos 5.000 por hora. Ele é só de leitura (contents,
  pull-requests, checks, actions e issues), vale só para este repositório e expira em 1 hora.
- O token nunca chega ao modelo: o Claude recebe só a lista fechada do `claudeEnvironment`
  ([claude-cli-agent.ts](../../tools/github-reviewer/src/claude-cli-agent.ts)), e um teste prova isso.
- As **publicações** leem com o token de instalação que já geram para escrever: sem `GITHUB_TOKEN` no passo, o
  [agent-publish-cli.ts](../../tools/github-reviewer/src/agent-publish-cli.ts) usa
  `contextToken = process.env.GITHUB_TOKEN?.trim() || session.installationToken`, e a sessão do App vem de
  `createGitHubInstallationSession` no mesmo arquivo. Os segredos do App (`FITHUB_APP_ID`,
  `FITHUB_APP_INSTALLATION_ID` e `FITHUB_APP_PRIVATE_KEY`) continuam nos três passos de publicação.
  As mesmas credenciais, sem `contextToken`, vão para três pontos, e todos caem no token de instalação:
  - o [github-report-publisher.ts](../../tools/github-reviewer/src/github-report-publisher.ts) (modo `report` do QA,
    do Quality Gate e do Code Review INCONCLUSIVE): `contextToken = this.options.contextToken || installationToken`;
  - o [approval-checklist.ts](../../tools/github-reviewer/src/approval-checklist.ts) (`syncApprovalCheckbox`):
    `contextToken = options.credentials.contextToken?.trim() || session.installationToken`;
  - o `createGitHubInstallationSession` do [github-api-client.ts](../../tools/github-reviewer/src/github-api-client.ts),
    que gera a sessão só com `appId`, `privateKey` e `installationId` e não lê o `contextToken`.
- O **Quality Gate** continua com o `github.token`, porque o job dele não tem secrets (consolidação determinística
  isolada) e faz poucas leituras. O **Merge Readiness** também, porque o App não tem escrita em statuses.
- Fonte: [agent-orchestration.yml](../../.github/workflows/agent-orchestration.yml) e o teste
  [workflow-contract.test.mjs](../../tools/github-reviewer/test/workflow-contract.test.mjs).
- **Qual cota acabou (DEV-0281):** a cota do App é por instalação. Leituras e publicações dos dois PRs saem dela.
  - Em 403 e 429, o `GitHubApiError` do
    [github-api-client.ts](../../tools/github-reviewer/src/github-api-client.ts) traz o detalhe de `describeQuota`,
    lido dos cabeçalhos `x-ratelimit-*` e `retry-after`.
  - O detalhe é um destes três: "cota core esgotada até 23:05 UTC", "limite secundário, nova tentativa em 60s" ou
    "cota core com 4200 restantes: não é cota".
  - O Merge Readiness repete o detalhe na limitação ("HTTP 403, cota ...").
  - Token, URL e corpo da resposta não entram. Sem cabeçalho de cota, a mensagem continua só com o status.
  - Diante de um 403, leia esse detalhe antes de disparar de novo: cada novo disparo gasta a cota que está faltando.

## Contexto dos agentes

Os agentes recebem os arquivos alterados, este vault (índice, estado atual e as
notas que o `context-map.json` liga aos caminhos alterados) e os arquivos que essas
notas citam. **Para o bot confirmar uma regra que está no código, a nota que trata
dela precisa citar o arquivo**, como esta faz.

- **Orçamento do vault** (160 itens e 650 KB, `MAX_VAULT_ITEMS` e `MAX_VAULT_BYTES`): sempre com corpo inteiro, e
  a revisão aborta se não couberem, ficam o índice, o estado atual, o `context-map.json`, as notas que o PR altera,
  as notas das rotas e as notas que uma nota alterada linka, além da evidência do GitHub citada por nota alterada.
  A nota alcançada só por link a partir de nota que o PR não altera (DEV-0352), a fonte que uma nota cita e a
  evidência citada só por nota não alterada podem ceder o corpo: no aperto, viram um marcador com caminho, tamanho
  e SHA-256. Os links de uma nota que entrou como marcador não são seguidos, no carregador nem no prompt.
- Fonte: [vault-context.ts](../../tools/github-reviewer/src/vault-context.ts)

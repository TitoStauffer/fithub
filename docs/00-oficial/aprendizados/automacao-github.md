# Aprendizados — automação do GitHub (workflows, runner, bots)

Bugs reais do épico W0 e como não repeti-los. Formato no [README](README.md).

## concorrencia-pendente-cancelada

**Regra:** num grupo de `concurrency` do GitHub Actions, só existe **uma** execução pendente; a
seguinte substitui e cancela a anterior. Workflow que processa um item por evento perde itens.
Faça cada execução idempotente e varrendo **todo** o trabalho pendente, não só o do evento.

### Ocorrências

- **Revisão:** bug de validação — DEV-0120 (#126) · **PR:** #127 · **SHA:** `7589ca9`
  - **Impacto:** 3 issues abertas juntas; a do meio ficou sem chave DEV.
  - **Correção:** `issue-key.yml` numera todas as issues abertas sem chave a cada execução.
  - **Prevenção:** teste real com 3 issues em sequência rápida.
- **Revisão:** Code Review do PR #180, no SHA `72669b4` (MEDIUM: publicação de imagens pelo diff de um push) — DEV-0017 (#9) · **PR:** #180
  - **Impacto:** a escolha das imagens pelo diff `before...sha` deixaria sem imagem o serviço de um commit cujo run da master foi cancelado (outro push na fila) ou falhou. O deploy subiria uma imagem antiga, sem aviso.
  - **Correção:** no push na master, o job `Publish Images` publica todos os serviços com a tag do SHA; cada run é idempotente. O diff por serviço fica só no PR, para validar o build.
  - **Prevenção:** ao criar um passo que reage a evento num grupo de `concurrency`, pergunte o que acontece se o run anterior for cancelado ou falhar. A resposta tem que ser "o próximo cobre".
- **Revisão:** bug de validação, no PR #363 (SHA `d96017d`), que deu origem à DEV-0190 (#368) · **PR:** o da DEV-0190
  - **Impacto:** o push e a saída do rascunho dispararam dois runs do CI no mesmo HEAD, e o grupo de concurrency cancelou o primeiro. O Merge Readiness leu o `Apps` cancelado como `FAILED` e publicou `BLOCKED`, com CI verde e Code Review e QA aprovados. O mesmo aconteceria em qualquer PR.
  - **Correção:** o `evaluateRequiredChecks` (`merge-readiness.ts`) releva o run `cancelled` quando outro run do mesmo check, do mesmo app e do mesmo SHA começou depois. Esse outro run continua avaliado por si, e falha, timeout ou ação pendente continuam bloqueando.
  - **Prevenção:** quem lê o resultado de um check também está do lado que recebe o cancelamento do grupo de concurrency. Um gate que exige "todos os runs do SHA verdes" precisa distinguir o run substituído do run que falhou. Enquanto não houver correção, `gh run rerun <run cancelado>` destrava.

## token-escopo-por-chamada

**Regra:** um token com escopo restrito (ex.: PAT só para o quadro) é usado **somente** nas chamadas
que precisam dele; leituras do repositório seguem com o `GITHUB_TOKEN`. Repositório privado exige
que o token consiga ler o recurso referenciado (issue) para usá-lo em outra API (quadro): `repo` +
`project` no PAT clássico.

### Ocorrências

- **Revisão:** bug de validação — DEV-0124 (#132) · **PR:** #133 · **SHA:** `8bbfab6`
  - **Impacto:** `project-status` falhou com 404 e depois `Could not resolve to a node`.
  - **Correção:** `GH_TOKEN="${PROJECT_TOKEN}"` só nas chamadas GraphQL do quadro; PAT recriado com
    `repo` e `project`; falha de acesso vira aviso, não PR vermelho.
  - **Prevenção:** documentação do secret em `.github/workflows/README.md`.

## runner-windows-git-msys

**Regra:** no runner self-hosted Windows, o PATH herdado pode trazer o git do MSYS2
(`C:\msys64\usr\bin`) antes do Git for Windows; o git do MSYS2 não aplica a credencial que o
`actions/checkout` grava e cai no prompt de usuário. O runner põe o Git for Windows à frente.

### Ocorrências

- **Revisão:** bug de validação — DEV-0125 (#139), orquestração 44962392217 · **PR:** #140 · **SHA:** `ff02a9d`
  - **Impacto:** `could not read Username for 'https://github.com'` no checkout; nenhum agente rodou.
  - **Correção:** `Set-RunnerEnvironment` coloca `%ProgramFiles%\Git\cmd` logo depois do pwsh.
  - **Prevenção:** teste da ordem do PATH em `test-runner-scripts.ps1`.

## runner-windows-longpaths

**Regra:** Git for Windows respeita o limite de 260 caracteres sem `core.longpaths`. Ligue-o no
ambiente do runner (`GIT_CONFIG_*`), sem alterar a configuração global do usuário.

### Ocorrências

- **Revisão:** bug de validação — DEV-0126 (#141), orquestração 44964790517 · **PR:** #142 · **SHA:** `14813d4`
  - **Impacto:** `Filename too long` em `docs/02-use-cases/...` no checkout.
  - **Correção:** `GIT_CONFIG_COUNT/KEY_0/VALUE_0` com `core.longpaths=true` no processo do runner.
  - **Prevenção:** teste das variáveis em `test-runner-scripts.ps1`.

## evidencia-checks-volateis

**Regra:** os agentes precisam ver todos os checks do HEAD que comprovam critérios, mas checks da
própria automação que reexecutam por evento (`Sincronizar quadro`, `Validate PR metadata`,
`Review event relay`) ficam fora: a reexecução no meio da orquestração muda a impressão digital do
contexto entre as etapas.

### Ocorrências

- **Revisão:** relatório de QA do PR #138 — DEV-0128 (#144) · **PR:** #145 · **SHA:** `16b6b8d`
  - **Impacto:** QA `INCONCLUSIVE` porque o check `Verificar GitHub App` não chegou às evidências.
  - **Correção:** `summarizeCheckRunEvidence` inclui tudo menos `CONTEXT_EXCLUDED_CHECKS`.
  - **Prevenção:** teste de inclusão/exclusão em `agent-review-inputs.test.mjs`.

## powershell-lista-vazia-vira-null

**Regra:** função PowerShell que devolve lista vazia devolve `$null`, e `@($null).Count` é **1**.
Envolva o resultado em `@(...)` ao atribuir (`$x = @(Funcao ...)`).

### Ocorrências

- **Revisão:** teste novo antes do merge — DEV-0008 (#114) · **PR:** #134 · **SHA:** `cfa18ba`
  - **Impacto:** com só o runner irmão (CashIn) rodando, o runner do fithub recusaria iniciar
    (`foreign-listener`). Pego pelo teste novo antes do merge.
  - **Correção:** `$state.Foreign = @(Remove-SiblingListener ...)`.
  - **Prevenção:** teste do listener irmão em `test-runner-scripts.ps1`.

## scripts-shell-precisam-de-lf

**Regra:** com `core.autocrlf=true`, scripts `sh` e hooks recebem CRLF no checkout do Windows e
quebram. Fixe `eol=lf` no `.gitattributes` para `.githooks/*` e `*.sh`.

### Ocorrências

- **Revisão:** aviso do git no commit — DEV-0130 (#147) · **PR:** #148 · **SHA:** `d9e4ca3`
  - **Impacto:** o git avisou que converteria `.githooks/pre-push` para CRLF no próximo checkout
    (`autocrlf=true`); com CRLF o `sh` do hook quebra. Corrigido antes do merge.
  - **Correção:** regras `eol=lf` no `.gitattributes`.
  - **Prevenção:** `git ls-files --eol .githooks` mostra `i/lf w/lf`.


## hook-precisa-modo-executavel

**Regra:** hook ou script que o git executa precisa estar em `100755` no índice. Recolocar o arquivo
no índice (`git rm --cached` + `git add`) no Windows volta o modo para `100644`, e fora do Windows o
git ignora o hook em silêncio. Marque com `git update-index --chmod=+x` e teste o modo.

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/148#pullrequestreview-6009201174 · **PR:** #148 · **SHA:** `d9e4ca3`
  - **Impacto:** HIGH no Code Review — em Linux/macOS o hook não rodaria e o push direto na master passaria.
  - **Correção:** `git update-index --chmod=+x .githooks/pre-push .githooks/test-pre-push.sh`.
  - **Prevenção:** `test-pre-push.sh` falha se `git ls-files -s` não mostrar `100755`.

## bot-so-confirma-o-que-o-vault-cita

**Regra:** o Code Review recebe os arquivos alterados, o vault e os arquivos que as notas do vault
**citam**. Um PR que afirma algo sobre código não alterado (ex.: "o classificador já faz isso") só é
confirmável se uma nota ligada pelo `context-map.json` citar esse código. Sem isso, o resultado é
`INCONCLUSIVE`, não aprovação.

### Ocorrências

- **Revisão:** relatório INCONCLUSIVE do Code Review no PR #153 (duas rodadas) — DEV-0133 (#152) · **PR:** #153
  - **Impacto:** PR correto ficou bloqueado; o bot não tinha `review-track.ts` nem o teste no contexto.
  - **Correção:** nota `docs/00-oficial/revisao-automatizada.md` cita o código do reviewer e entra pela
    rota de `AGENTS.md`/`tools/**` no `context-map.json`.
  - **Prevenção:** regra registrada na própria nota (seção "Contexto dos agentes").
- **Revisão:** relatório INCONCLUSIVE do Code Review no PR #287 (SHA `237b51e`) — DEV-0103 (#95) · **PR:** #287
  - **Impacto:** o PR afirmava que o termo de consentimento é idêntico ao `ConsentTerms.CURRENT_TEXT`, mas nenhuma nota citava o arquivo; o critério ficou sem evidência no trilho leve, onde o Code Review é a única conferência.
  - **Correção:** o `termo-de-consentimento.md` cita o `ConsentTerms.java` por link relativo.
  - **Prevenção:** documento do vault que afirma igualdade com código cita esse código por link relativo.
- **Revisão:** https://github.com/TitoStauffer/fithub/pull/566#issuecomment-7486990786 (INCONCLUSIVE duas vezes, um LOW) — DEV-0243 (#449) · **PR:** #566
  - **Impacto:** o PR afirmava que todo método de teste do account-service estava em inglês e que os manifestos continuavam válidos, mas o bot só via as 8 classes alteradas; no trilho leve, os critérios ficaram sem evidência. O LOW: `theNutricionistaType...` manteve uma palavra em português, que a varredura (duas palavras em português por nome) não pegou.
  - **Correção:** citar as classes fora do diff numa nota alterada não bastou: na segunda rodada o orçamento de contexto cortou cinco delas. O check [check-test-names.mjs](../../../tools/repo-checks/check-test-names.mjs) (DEV-0296, PR #570) passou a conferir no CI os nomes de teste das pastas do passo `Check test names` e o `-Dtest=` de todos os manifestos; este PR acrescenta `services/account-service` ao passo. O método `theNutricionistaType...` virou `theNutritionistTypeBecomesNutritionistInTheEvent`.
  - **Prevenção:** afirmação sobre um diretório inteiro ou sobre todos os manifestos se prova com uma verificação do CI, não com citações (que o orçamento de contexto corta); a lista de palavras do check pega a palavra em português sozinha.

## aprovacao-vale-so-para-o-head

**Regra:** marca de aprovação (checkbox, relatório, revisão) vale para um SHA. Quando entra commit
novo, o que foi marcado para o SHA anterior é desmarcado, sem apagar a aprovação que o agente já deu
ao SHA novo (o reset pode chegar depois dela).

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/138#pullrequestreview-6009185188 — DEV-0132 (#151) · **PR:** #154 · **SHA:** `31666d3`
  - **Impacto:** o PR #138 declarava Code Review e QA aprovados para um HEAD que ainda não tinha sido revisado.
  - **Correção:** workflow `approval-reset` no `synchronize`, preservando a aprovação do bot que já vale
    para o HEAD atual, relendo o PR antes de gravar e paginando as leituras.
  - **Prevenção:** testes das guardas em `test/approval-reset.test.mjs`, cada uma provada por mutação.

## runner-reregister-precisa-limpar-registro-local

**Regra:** `config.cmd --replace` substitui o registro do runner **no GitHub**, mas o `config.cmd` recusa
reconfigurar enquanto o registro local (`.runner`, `.credentials`, `.credentials_rsaparams`) existe.
Reregistrar exige remover esses arquivos antes, com o runner parado. Para só reiniciar ou mover o
runner, rode o instalador sem `-Reregister`.

### Ocorrências

- **Revisão:** bug de uso — reinstalação do runner pelo Tito em 22/11/2026, DEV-0135 (#158) · **PR:** #159 · **SHA:** `01130ab`
  - **Impacto:** `install-runner.ps1 -Reregister` falhava com "Cannot configure the runner because it is already configured".
  - **Correção:** `Clear-RunnerRegistration` antes de `Register-Runner` quando `-Reregister`.
  - **Prevenção:** testes funcional e estático em `test-runner-scripts.ps1`, provados por mutação.

## agentes-locais-instalam-em-pasta-virtualizada

**Regra:** comandos executados de dentro do app desktop do Claude podem ter `%LOCALAPPDATA%`
redirecionado para `AppData\Local\Packages\Claude_*\LocalCache\Local`. Instalação de serviço de
máquina (runner, atalho de inicialização) é feita num PowerShell comum, fora do app.

### Ocorrências

- **Revisão:** observado nos logs da orquestração 44964790517 (pasta de trabalho em `Packages\Claude_*`) — DEV-0008 (#114) e DEV-0135 (#158) · **PR:** #159 (README do runner) · **SHA:** `01130ab`
  - **Impacto:** o runner instalado de dentro do app ficou offline quando a sessão do app reiniciou.
  - **Correção:** runner reiniciado pelo instalador num PowerShell comum (sem `-Reregister`); voltou
    online a partir de `%LOCALAPPDATA%\FitHubGithubRunner` e rodou os bots do PR #159.
  - **Prevenção:** README do runner orienta instalar e reiniciar fora do app.

## testes-de-script-independentes-do-sistema

**Regra:** testes de script que rodam no Windows (local) e no Linux (CI) não podem depender de
ordenação de texto (`Sort-Object`), separador de caminho ou índice fixo do `PATH`: compare conjuntos e
verifique presença.

### Ocorrências

- **Revisão:** CI do PR #159 (job `GitHub Reviewer`, Linux) — DEV-0135 (#158) · **PR:** #159 · **SHA:** `01130ab`
  - **Impacto:** teste falhou no Linux com a função correta; os bots nem rodaram (CI vermelho).
  - **Correção:** comparação do conjunto de arquivos restantes.
  - **Prevenção:** esta regra.
- **Revisão:** CI do PR #140 (índice `[1]` do `PATH` estourou no Linux) — DEV-0125 (#139) · **PR:** #140 · **SHA:** `ff02a9d`
  - **Impacto:** teste do Git for Windows no PATH falhou no Linux.
  - **Correção:** verificação por presença (`-contains`).
  - **Prevenção:** esta regra.

## diff-e-lista-de-arquivos-tem-teto-no-github

**Regra:** o GitHub recusa o diff completo de PRs acima de 300 arquivos (HTTP 406) e corta a lista
`/pulls/N/files` em 3000 arquivos. Quem depende deles monta o diff a partir da lista e confere a lista
contra o total do PR (`changed_files`), falhando fechado se não bater ou se o total faltar no teto.

### Ocorrências

- **Revisão:** orquestração do PR #162 (Agent Code Review: `GitHub API request failed (406)`) — DEV-0137 (#163) · **PR:** #164
  - **Impacto:** PR de 1.448 arquivos (remoção de docs) ficou sem revisão; o mesmo travaria PRs de esqueleto do E0.
  - **Correção:** `readPullRequestDiff` trata o 406 e `synthesizeDiffFromFiles` monta o diff da lista; removidos acima do limite entram só pelo caminho.
  - **Prevenção:** testes de 406, removidos acima do limite e alterados acima do limite, provados por mutação.
- **Revisão:** https://github.com/TitoStauffer/fithub/pull/164#pullrequestreview-6009778773 (HIGH: lista cortada em 3000) — DEV-0137 (#163) · **PR:** #164
  - **Impacto:** acima de 3000 arquivos a revisão seria parcial e o trilho poderia sair leve indevidamente.
  - **Correção:** comparação com `changed_files` e falha fechada quando o total falta e a lista está no teto.
  - **Prevenção:** testes de total divergente e de total ausente no teto, provados por mutação.
- **Validação:** orquestração do PR #162, run 44979145343 (Agent Code Review: `Pull Request diff exceeds the supported review size.`) — DEV-0138 (#167) · **PR:** #168
  - **Impacto:** com 1440 removidos, o cabeçalho de 5 linhas por arquivo no diff sintetizado passou do teto de 350.000 caracteres e o PR ficou sem revisão.
  - **Correção:** removidos viram um bloco compacto no início do diff sintetizado, uma linha por caminho.
  - **Prevenção:** teste de 1440 removidos com caminhos longos abaixo do teto e teste da posição do bloco frente ao `sanitizeAgentDiff`, provados por mutação. Ao mudar o formato de uma entrada do modelo, meça o pior caso contra todos os tetos da cadeia, não só o limite da API.
- **Validação:** orquestração do PR #162, run 44982067949 (Agent Code Review `INCONCLUSIVE`: cobertura exigia ~1450 arquivos, schema aceita 200) — DEV-0140 (#172) · **PR:** #173
  - **Impacto:** nenhuma resposta do modelo conseguia aprovar um PR com mais de 200 arquivos, mesmo sem bloqueio no conteúdo.
  - **Correção:** acima de 200 arquivos, os removidos saem da matriz de cobertura (`reviewCoverageFiles`); o trilho continua usando a lista completa.
  - **Prevenção:** testes da seleção no limite, do Coordinator com remoção em massa e da classificação do trilho, provados por mutação. Um teto de schema e a regra que o consome precisam ser testados juntos, no pior caso.

## diff-por-caminho-sem-renomeacao

**Regra:** quem decide o que verificar pelos caminhos alterados (filtro de CI, trilho de revisão)
lê o diff com `git diff --name-only --no-renames -z` e separa por `\0`. Com a detecção de renomeação,
padrão do git, um arquivo movido aparece só pelo caminho novo, e a área de onde ele saiu fica sem
verificação. Sem `-z`, o `core.quotePath` põe entre aspas e escapa caminhos com acento, aspas ou
quebra de linha, e o prefixo da área não casa. Teste a regra com um repositório git de verdade: um
`git mv` para fora da área e um arquivo com acento, com `core.quotePath` explícito.

### Ocorrências

- **Revisão:** https://github.com/TitoStauffer/fithub/pull/179#pullrequestreview-6011325578 (MEDIUM: falso verde no detector de áreas) — DEV-0016 (#8) · **PR:** #179
  - **Impacto:** mover um arquivo de `services/` para fora das áreas deixaria o `Java Services`, check exigido, verde sem compilar o serviço que perdeu a classe. A quebra só apareceria no push da `master`, depois do merge.
  - **Correção:** `changedFiles` em `tools/repo-checks/ci-changes.mjs` usa `--no-renames`; o caminho antigo e o novo entram na classificação.
  - **Prevenção:** teste com repositório git temporário e `git mv services/... legacy/...`, provado por mutação (sem `--no-renames` o teste falha).
- **Revisão:** Code Review do PR #179, rodada 2, no SHA `b801b56` (MEDIUM: caminho com acento entre aspas) — DEV-0016 (#8) · **PR:** #179
  - **Impacto:** uma migration como `V2__criação.sql` em `services/` sairia como `"services/...V2__cria\303\247\303\243o.sql"`, e o `Java Services` ficaria verde sem build.
  - **Correção:** `changedFiles` usa `-z` e separa a saída por `\0`.
  - **Prevenção:** teste com repositório temporário, `core.quotePath=true` e `services/a/V2__criação.sql`, provado por mutação (sem `-z`, só ele falha).

## lockfile-do-gerenciador-em-uso

**Regra:** a ferramenta herdada de outro repositório trata os arquivos gerados do gerenciador de
pacotes que **este** repositório usa. O reviewer do CashIn só resumia `package-lock.json` (npm); no
FitHub, com pnpm, o `pnpm-lock.yaml` entrava cru no diff e no contexto. Ao adotar ou trocar gerenciador
(pnpm, Maven Wrapper, Gradle), confira cada lugar que reconhece arquivo gerado pelo nome. Leitor
feito à mão (sem parser completo) para conteúdo não confiável só é seguro se **falhar fechado em
qualquer linha fora do formato conhecido**: ignorar em silêncio o que não reconhece é como o atacante
esconde a entrada que importa.

### Ocorrências

- **Validação:** orquestração do PR #183, run 45018246655 (Agent Code Review: `Pull Request diff exceeds the supported review size.`) — DEV-0142 (#184) · **PR:** #185
  - **Impacto:** o Expo levou o `pnpm-lock.yaml` a 416 KB. O diff do PR #183 ficou com 443.670 caracteres, 421.720 do lockfile, contra o teto de 350.000, e o PR ficou sem revisão. Todo PR de dependência de app travaria igual.
  - **Correção:** `summarizePnpmLockfile` lê o formato 9 por linha, sem dependência nova, e falha fechado em outra versão. A seção do diff vira marcador com hash, como no npm.
  - **Prevenção:** teste com o lockfile real do repositório, entradas hostis, versão desconhecida e leitura raw acima de 1 MB, provado por mutação.
- **Revisão:** Code Review do PR #185, no SHA `77b7f30` (HIGH: pacote escondido do resumo do pnpm) — DEV-0142 (#184) · **PR:** #185
  - **Impacto:** linha fora do formato na seção `packages:` era ignorada. Isso incluía entrada flow na linha da chave, chave complexa e comentário, e também campo da `resolution` com chave entre aspas. Um tarball de outro host sumia do resumo, que diria "nenhuma anomalia".
  - **Correção:** toda linha da seção é chave nua, propriedade com 4 ou mais espaços ou vazia; o resto lança erro. A `resolution` só aceita campos nus de uma lista fixa (`integrity`, `tarball`, `type`, `repo`, `commit`, `directory`, `path`), sem repetição.
  - **Prevenção:** um teste com cada forma recusada (flow, `?`, comentário, aspas, campo desconhecido, bloco, repetição, recuo, tabulação), provado por mutação de cada guarda.
- **Revisão:** Code Review do PR #185, rodada 2, no SHA `4dbf40d` (HIGH: quebra de linha que só o YAML enxerga; LOW: merge key `<<`) — DEV-0142 (#184) · **PR:** #185
  - **Impacto:**
    - **Quebra escondida:** um CR solto é quebra de linha para o js-yaml do pnpm, mas não para o leitor, que só separava por `\n`/`\r\n`. Dava para pôr um pacote inteiro dentro de uma linha de propriedade ignorada.
    - **Merge key:** a chave `<<` fundia outro mapa na seção e escondia nome e tarball dos pacotes fundidos.
  - **Correção:**
    - CR fora de `\r\n`, NEL, LS, PS e todo controle além de `\t` e `\n` lançam erro antes da leitura.
    - Toda chave de pacote precisa ser `nome@versão`.
  - **Prevenção:** compare o que o leitor considera "linha" com o que o parser de verdade considera. Os testes cobrem CR solto, U+0085, U+2028, U+2029, U+000B, U+0000 e `<<`, e o CRLF continua aceito.
- **Revisão:** Code Review do PR #185, rodada 3, no SHA `61cfd01` (HIGH: comentário na coluna 0 e valor em várias linhas) — DEV-0142 (#184) · **PR:** #185
  - **Impacto:** um comentário na coluna 0 não encerra o mapa no YAML, mas tirava o leitor da seção `packages:`. Os pacotes seguintes sumiam do resumo. Um escalar entre aspas ou uma coleção flow que continuassem na linha seguinte abriam o mesmo caminho.
  - **Correção:** no arquivo inteiro, a coluna 0 só aceita chave de nível superior ou `---`, e toda linha fecha na própria linha as aspas e as coleções flow que abre (`closesOnItsOwnLine`).
  - **Prevenção:** três rodadas acharam três formas de dessincronizar o leitor do parser. A regra geral é a da seção: o leitor feito à mão define uma gramática pequena (linha a linha, sem continuação) e recusa tudo fora dela, em vez de tentar reconhecer o que é perigoso. Os testes cobrem coluna 0 (comentário, `-`, `...`, diretiva, chave entre aspas) e valores abertos (aspas, `{`, `[`, `]` sobrando).
- **Revisão:** Code Review do PR #185, no SHA `af08fbe` (LOW: propriedade do pacote que não é chave nua) — DEV-0143 (#186) · **PR:** #357
  - **Impacto:** com recuo 4, só a linha que começava com `resolution` era conferida. `"resolution"`, `? resolution` e `<<: {resolution: ...}` são a `resolution` para o YAML do pnpm, mas não para o leitor. O pacote aparecia como `(no resolution)`, sem o tarball de verdade.
  - **Correção:** toda propriedade com recuo 4 é chave nua (`^ {4}[A-Za-z][A-Za-z0-9_-]*:( |$)`), e o resto lança erro.
  - **Prevenção:** a gramática pequena vale em cada nível de recuo, não só no das chaves de pacote. Os testes cobrem aspas, `?` e `<<` no recuo 4.
- **Revisão:** Code Review do PR #357, no SHA `c315a04` (LOW: bloco do pacote em recuo maior) — DEV-0143 (#186) · **PR:** #357
  - **Impacto:** para o YAML, a primeira propriedade define o recuo do bloco do pacote. Com o bloco inteiro no recuo 6, a `resolution` valia para o pnpm, e o leitor, que só conferia o recuo 4, a ignorava.
  - **Correção:** a primeira propriedade de cada pacote precisa estar no recuo 4, e o resto lança erro.
  - **Prevenção:** o leitor não presume o recuo que o gerador costuma usar: ele fixa o recuo que aceita e recusa o resto, como faz com a forma das chaves.

## mutante-precisa-de-execucao-de-base

**Regra:** prova por mutação só vale se o comando **passa sem o mutante**. Sem a execução de base, um
comando que já falha (teste com nome errado, arquivo inexistente, teste quebrado) "mata" qualquer
mutante e o manifesto vira evidência falsa. Falha ao executar (executável ausente, timeout, sinal) é
erro, nunca mutante morto.

### Ocorrências

- **Revisão:** Code Review do PR #188, no SHA `222f244` (HIGH: KILLED sem execução de base) — DEV-0116 (#120) · **PR:** #188
  - **Impacto:** `-Dtest=NomeErrado` ou um executável ausente no runner deixariam o job verde com todos os mutantes "mortos". Com o AGENTS aceitando o manifesto como prova, os bots aceitariam essa evidência até para guarda de vínculo.
  - **Correção:** `runManifests` roda cada comando distinto sem mutante e exige status 0 (`BASELINE_FAILED` se não). `defaultRun` lança em erro de execução, e o mutante vira `COMMAND_ERROR`.
  - **Prevenção:** testes de base que falha, comando que não executa e executável ausente, além dos mutantes M8 e M9 do próprio manifesto da DEV-0116.

## detector-liga-a-area-que-le-o-arquivo

**Regra:** o detector de áreas do CI (`tools/repo-checks/ci-changes.mjs`) decide pelo caminho alterado,
mas um teste pode ler arquivo de outra área. Quando um teste da área A lê um arquivo da área B, o
matcher de A inclui o caminho desse arquivo. Senão, mudar só o arquivo deixa o check exigido de A verde
sem conferir, e a quebra só aparece no push da `master`, que roda tudo.

### Ocorrências

- **Revisão:** Code Review do PR #187, no SHA `1b1dff6` (MEDIUM: falso verde entre Java e apps) — DEV-0022 (#14) · **PR:** #187
  - **Impacto:**
    - O teste de esqueleto (Java) compara o OpenAPI com `packages/api-types/openapi/`, mas mudar só esse JSON não ligava o `Java Services`.
    - O teste do `api-types` lê os `services/*/Dockerfile`, mas mudar só um deles não ligava o `Apps`.
  - **Correção:** `OPENAPI_CONTRACT` no matcher `java` e `SERVICE_DOCKERFILE` no matcher `apps`.
  - **Prevenção:** teste de classificação para cada leitura cruzada, provado por mutação. Ao escrever um teste que lê arquivo fora do próprio módulo, ajuste o detector no mesmo PR.
- **Revisão:** Code Review do PR #421, no SHA `c06fa20` (MEDIUM: falso verde entre apps e infra) — DEV-0218 (#411) · **PR:** #421
  - **Impacto:** o `infra/keycloak/realm.test.mjs`, do job `Local Infrastructure`, passou a importar `packages/design-tokens/src/index.ts` para conferir as cores e os cantos do tema. Um PR que mudasse só a paleta ligava o `Apps` e deixava o `Local Infrastructure` verde sem rodar a comparação.
  - **Correção:** `DESIGN_TOKENS` no matcher `infra` de `ci-changes.mjs`, com o caso no `ci-scripts.test.mjs` e o mutante M8 da DEV-0218.
  - **Prevenção:** a regra já dizia o que fazer, mas a leitura cruzada entrou por `import()` dentro de um teste, e não por `readFileSync`. Ao revisar um teste próprio, procurar também `import(` e `import ... from` com caminho que sai do módulo (`../`).
- **Revisão:** Code Review do PR #688, no SHA `e625b2b` (MEDIUM: falso verde entre docs e apps) — DEV-0355 (#686) · **PR:** #688
  - **Impacto:** a landing (`apps/landing`) importa `docs/00-oficial/legal/politica-de-privacidade.md` e
    `termos-de-uso.md` para gerar as páginas legais, e o `render.test.tsx` confere o resultado. Um PR que mudasse só
    um desses textos não ligava o `Apps`: o build e o teste da landing ficariam sem rodar.
  - **Correção:** `LEGAL_DOCS` no matcher `apps` de `ci-changes.mjs`, com o caso no `ci-scripts.test.mjs` e o mutante
    M17 da DEV-0355.
  - **Prevenção:** a leitura cruzada pode sair de `docs/`, que nenhuma área cobre. Ao importar arquivo com `?raw` ou
    por caminho fora do workspace, procurar o caminho no `ci-changes.mjs` no mesmo PR.

## cache-de-action-nao-serve-em-runner-persistente

**Regra:** job no runner self-hosted não usa o cache de dependências das actions (`cache: npm` do
`setup-node` e parecidos). O runner é persistente: as dependências e o cache do gerenciador já estão no
disco. A action salva o diretório **global** de cache do usuário da máquina, que pode ter gigabytes, e
baixa e descompacta tudo a cada job. Ao mudar um workflow, confira a duração de cada passo numa execução
real, não só se ela passou.

### Ocorrências

- **Validação:** execução 45171542100 da orquestração, em 23/11/2026 — DEV-0154 (#216) · **PR:** o desta correção (DEV-0154)
  - **Impacto:** o `Setup Node.js` levava cerca de 16 minutos em cada etapa com modelo (Code Review e QA),
    restaurando um cache de 1,5 GB, contra 3 a 4 minutos do modelo. Eram cerca de 32 minutos por PR, numa
    fila serial.
  - **Correção:** `package-manager-cache: false` e nenhum `cache` nos dois jobs do runner self-hosted; os jobs
    hospedados continuam com o cache.
  - **Prevenção:** teste de contrato do workflow (`keeps the npm cache off the self-hosted jobs`), provado pelos
    mutantes M1 e M2 de `mutations/DEV-0154.json`.

## repositorio-maven-entre-versoes-do-maven

**Regra:** um repositório Maven preenchido por uma versão do Maven e lido por outra (o do runner e o da imagem, por
exemplo) pode não valer como cache. O Maven 3.10 grava em `_remote.repositories` a chave do repositório com um hash
(`central-<hash>`), e o 3.9 lê isso como outro repositório: o artefato fica "present, but unavailable" e o Maven vai
buscá-lo de novo na rede, onde o 429 aparece. Quem passa um repositório pronto para outro Maven roda esse Maven
offline e sem o registro de origem (`-o -Daether.enhancedLocalRepository.trackingFilename=<outro nome>`), e prova com
um build sem rede.

### Ocorrências

- **Bug de validação:** CI do PR #359, `Build service images`, com o modo offline novo (`present, but unavailable ...
  has not been downloaded from it before`) — DEV-0186 (#353) · **PR:** #359
  - **Impacto:** sem o modo offline, o build das imagens no PR ia ao Maven Central por artefatos que já tinha, e o
    Central às vezes respondia 429.
  - **Correção:** com o repositório do job, os Dockerfiles rodam o Maven com `-o` e ignoram o `_remote.repositories`.
  - **Prevenção:** esta regra, o teste dos Dockerfiles (mutantes M1 e M4 de `mutations/DEV-0186.json`) e a prova
    local com as chaves do 3.10 e `--network=none`.

## tamanho-do-pr-conta-o-arquivo-inteiro

**Regra:** além do limite de 32 arquivos, o Code Review lê cada arquivo alterado **inteiro** e só aceita até 500 KB
no total (`MAX_SOURCE_BYTES` em `tools/github-reviewer/src/agent-review-inputs.ts`); acima disso, falha fechado
com "Pull Request source files exceed the supported review context size". Um arquivo gerado grande conta inteiro,
mesmo com uma linha mudada. Antes do push, somar o tamanho dos arquivos alterados fora do vault e dividir o PR perto
de 500 KB. Desde a DEV-0289, os contratos gerados dos serviços (`packages/api-types/openapi/*-service.json` e
`packages/api-types/src/*-service.ts`) são a exceção: entram no contexto só pelo caminho, tamanho e SHA-256, e o
diff deles continua inteiro (o diff tem limite próprio de 350 KB).

### Ocorrências

- **Origem:** Agent Code Review da rodada 2 do PR #461 (DEV-0246, #458), em 01/12/2026 · **PR:** #461
  - **Impacto:** a correção de um LOW (descrição do 403) regravou o OpenAPI e os tipos do training e do nutrition,
    cerca de 390 KB, e o PR foi de cerca de 400 KB para 790 KB; o Code Review não rodou e o Merge Readiness ficou
    bloqueado.
  - **Correção:** a descrição do 403 e os arquivos gerados saíram do PR e foram para a DEV-0266.
  - **Prevenção:** antes do push, `git diff --name-only origin/master | grep -v docs/00-oficial` e somar `wc -c`
    dos que existem; perto de 500 KB, dividir.
- **Origem:** Code Review do PR #541 (DEV-0279), em 06/12/2026 · **PR:** da DEV-0289
  - **Impacto:** o Code Review falhou duas vezes com o mesmo erro: a mudança de contrato em dois serviços passava do
    limite só pelos arquivos gerados.
  - **Correção:** os contratos gerados entram no contexto como caminho, tamanho e SHA-256 (DEV-0289); o teste de cada
    serviço e o do api-types conferem que eles batem com o código.
  - **Prevenção:** `tools/github-reviewer/test/agent-review-inputs.test.mjs` e os mutantes de
    `mutations/DEV-0289.json`.

## cota-da-api-dos-agentes

**Regra:** o `github.token` do Actions tem 1.000 requisições por hora para o repositório inteiro, numa janela de 60
minutos contados da primeira requisição. As leituras pesadas dos agentes (diff, arquivos, evidências do CI) usam um
token de instalação do GitHub App, com cota própria, gerado no job, só de leitura e que nunca chega ao modelo. Um
403 em todos os PRs ao mesmo tempo, que some sozinho depois de um tempo, é cota esgotada, não permissão.

### Ocorrências

- **Bug de validação:** Agent Orchestration dos PRs #498 e #499 em 02/12/2026, runs 46879325572, 46880605250,
  46881065350, 46883655526, 46893334053 e 46894340912 — DEV-0274 (#500) · **PR:** #501
  - **Impacto:** com dois PRs em revisão ao mesmo tempo (a sessão da web em paralelo), o Code Review, o QA e as
    publicações responderam 403 por quase duas horas. Os merges travaram, e os redisparos manuais pioravam a cota.
  - **Correção:** o Code Review e o QA geram um token do App só de leitura, e as publicações leem com o token de
    instalação que já geravam; teste do `claudeEnvironment` e mutantes M1 a M4 de `mutations/DEV-0274.json`.
  - **Prevenção:** antes de rodar dois PRs em revisão ao mesmo tempo, confira que as leituras não dividem o
    `github.token`. Diante de 403 no Agent Orchestration, não redispare em seguida: espere a janela e combine a
    ordem entre as sessões.

## formato-do-modelo-normalizado-pela-automacao

**Regra:** o que a automação confere por texto no relatório do modelo (como o título `Code Review — <decisão>`) é
normalizado pela própria automação a partir do resultado estruturado, antes de gravar. Variação de pontuação do
modelo não pode travar a publicação; divergência de conteúdo (outra decisão) continua falhando fechado.

### Ocorrências

- **Bug de validação:** Agent Orchestration do PR #524 em 06/12/2026, run 47649399346 — DEV-0285 (#533) · **PR:**
  #534
  - **Impacto:** o Code Review aprovou, mas o relatório começava com `### Code Review: APPROVED`; o publicador só
    aceita travessão ou hífen e recusou a revisão formal. O QA não rodou e foi preciso disparar tudo de novo, com
    nova chamada ao modelo e mais consumo de cota.
  - **Correção:** `normalizeCodeReviewHeading` troca dois-pontos, hífen ou meia-risca pelo travessão quando a decisão
    do título é a mesma do resultado; testes e mutantes M1 a M6 de `mutations/DEV-0285.json`.
  - **Prevenção:** antes de exigir um texto exato no relatório do modelo, normalize na automação ou compare pelo
    campo estruturado.

## lista-de-snapshots-afeta-prs-abertos

**Regra:** a orquestração roda o código da `master`, mas lê cada arquivo de `CI_SNAPSHOT_PATHS` no HEAD do PR.
Arquivo acrescentado à lista não existe nas branches abertas antes disso. O 404 dessa leitura entra como snapshot
ausente, explícito para o modelo; qualquer outro erro continua falhando fechado.

### Ocorrências

- **Bug de validação:** Agent Orchestration do PR #499 em 02/12/2026, runs 46939930456 e 46948630345 — DEV-0275
  (#503) · **PR:** #532
  - **Impacto:** depois que a DEV-0273 pôs `tools/repo-checks/check-fragile-asserts.mjs` na lista, todo PR com
    branch anterior ao merge recebia 404, o Code Review abortava sem analisar nada e o Merge Readiness ficava em
    `INCONCLUSIVE` até alguém atualizar a branch com a `master`.
  - **Correção:** `loadCiSnapshots` transforma só o 404 do arquivo em snapshot `missing`, com o texto
    `MISSING_CI_SNAPSHOT` no lugar do conteúdo; testes do ausente e dos outros erros e mutantes M1 a M5 de
    `mutations/DEV-0275.json`.
  - **Prevenção:** ao mudar a lista de snapshots, lembre que ela vale para os PRs já abertos; o que o modelo recebe
    de um arquivo ausente é o aviso, e a prova do que rodou continua sendo o CI do próprio HEAD.

## check-heuristico-prova-so-o-que-a-lista-cobre

**Regra:** um check por lista (palavras, padrões) prova só o que a lista cobre. O PR que afirma "todo" sobre uma pasta
revisa à mão, antes de subir, o que o check não decide: no caso dos nomes de teste, a lista das palavras distintas de
todos os nomes. Cada palavra que escapou entra na lista, com caso de teste e mutante.

### Ocorrências

- **Revisão:** Code Review do PR #571, SHA `faec9ac` (MEDIUM e LOW) — DEV-0243 (#449) · **PR:** #571
  - **Impacto:** com o [check-test-names.mjs](../../../tools/repo-checks/check-test-names.mjs) verde, dois testes do
    client-service (`limitesDoPesoSaoAceitos`, `pollock3EPollock7DoHomem`) continuavam em português; o critério
    "todo método em inglês" foi marcado sem estar cumprido.
  - **Correção:** os dois nomes e `soAlergiaEIntoleranciaAlertam` (nutrition) renomeados, achados numa revisão à mão
    das 1.108 palavras distintas dos nomes dos quatro serviços e de `libs`; as palavras que escaparam entram na lista,
    com caso em [ci-scripts.test.mjs](../../../tools/repo-checks/ci-scripts.test.mjs) e o mutante M1 de
    `mutations/DEV-0243.json`.
  - **Prevenção:** esta regra.

## falha-do-reviewer-diz-o-motivo

**Regra:** o reviewer falha fechado, mas sempre dizendo o motivo. Leitura que não segue redirect trata o 3xx como
resposta (`redirect: 'manual'`) e vira erro com o status, sem repetir; o log da etapa mostra a causa do erro
(`error.cause`), sem URL nem token. Entrada nova que o PR pode trazer (link do vault para pasta, binário do app) tem
recusa clara antes da API ou caminho previsto, com teste e mutante, nunca um `fetch failed` genérico.

### Ocorrências

- **Revisão:** bug de validação — Code Review do PR #671 (DEV-0348, ícone do app), execução 49173863002, que deu
  origem à DEV-0350 (#673) · **PR:** o da DEV-0350
  - **Impacto:** o Code Review falhou três vezes seguidas só com `fetch failed`, sem diagnóstico, e falharia em
    qualquer PR que tocasse a mesma nota. Causas: o link `[marca/](marca/)` de uma nota do vault virou
    `GET /contents/<pasta>/`, que o GitHub responde com 302; o cliente proibia redirect com `redirect: 'error'`, o
    undici lançava um `TypeError` opaco (motivo `unexpected redirect` só no `cause`), a leitura era repetida três vezes
    e a CLI imprimia só a mensagem. Corrigido isso, o PR ainda pararia nos PNG e no ICO do ícone, recusados como
    binário.
  - **Correção:** o `vault-context.ts` recusa caminho terminado em `/` antes da API, com a mesma mensagem da pasta
    sem barra; o `github-api-client.ts` usa `redirect: 'manual'` nas leituras limitadas e transforma o 3xx em
    `GitHubApiError` ("redirected the request"), sem nova tentativa; o `agent-stage-cli.ts` imprime a causa, com URL
    e token removidos (`describeErrorForLog`). As imagens do app em caminhos fixos (`apps/mobile/assets/*.png`,
    `apps/web/public/*.png` e `*.ico`, com a assinatura do formato) entram como marcador com tamanho e SHA-256, como
    a fonte do tema da DEV-0222. Mutantes M1 a M15 de `mutations/DEV-0350.json`.
  - **Prevenção:** esta regra. Antes de um PR trazer tipo de arquivo novo (imagem, fonte, outro binário) ou link de
    nota para pasta, confira se o reviewer aceita; diante de `fetch failed` no Agent Orchestration, procure a causa no
    log antes de redisparar.

## orcamento-do-vault-guarda-o-que-o-pr-afirma

**Regra:** no contexto do vault, corpo obrigatório é só o que sustenta o que o PR afirma: as raízes, as notas que o PR
altera, as notas das rotas do `context-map.json` e as notas e evidências citadas por nota alterada. O que se alcança
só por link a partir de nota não alterada é orientação e pode virar marcador com tamanho e SHA-256. Regra nova que
torna algo obrigatório pelo tipo do arquivo, e não pelo caminho por que ele foi alcançado, faz o obrigatório crescer
com o vault e, um dia, aborta todo PR.

### Ocorrências

- **Revisão:** bug de validação — Code Review do PR #676 (DEV-0328), execução 49226102443, que deu origem à DEV-0352
  (#678) · **PR:** o da DEV-0352
  - **Impacto:** o Code Review abortou com "Vault context documents and evidence exceed the supported byte limit".
    Toda nota do vault tinha corpo obrigatório, e as rotas de `apps/**` e `services/**` puxam o PRD, o ENGENHARIA e
    os índices de aprendizados e ADRs, que linkam quase o vault inteiro: no #676 o obrigatório passava de 619 KB
    quando a revisão parou, e no #671 somava 596 KB de 650 KB. Qualquer PR de `apps/**` ou `services/**` deixaria de
    caber em um ou dois dias.
  - **Correção:** a nota alcançada só por link a partir de nota que o PR não altera tem corpo opcional e, no aperto,
    vira marcador próprio de nota; o status de cada item é guardado na admissão, e as notas alteradas são
    inspecionadas antes das rotas, para a nota linkada pelas duas entrar como obrigatória. Medido com o carregador
    sobre os PRs reais: o obrigatório caiu para 383 KB no #676 (a revisão não aborta mais) e para 321 KB no #671.
    Testes em `tools/github-reviewer/test/vault-context.test.mjs` e mutantes M1 a M8 de `mutations/DEV-0352.json`.
  - **Prevenção:** esta regra. Diante de um aborto pelo teto do vault, meça quanto do obrigatório vem de cada
    caminho (raiz, alterada, rota, link) antes de mexer no teto.

## tempo-do-job-cresce-com-o-manifesto

**Regra:** passo de CI cujo trabalho cresce com o PR (mutantes, testes por manifesto) não divide o limite de tempo
com o build. Ele roda em jobs paralelos, com o trabalho repartido de forma determinística e um agregador com o nome
do check exigido, e mostra o tempo no resumo do job para a tendência aparecer antes do teto.

### Ocorrências

- **Revisão:** bug de validação — PR #702 (DEV-0354), execução 49419860082 cancelada aos 45 minutos, que deu origem à
  DEV-0363 (#705) · **PR:** o da DEV-0363
  - **Impacto:** com 79 mutantes java no manifesto, o passo `Mutation (java)` levou 34 e 26 minutos em duas execuções
    e passou de 35 na terceira, depois de cerca de 9 minutos de build e testes no mesmo job. O `timeout-minutes: 45`
    cancelou o `Java Services` sem nenhum teste ou mutante reprovado, e o check exigido ficou vermelho por variação
    do runner.
  - **Correção:** o `Java Services` virou agregador do `Java Build` e dos fragmentos `Java Mutation (i/n)`, que rodam
    em paralelo; `mutations.mjs --shard i/n` reparte os mutantes java em blocos contíguos que cobrem cada um uma vez.
    O agregador usa `!cancelled()`, para o run cancelado pelo grupo de concurrency não deixar `failure` no SHA, e o
    `Java Build` entrou nos jobs com etapas no contexto dos agentes. Testes em `mutations.test.mjs`,
    `ci-scripts.test.mjs` e `agent-ci-evidence.test.mjs`, e mutantes em `mutations/DEV-0363.json`.
  - **Prevenção:** cada fragmento escreve mutantes e tempo no resumo do job. Quando um fragmento passar de metade do
    `timeout-minutes` dele, aumente a lista do matrix (1..n) antes de mexer no limite.

## evidencia-do-actions-assenta-depois-da-conclusao

**Regra:** a API do Actions publica a conclusão do job antes de publicar as etapas finais. Evidência que entra numa
impressão (hash que prende a aprovação às entradas) só é lida de um job concluído quando as etapas também
assentaram: todas `completed` e com o `Complete job` do runner. Até lá, releia com espera limitada; se não assentar,
recuse (`INCONCLUSIVE`) em vez de aprovar ou imprimir o retrato parcial.

### Ocorrências

- **Revisão:** bug de validação — PR #594 (DEV-0237), HEAD `7b5f5f45`, que deu origem à DEV-0307 (#595) · **PR:** o da DEV-0307
  - **Impacto:** o Code Review, o QA e o Quality Gate aprovaram com a impressão lida logo depois do CI, quando o
    `Local Infrastructure` tinha só `Set up job` em `in_progress` e o `Apps` tinha `Build` e `Mutation (apps)` em
    `in_progress`, os `Post …` em `pending` e nenhum `Complete job`, com o job e o run já `completed`/`success`. O
    Merge Readiness leu as etapas já assentadas, calculou outra impressão e publicou `BLOCKED` por metadados
    desatualizados; a reexecução repetiu o bloqueio. Qualquer PR podia ficar preso no mesmo SHA até rodar o modelo de novo.
  - **Correção:** `loadActionsEvidence` (`agent-ci-evidence.ts`) relê o job concluído com etapa não `completed` ou
    sem `Complete job`, como já fazia com a lista vazia, até 6 leituras com 5 s entre elas; a lista que não assenta
    lança erro, e a etapa ou o Merge Readiness terminam em `INCONCLUSIVE`. A impressão continua com as etapas
    inteiras. Job ainda não concluído fica como está.
  - **Prevenção:** testes com os dois retratos do PR #594 em `agent-ci-evidence.test.mjs` (relê e fica com a lista
    assentada; recusa a que não assenta; não espera a já assentada) e mutantes em `mutations/DEV-0307.json`. Ao pôr
    um dado novo da API numa impressão, pergunte se ele ainda muda depois do evento que dispara a leitura.

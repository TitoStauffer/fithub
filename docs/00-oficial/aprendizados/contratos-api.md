# Aprendizados — contratos de API (OpenAPI)

Contrato HTTP gerado pelo springdoc e os tipos de `packages/api-types` que a web e o mobile consomem.

## resposta-documentada-sem-content-herda-o-retorno

**Regra:** num `@ApiResponse` sem `content`, o springdoc infere o corpo pelo tipo de retorno do método. Um
404 ou outro erro declarado só com `responseCode` e `description` vira, no contrato, uma resposta com o corpo
de sucesso. Toda resposta documentada declara o próprio `content`. Erro responde Problem Details
(`application/problem+json`) com o schema do serviço que descreve o JSON real (`Problem`, com `errors[]`),
não a classe `ProblemDetail` do Spring. Resposta sem corpo usa `content = @Content()`.

### Ocorrências

- **Revisão:** Code Review do PR #202, no SHA `39f9235` (MEDIUM: o 404 do `GET /professionals/me` aparecia
  como `Professional` em `application/json`; LOW: o schema `ProblemDetail` descrevia um objeto `properties`
  e não trazia `errors[]`) — DEV-0031 (#23) · **PR:** #202
  - **Impacto:** contrato público falso para a web e o mobile: o tipo gerado dizia que o 404 trazia um
    cadastro, e o critério "Problem Details nos erros" não era atendido.
  - **Correção:** o 404 passou a ser Problem Details (`ErrorResponseException`), declarado com o schema
    `Problem` (record `ApiProblem`), que também substituiu o `ProblemDetail` nas demais respostas de erro.
    O mesmo defeito, nos `GET` de perfil e de saúde do client-service (DEV-0032 e DEV-0033), foi corrigido
    nos PRs dessas tarefas.
  - **Prevenção:** o teste do 404 confere `application/problem+json` e o `detail`; o mutante M11 de
    `mutations/DEV-0031.json` volta o 404 sem a mensagem e é derrubado. Ao revisar um controller, conferir
    no OpenAPI gerado que cada código de resposta tem o corpo certo.

## nulo-sobre-ref-no-openapi

**Regra:** `@Schema(nullable = true)` num campo cujo tipo vira `$ref` (um record ou objeto) faz o springdoc 3.1
gerar `{"$ref": ..., "type": "null"}`. No JSON Schema 2020-12 as palavras irmãs do `$ref` valem juntas, então
nenhum valor satisfaz o schema, e o tipo TypeScript gerado fica sem `| null`. Campo de objeto que pode faltar
é omitido do JSON (`@JsonInclude(JsonInclude.Include.NON_NULL)` no componente) e declarado só como opcional;
o teste prova a ausência no corpo, não com `jsonPath(...).doesNotExist()`, que também passa com `null`.

### Ocorrências

- **Revisão:** Code Review do PR #235, no SHA `b8f5ce1` (MEDIUM: `Exercise.attribution` saía como
  `$ref` + `type: null`, e a API devolvia `attribution: null` em exercício próprio) — DEV-0053 (#45) ·
  **PR:** #235
  - **Impacto:** contrato público impossível para a web (a tela do catálogo, DEV-0057, consome o endpoint):
    um validador recusaria toda resposta, e o tipo gerado não admitia o `null` que chegava.
  - **Correção:** sem `nullable`; o campo sai com `@JsonInclude(NON_NULL)`, o contrato traz só o `$ref` e o
    tipo opcional diz a verdade.
  - **Prevenção:** o teste confere que o corpo do exercício próprio não contém `attribution`; o mutante M9
    de `mutations/DEV-0053.json` tira o `@JsonInclude` e é derrubado. Ao revisar o OpenAPI gerado, procurar
    `"type": "null"` ao lado de `$ref`.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #303, no SHA `8aaf142` (MEDIUM: a exportação devolvia
  `profile`, `health`, `consent`, `endedAt`, `endedBy` e `professionalName` como `null`, e o contrato não admitia) —
  DEV-0104 (#96) · **PR:** #303
  - **Impacto:** o app (DEV-0168) receberia `null` em campos que o tipo gerado diz que não são nulos.
  - **Correção:** `@JsonInclude(NON_NULL)` nos records da exportação; o campo que pode faltar some do corpo.
  - **Prevenção:** os testes conferem que o corpo não tem `null` nem os campos ausentes; mutantes M8 e M9 de
    `mutations/DEV-0104.json` tiram o `@JsonInclude`. Ao criar um DTO com `Optional` ou `.orElse(null)`, aplicar
    a regra desde o início.
- **Revisão:** Code Review do PR #517, no SHA `d17e54f` (MEDIUM) — DEV-0277 (#508) · **PR:** #517
  - **Impacto:** a ausência de `targets` no plano sem meta e nas rotas do paciente era conferida com
    `jsonPath(...).doesNotExist()`, que também passa com `"targets": null`. Tirar o `@JsonInclude` não derrubava
    nenhum teste, e os campos dentro de `MealPlanTargets` saíam como `null` quando a meta não era informada.
  - **Correção:** `@JsonInclude(NON_NULL)` também no `TargetsBody`; os testes conferem a chave ausente no corpo
    (`withoutKey`) ou no objeto (`not(hasKey(...))`, porque `fatG` também existe nos macros do dia); mutantes
    M18 a M20 de `mutations/DEV-0277.json`.
  - **Prevenção:** campo opcional novo na resposta já nasce com o teste de chave ausente, nunca com `doesNotExist()`.
- **Revisão:** Code Review do PR #546, no SHA `9ac1639` (MEDIUM) — DEV-0288 (#544) · **PR:** #546
  - **Impacto:** o `percent` opcional da adesão em lote do treino tinha a ausência conferida com `doesNotExist()`, sem
    mutante do `@JsonInclude`. O código veio da divisão do PR #541, escrito antes da ocorrência do #543.
  - **Correção:** `not(hasKey("percent"))` no item da lista; mutante M4 de `mutations/DEV-0288.json`.
  - **Prevenção:** código movido entre PRs também passa pela regra: ao dividir um PR, conferir o pedaço movido contra
    os aprendizados registrados depois de ele ter sido escrito.
- **Revisão:** Code Review do PR #543, no SHA `465ae1d` (MEDIUM) — DEV-0255 (#469) · **PR:** #543
  - **Impacto:** o campo novo `eatenFraction` do `MealLog` (opcional no contrato, sem `null`) tinha a ausência
    conferida com `jsonPath(...).doesNotExist()`, e nenhum mutante tirava o `@JsonInclude(NON_NULL)`. Sem a anotação,
    a API devolveria `"eatenFraction": null` à web e ao app sem teste falhar.
  - **Correção:** os dois testes conferem `not(hasKey("eatenFraction"))` no corpo; mutante M28 de
    `mutations/DEV-0255.json` tira o `@JsonInclude`.
  - **Prevenção:** segunda repetição depois da regra escrita. Ao acrescentar campo com `@JsonInclude(NON_NULL)`, o
    mutante que tira a anotação entra no manifesto junto com o teste de chave ausente, no mesmo commit.
- **Revisão:** Code Review do PR #563, no SHA `2577a00` (MEDIUM) — DEV-0212 (#400) · **PR:** #563
  - **Impacto:** `professionalName`, novo e opcional na ficha ativa, tinha o `@JsonInclude(NON_NULL)` e o teste da
    ausência, mas nenhum mutante tirava a anotação. Sem ela, a ficha própria iria ao app com `"professionalName": null`.
  - **Correção:** mutante M11 de `mutations/DEV-0212.json`, derrubado pelo `ClientWorkoutApiTest`, cujo filtro com
    `isEmpty()` recusa `[null]`.
  - **Prevenção:** terceira repetição depois da regra escrita. A anotação é uma guarda do contrato: entra na lista de
    guardas do manifesto como as validações e as constraints.
- **Revisão:** Code Review do PR #583, no SHA `6e9fbd1` (MEDIUM: CHANGES_REQUESTED; um LOW) — DEV-0236 (#438) · **PR:** #583
  - **Impacto:** o `plusUntil`, novo e opcional em `GET /clients/me/entitlement`, tinha o `@JsonInclude(NON_NULL)`, mas
    o único caso sem ele (cliente sem vínculo) não conferia o campo, e nenhum mutante tirava a anotação. O `reason`, da
    DEV-0233, era conferido com `doesNotExist()`. Sem a anotação, a web e o app receberiam `null` contra o tipo gerado.
  - **Correção:** o teste confere `not(hasKey("reason"))` e `not(hasKey("plusUntil"))` no corpo; mutantes M11 e M12 de
    `mutations/DEV-0236.json` tiram as anotações. O LOW pediu um mutante por termo das guardas compostas (M13 a M15).
  - **Prevenção:** quarta repetição depois da regra escrita. Antes do PR, procure no diff cada `@JsonInclude` novo e
    confira que o manifesto tem o mutante que o tira; vale também para os campos vizinhos do mesmo record que o teste
    toca.
- **Revisão:** Code Review do PR #605, no SHA `1eeb26c` (MEDIUM) — DEV-0311 (#600) · **PR:** #605
  - **Impacto:** o `photoErasedForInactivityAt`, novo e opcional em `MealLog` e em `DietDeviation`, tinha o
    `@JsonInclude(NON_NULL)`, mas a ausência era conferida com `doesNotExist()` e nenhum mutante tirava as anotações.
  - **Correção:** o `MealLogPhotoApiTest` confere `not(hasKey("photoErasedForInactivityAt"))` na confirmação e no
    desvio; mutantes M13 e M14 de `mutations/DEV-0311.json` tiram as anotações.
  - **Prevenção:** quinta repetição. Ao escrever o manifesto, contar os `@JsonInclude` do diff
    (`git diff | grep -c "JsonInclude"`) e conferir um mutante por ocorrência antes de abrir o PR.
- **Revisão:** Code Review do PR #643, no SHA `f5a108c` (MEDIUM) — DEV-0318 (#612) · **PR:** #643
  - **Impacto:** os três `@JsonInclude(NON_NULL)` novos da exportação dos totais diários (dia, sono e frequência
    cardíaca) não tinham mutante, e a única ausência conferida usava `jsonPath(...).doesNotExist()`. O `/me/export`
    que o app vai consumir (DEV-0337) poderia devolver `null` sem teste falhar.
  - **Correção:** `theExportLeavesOutTheKeysThatDidNotCome` confere com `not(hasKey(...))` as chaves ausentes no dia,
    no sono e na frequência cardíaca; mutantes M82 a M84 de `mutations/DEV-0318.json`, um por anotação. As anotações
    idênticas ganharam um comentário diferente na mesma linha, para cada mutante ter um trecho único.
  - **Prevenção:** sexta repetição, agora em código escrito por subagente. O pedido de implementação a qualquer agente
    inclui a contagem de `@JsonInclude` do diff, com um mutante e um caso `not(hasKey(...))` por ocorrência.
- **Revisão:** Code Review do PR #708, no SHA `85337036` (MEDIUM) — DEV-0333 (#627) · **PR:** #708
  - **Impacto:** os dois `@JsonInclude(NON_NULL)` novos do Plus de cortesia (`AdminPlusCourtesy` no detalhe do admin e
    `ClientExportPlusCourtesy` na exportação do titular) não tinham mutante; a exportação só era testada com a cortesia
    encerrada (todas as chaves presentes), e a ausência de `plusCourtesy` era conferida com `doesNotExist()`. A
    exportação que o app consome poderia devolver `endedAt: null` e `endReason: null` sem teste falhar.
  - **Correção:** o `AdminPlusCourtesyTest` exporta a cortesia valendo e confere `containsOnlyKeys("until", "reason",
    "grantedAt")`, troca o `doesNotExist()` por `not(hasKey("plusCourtesy"))` e confere a chave ausente no detalhe de
    quem nunca teve cortesia; mutantes J29 e J30 de `mutations/DEV-0333.json`, um por anotação, com comentário
    diferente na linha para o trecho ser único.
  - **Prevenção:** sétima repetição, de novo em código escrito por subagente. A regra vale para
    todo record novo com `@JsonInclude`, inclusive os aninhados (um objeto dentro da resposta): o teste exercita o caso
    em que os campos opcionais faltam, não só o caso completo. Antes de entregar, rodar
    `git diff | grep -c "JsonInclude("` e conferir o mesmo número de mutantes que tiram a anotação.
- **Revisão:** Code Review do PR #711, no SHA `c6c29f5` (MEDIUM: CHANGES_REQUESTED) — DEV-0334 (#628) · **PR:** #711
  - **Impacto:** o `AdminAccountBlock` (`reason` e `changedAt` opcionais) tinha o `@JsonInclude(NON_NULL)`, mas a
    ausência era conferida com `jsonPath(...).doesNotExist()` e nenhum mutante tirava a anotação. Sem ela, o cartão
    do bloqueio na web receberia `null` contra o tipo gerado sem teste falhar.
  - **Correção:** o `AdminAccountBlockTest` confere `not(hasKey("reason"))` e `not(hasKey("changedAt"))` na conta
    nunca bloqueada e `not(hasKey("reason"))` depois do desbloqueio; mutante M16 de `mutations/DEV-0334.json`.
  - **Prevenção:** oitava repetição, de novo em código de subagente: a contagem de `@JsonInclude` não estava no pedido
    da tarefa. Antes de entregar, rodar `git diff origin/master | grep -c "JsonInclude("` e conferir o mesmo número de
    mutantes no manifesto.

## resposta-do-profissional-reusada-para-o-paciente

**Regra:** quando um DTO de resposta ganha um campo só do profissional, toda rota do paciente que usa o mesmo DTO
passa a recebê-lo, inclusive as que não estão no diff, como a exportação (`/me/export`). Antes de acrescentar o
campo, procure todos os usos do DTO (`grep` pelo nome do record) e dê ao paciente uma fábrica própria, com teste em
cada rota dele.

### Ocorrências

- **Revisão:** Code Review do PR #517, no SHA `d17e54f` (LOW, confirmado como bug) — DEV-0277 (#508) · **PR:** #517
  - **Impacto:** as metas do plano, decididas como só da nutricionista, iriam ao paciente pela exportação, porque o
    `NutritionExportController` monta `planVersions` com `PlanResponse::of`. O PR afirmava o contrário.
  - **Correção:** a exportação usa `PlanResponse.forClient`; teste `exportLeavesOutTheNutritionistTargets` e mutante
    M21 de `mutations/DEV-0277.json`.
  - **Prevenção:** no PR, listar os usos do DTO alterado e citar o teste de cada rota do paciente.

## operation-id-explicito-quando-o-metodo-repete

**Regra:** o springdoc usa o nome do método Java como `operationId` e, quando dois controllers têm métodos com o mesmo
nome, numera o segundo (`remove_1`, `view_1`). Uma rota nova pode então tomar o `operationId` de uma antiga e mudar o
significado de `operations["remove"]` nos tipos gerados. Rota nova cujo nome de método já existe no serviço declara
`@Operation(operationId = ...)`.

### Ocorrências

- **Revisão:** Code Review do PR #249, no SHA `430bccc` (LOW: `remove` passou a ser o DELETE de série e o DELETE de
  restrição virou `remove_1`) — DEV-0066 (#58) · **PR:** #249
  - **Impacto:** sem quebra no typecheck dos apps, mas `operations["remove"]` trocou de rota no pacote de tipos.
  - **Correção:** `operationId` explícito nas rotas novas (`viewSession`, `recordSet`, `removeSet`); a restrição
    voltou a ser `remove`.
  - **Prevenção:** ao regenerar o contrato, conferir no diff do OpenAPI se algum `operationId` existente mudou.

## tabela-nova-com-dado-do-cliente-entra-na-exportacao

**Regra:** toda tabela nova que guarda dado do cliente (inclusive um registro de aceite ou de consentimento) entra na
exportação do serviço no mesmo PR (NFR-01, LGPD art. 18). O schema da exportação promete "todos os dados", e o contrato
público não pode afirmar uma cobertura que não existe. A exclusão da conta (ADR-012) e a exportação andam juntas: a
tabela que a exclusão apaga, a exportação mostra.

### Ocorrências

- **Revisão:** Code Review do PR #344, no SHA `cee092d` (MEDIUM) — DEV-0179 (#329) · **PR:** #344
  - **Impacto:** o aceite do termo do perfil de saúde, base legal do dado (art. 11, I), não saía em
    `GET /clients/me/export`, embora a exclusão já o apagasse.
  - **Correção:** `healthConsents` (versão e momento) no `ClientExport`, com teste e mutante.
  - **Prevenção:** ao criar tabela com dado do cliente, conferir no mesmo PR as três pontas: a exclusão, a exportação e
    o teste de cada uma.
- **Revisão:** Code Review do PR #553, no SHA `e5f2410` (MEDIUM) — DEV-0228 (#430) · **PR:** #553
  - **Impacto:** a escolha do histórico de treinos no aceite, decisão de consentimento do titular, entrou numa coluna
    nova de `client_link` (`shares_training_history`), mas não saía em `GET /clients/me/export`.
  - **Correção:** `sharesTrainingHistory` no `ClientExportLink`, com as duas escolhas no teste da exportação e o mutante
    M14 de `mutations/DEV-0228.json`.
  - **Prevenção:** a regra vale também para coluna nova em tabela que já existe, não só para tabela nova. Antes do PR,
    procurar cada coluna nova com dado do cliente no `ClientExportController`.
- **Revisão:** Code Review do PR #589, no SHA `e5cc77b` (MEDIUM: CHANGES_REQUESTED) — DEV-0302 (#581) · **PR:** #589
  - **Impacto:** as quatro tabelas do Plus no account-service guardam o histórico de cobranças e o período pago do
    cliente, e a rodada anterior já as apagava na exclusão, mas nenhuma exportação as mostrava. O account-service não
    tinha exportação, porque até então não guardava dado do cliente.
  - **Correção:** `GET /clients/me/plus/export`, com o período pago, os checkouts, as assinaturas e as cobranças, e o
    filtro pelo dono de cada consulta provado por mutante. Juntar essa parte ao "Baixar meus dados" do app ficou numa
    issue própria, pelo limite de 32 arquivos.
  - **Prevenção:** a regra vale para qualquer serviço que passe a guardar dado do cliente, mesmo um que não tinha
    exportação. Ao corrigir a exclusão, abrir a exportação no mesmo PR: as duas pontas saem juntas da mesma migration.
- **Revisão:** Code Review do PR #711, no SHA `c6c29f5` (MEDIUM: CHANGES_REQUESTED) — DEV-0334 (#628) · **PR:** #711
  - **Impacto:** a tabela nova `account_block` guarda o motivo livre escrito pelo admin sobre o titular, mas não saía na
    exclusão da conta, não tinha expurgo e a decisão de não exportá-la estava só no corpo do PR.
  - **Correção:** a linha sai no `ContaExcluida` junto com o login, também na reaplicação depois de uma restauração
    (mutantes M23 e M24 de `mutations/DEV-0334.json`); quando a conta também é de profissional, o login e o bloqueio
    ficam. A exportação fica de fora com a razão escrita no ADR-021, item 13: a conta bloqueada não entra para
    exportar, e o desbloqueio apaga o motivo da linha.
  - **Prevenção:** a regra vale também para dado sobre o titular escrito por outra pessoa (o admin, o profissional). A
    decisão de não exportar ou não apagar é escrita no ADR do tema e no ADR-012, nunca só no PR.


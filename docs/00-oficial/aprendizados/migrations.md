# Aprendizados — migrations e constraints

Esquema, CHECKs, unicidade e migrations Flyway.

## check-com-in-em-coluna-anulavel

**Regra:** num CHECK, `coluna IN (...)` sobre coluna que aceita nulo não recusa o nulo: `NULL IN ('G', 'P')`
dá NULL, e o Postgres só recusa a linha quando o CHECK dá falso. Quando o valor é obrigatório naquele
caso, escreva `coluna IS NOT NULL AND coluna IN (...)`, e teste a constraint com escrita direta no banco
(sem passar pelo domínio).

### Ocorrências

- **Revisão:** Code Review do PR #199, no SHA `58383ec` (LOW: `ck_professional_council` aceitava PERSONAL sem categoria) — DEV-0029 (#21) · **PR:** #201 (correção, DEV-0030) e #202 (registro do aprendizado, pedido no Code Review do #201)
  - **Impacto:** o banco aceitava um personal sem a categoria do CREF. O domínio recusava antes, então não havia dado errado, mas qualquer escrita fora do domínio (script, migration, correção manual) passaria.
  - **Correção:** a V3 do account-service refez o CHECK com `registration_category is not null and registration_category in ('G', 'P')`.
  - **Prevenção:** o teste `theDatabaseRejectsAPersonalWithoutCategoryEvenByDirectWrite` grava direto na tabela e espera a recusa; o mutante M5 de `mutations/DEV-0030.json` volta o CHECK antigo e é derrubado.
- **Revisão:** Code Review do PR #228 em 23/11/2026 (MEDIUM) — DEV-0045 (#37) · **PR:** #228
  - **Impacto:** a faixa das dobras cutâneas (1 a 80 mm, 1 casa decimal) não tinha teste nem no domínio nem nas
    CHECKs novas da V9 (`ck_body_assessment_skinfolds` e `ck_body_assessment_skinfolds_presential`), e o PR citava
    o `AssessmentTest` como evidência sem ele cobrir a faixa. Remover a guarda não derrubaria nenhum teste.
  - **Correção:** casos parametrizados para cada dobra em `AssessmentTest`, um teste de API com 400 no campo e
    `theDatabaseRejectsASkinfoldOutOfRangeAndOnOnlineEvenByDirectWrite`.
  - **Prevenção:** mutantes M7 a M10 de `mutations/DEV-0045.json`. Antes de citar um teste como evidência de um
    critério, conferir que ele falha sem a guarda: CHECK nova sempre leva teste de escrita direta no banco.
- **Revisão:** Code Review do PR #261, no SHA `682113f` (MEDIUM) — DEV-0077 (#69) · **PR:** #261
  - **Impacto:** guardas novas sem teste nem mutante, com o PR afirmando o contrário:
    `ck_food_recipe_ingredient_position` e a faixa do rendimento em `ck_food_recipe` (V5); os limites de
    ingredientes, de quantidade e de rendimento e o ingrediente sem alimento (`Recipe`); a receita só em gramas
    e o arquivamento idempotente (`Food`). Remover qualquer uma delas não derrubaria nenhum teste.
  - **Correção:** escrita direta para a posição 30 e os rendimentos 0,5 e 20000,1; casos de domínio para cada
    limite e para a receita em ml; o arquivamento repetido conferindo a data no banco.
  - **Prevenção:** mutantes M8 a M18 de `mutations/DEV-0077.json`. A regra vale para toda guarda, não só para
    CHECK: antes do PR, listar cada condição nova (CHECK, faixa, limite, regra de posse) e conferir que o
    manifesto tem um mutante dela; a seção de banco do PR só afirma "cada CHECK tem teste" depois disso.
- **Revisão:** Code Review do PR #265, no SHA `5ec51aa` (MEDIUM) — DEV-0080 (#72) · **PR:** #265
  - **Impacto:** a guarda de vínculo do `PUT` da restrição alimentar (dado de saúde) não tinha teste nem mutante:
    sem ela, uma nutricionista sem vínculo editaria a restrição do paciente e nenhum teste falharia (BR-02). Outras
    guardas tinham teste mas não mutante, de novo com o PR afirmando o contrário.
  - **Correção:** teste do `PUT` sem vínculo e um mutante por guarda: o vínculo em cada operação (list, create,
    update, remove), cada faixa (termos, descrição), o tipo vazio e cada CHECK (M9 a M19 de
    `mutations/DEV-0080.json`).
  - **Prevenção:** a guarda repetida em vários métodos (o `requireActiveLink` em cada operação) conta como uma guarda
    por método: cada uma tem o seu teste (a mesma chamada sem vínculo, por verbo) e o seu mutante.
- **Revisão:** Code Review do PR #285, no SHA `ac66c4e` (MEDIUM) — DEV-0099 (#91) · **PR:** #285
  - **Impacto:** as CHECKs novas da V5 do account-service (`ck_subscription_plan` e `ck_subscription_trial`) não
    tinham teste de escrita direta nem mutante, e o PR afirmava "mutante para cada guarda". O manifesto cobria as
    guardas do domínio e o preenchimento da migration, mas esqueceu as constraints da própria tabela nova.
  - **Correção:** `bancoRecusaPlanoForaDaListaETesteQueNaoPassaDoCadastroMesmoPorEscritaDireta` grava direto na
    tabela um plano fora da lista e um teste que acaba no instante do cadastro, esperando a recusa pelo nome da
    constraint; mutantes M10 e M11 de `mutations/DEV-0099.json`.
  - **Prevenção:** quarta ocorrência do mesmo padrão. Ao escrever uma migration, abrir o arquivo e listar cada
    `constraint` e cada `check` dele no manifesto antes de rodar os mutantes; a tabela nova conta inteira, não só a
    regra que motivou a migration.
- **Revisão:** Code Review do PR #328, no SHA `a52cd2d` (MEDIUM) — DEV-0100 (#92) · **PR:** #328
  - **Impacto:** a CHECK `ck_payment_checkout_value` e a UNIQUE `uq_payment_subscription_checkout` da V7 não
    tinham mutante (a CHECK nem teste), e a validação da resposta do Asaas (`id` e `link`) não tinha teste nem
    mutante, com o PR afirmando "um por condição". A tabela do manifesto foi montada a partir do código Java e
    esqueceu a migration e o adaptador HTTP.
  - **Correção:** escrita direta de checkout de valor zero esperando o nome da constraint; teste do gateway com
    resposta sem id, sem link e sem corpo; mutantes M61 a M65 de `mutations/DEV-0100.json`.
  - **Prevenção:** quinta ocorrência. A tabela condição × teste × mutante percorre **todo arquivo alterado**, na
    ordem do diff: migration (cada `constraint`, `check`, `unique`), domínio, aplicação, adaptadores externos
    (cada validação de resposta) e configuração.
- **Revisão:** Code Review do PR #328, no SHA `157b682` (MEDIUM) — DEV-0100 (#92) · **PR:** #328
  - **Impacto:** a PK de `subscription_payment.payment_id` e o `on conflict do nothing` do `addPayment`, que fazem o
    webhook idempotente, não tinham mutante. Na rodada anterior, a correção cobriu só as constraints que a revisão
    citou, e não a migration inteira.
  - **Correção:** mutantes da idempotência (M71 e M72) e de **toda** chave da V7: cada PK e cada FK, com um teste de
    escrita direta que espera o nome de cada constraint (M73 a M79).
  - **Prevenção:** quando a revisão aponta uma constraint sem prova, a correção percorre a migration inteira, não só
    a linha citada. Cada `primary key`, `references`, `unique`, `check` e `on conflict` ganha teste e mutante.
- **Revisão:** Code Review do PR #344, no SHA `cee092d` (MEDIUM) — DEV-0179 (#329) · **PR:** #344
  - **Impacto:** a PK e a FK da tabela nova `health_consent` (V17) não tinham teste de escrita direta; a FK, nem
    mutante. Sétima ocorrência, a primeira numa tabela criada depois da regra de percorrer a migration inteira.
  - **Correção:** teste que grava direto um aceite de conta sem perfil e um repetido, esperando o nome de cada
    constraint; mutantes da PK e da FK em `mutations/DEV-0179.json`.
  - **Prevenção:** ao escrever a migration, montar a tabela condição × teste × mutante **antes** de abrir o PR, começando
    pela migration, e não depois da revisão.
- **Revisão:** Code Review do PR #345, no SHA `c5ddbe4` (MEDIUM) — DEV-0153 (#215) · **PR:** #345
  - **Impacto:** as migrations V19 (training) e V16 (nutrition) apagam dado com um `delete ... where not exists (...
    status = 'ACTIVE')`, sem teste nem mutante. Com a condição errada, cópias de clientes com vínculo ativo seriam
    apagadas de forma irreversível; frouxa, a minimização não aconteceria.
  - **Correção:** `ClientCopyPurgeMigrationTest` por serviço roda o SQL do próprio arquivo da migration numa transação
    desfeita no fim (o banco de teste é compartilhado) e confere quem fica; mutantes M9 a M12 de
    `mutations/DEV-0153.json`.
  - **Prevenção:** migration de dados (`delete`, `update` em massa) é guarda também: cada condição do `where` entra na
    tabela de mutantes, com teste que lê o SQL do arquivo e roda numa transação desfeita.
- **Revisão:** Code Review do PR #490 (MEDIUM) — DEV-0233 (#435) · **PR:** #490
  - **Impacto:** os `not null` de `version` e `published_at` da V21 não tinham teste nem mutante; a CHECK
    `version > 0` aceita nulo, e uma versão nula travaria a republicação do direito para sempre.
  - **Correção:** escrita direta de nulo em cada coluna e os mutantes M16 e M17 de `mutations/DEV-0233.json`.
  - **Prevenção:** `not null` conta como guarda: um mutante por coluna, mesmo com CHECK na mesma coluna.
- **Revisão:** Code Review do PR #460, no SHA `9407db8` (MEDIUM) — DEV-0230 (#432) · **PR:** #460
  - **Impacto:** a V9 criou a `plan_catalog_state` (PK, CHECK de linha única e `not null`) sem teste de escrita
    direta nem mutante, e a nova lista do `ck_subscription_plan` e o `update` do fim do teste tinham teste mas não
    mutante. No mesmo PR, guardas fora da migration (plano faltando e Ilimitado contra Profissional no catálogo,
    plano sem preço na configuração, período pago vencido e campos nulos fora do evento) também ficaram sem mutante.
  - **Correção:** testes de escrita direta para a `plan_catalog_state`, o `PaymentSettingsTest` e o teste do
    período pago vencido no evento; mutantes M14 a M27 de `mutations/DEV-0230.json`.
  - **Prevenção:** antes do PR, percorrer a migration inteira linha a linha (cada constraint, cada `update`) e cada
    `if` novo do domínio e da configuração, e conferir um mutante para cada um, não só para os que já têm teste.
- **Revisão:** Code Review do PR #448, no SHA `30e6bc8` (MEDIUM) — DEV-0224 (#426) · **PR:** #448
  - **Impacto:** a V19 do client-service criou a CHECK `ck_invitation_follow_up_months` (1 a 12) e o `NOT NULL` de
    `client_link.follow_up_until` sem teste de escrita direta nem mutante. O manifesto tinha 28 mutantes, mas da
    migration só o `update` de preenchimento; a faixa da duração era testada no domínio e nunca chegava ao banco. A
    duração define por quanto tempo o profissional acessa dado sensível.
  - **Correção:** `FollowUpBackfillMigrationTest` grava direto convites com 0, 13 e nulo, um convite sem a coluna (padrão
    3) e um vínculo sem a data, esperando o nome da constraint ou da coluna; mutantes M29 a M33 de
    `mutations/DEV-0224.json`.
  - **Prevenção:** oitava ocorrência. Cobrir o comando de dados da migration não cobre o resto dela: cada linha do
    arquivo é percorrida, e `not null` e `default` de coluna nova contam como guarda, além de `check`, chaves e
    `unique`.
- **Revisão:** Code Review do PR #494, no SHA `e7d18c5` (MEDIUM) — DEV-0234 (#436) · **PR:** #494
  - **Impacto:** a V22 do training criou a `client_entitlement`, e o manifesto cobriu o `not null` do `occurred_at`,
    mas não a `primary key` de `client_id`, que é o alvo do `on conflict` e garante uma linha por cliente.
  - **Correção:** `theDatabaseKeepsOneEntitlementPerClient` grava o mesmo cliente duas vezes, esperando
    `client_entitlement_pkey`; mutante M27 de `mutations/DEV-0234.json`.
  - **Prevenção:** nona ocorrência. A PK de uma tabela de projeção também é guarda, porque a idempotência do upsert
    depende dela; ela entra na tabela de mutantes junto com as colunas.
- **Revisão:** Code Review do PR #517, no SHA `d17e54f` (MEDIUM) — DEV-0277 (#508) · **PR:** #517
  - **Impacto:** a V19 do nutrition criou quatro CHECKs de metas (kcal de 1 a 10000 e gramas `> 0 and <= 1000`), com teste
    de escrita direta, mas só o piso de kcal tinha mutante. Afrouxar qualquer outro termo passava pelo manifesto.
  - **Correção:** `databaseRejectsTargetsOutsideTheRules` grava 0 e 1000,1 em cada coluna de gramas e 0 e 10001 em kcal,
    e aceita as bordas; mutantes M10 a M17 de `mutations/DEV-0277.json`, um por termo.
  - **Prevenção:** décima ocorrência. Um CHECK com dois termos (`> 0 and <= 1000`, `between`) são duas guardas: cada
    termo tem o seu caso de borda no teste e o seu mutante.
- **Revisão:** Code Review do PR #543, no SHA `7fe5d08` (MEDIUM) — DEV-0255 (#469) · **PR:** #543
  - **Impacto:** a V21 do nutrition criou `ck_meal_log_eaten_fraction`, a tabela `meal_log_portion` (PK, FK em cascata,
    `not null` e dois CHECKs de faixa) e o domínio ganhou guardas de nulo, mas o manifesto só tinha um mutante por CHECK,
    nenhum para a PK, a FK, a cascata e o `not null` de `amount`, e nenhum para as guardas de nulo. Sem a cascata, apagar
    uma parcial com porções falharia, e nenhum teste apagava uma.
  - **Correção:** `theDatabaseRejectsLogOutsideTheRules` grava as duas bordas de cada faixa, a porção duplicada, a porção de
    registro inexistente e a quantidade nula; `deletingAPartialLogAlsoDeletesItsPortions` apaga uma parcial com porções;
    mutantes M15 a M28 de `mutations/DEV-0255.json`, um por termo, chave, cascata e guarda de nulo.
  - **Prevenção:** décima primeira ocorrência. Ao criar tabela, a FK e o `on delete cascade` são duas guardas distintas
    (uma recusa o órfão, a outra deixa apagar o pai), cada uma com teste e mutante. O `not null` de coluna da PK é
    redundante (a PK já recusa nulo) e não precisa de mutante próprio.
- **Revisão:** Code Review do PR #547, no SHA `5048fdf` (MEDIUM) — DEV-0268 (#485) · **PR:** #547
  - **Impacto:** a V23 do client-service criou `professional_registration_review` com CHECK da situação, PK (alvo do
    `on conflict` do upsert) e três `not null`, sem teste de escrita direta nem mutante. Sem o `not null` de
    `reviewed_at`, a comparação de ordem do upsert daria nulo e nenhuma conferência posterior seria aplicada.
  - **Correção:** `databaseRejectsReviewsOutsideTheRules` grava situação fora da lista, a mesma chave duas vezes e cada
    coluna nula, esperando o nome da constraint ou da coluna; mutantes M9 a M13 de `mutations/DEV-0268.json`.
  - **Prevenção:** décima segunda ocorrência, no PR seguinte à décima primeira. A tabela de projeção de um consumidor
    novo entra na mesma lista: antes do PR, percorrer cada linha do `create table` e pôr teste e mutante em cada uma.
- **Revisão:** Code Review do PR #552, no SHA `12b57ca` (MEDIUM) — DEV-0291 (#550) · **PR:** #552
  - **Impacto:** a V23 do training acrescentou `shares_training_history boolean not null default true`. O mutante do
    `default` existia, mas o `not null` não tinha teste nem mutante. Com nulo, `not shares_training_history` daria nulo
    e o vínculo valeria como compartilhado: o personal veria o histórico de antes do vínculo (falha aberta).
  - **Correção:** `theDatabaseRequiresTheTrainingHistoryChoice` grava a escolha nula e espera o nome da coluna;
    mutante M14 de `mutations/DEV-0291.json`.
  - **Prevenção:** décima terceira ocorrência. O `alter table ... add column` entra na varredura como o `create table`:
    o `not null` e o `default` da mesma coluna são duas guardas, cada uma com teste e mutante.
- **Revisão:** Code Review do PR #563, no SHA `2577a00` (MEDIUM) — DEV-0212 (#400) · **PR:** #563
  - **Impacto:** a V24 do training criou a projeção `professional` com PK (alvo do `on conflict` do upsert) e dois
    `not null`, sem teste de escrita direta nem mutante. Sem o `not null` de `occurred_at`, a comparação de ordem do
    upsert daria nulo e o nome nunca mais mudaria.
  - **Correção:** `theDatabaseRefusesADuplicateProfessionalAndANullNameOrDateEvenByDirectWrite` grava a chave
    duplicada e cada coluna nula, esperando o nome da constraint ou da coluna; mutantes M5, M9 e M10 de
    `mutations/DEV-0212.json`.
  - **Prevenção:** décima quarta ocorrência, de novo numa tabela de projeção de consumidor novo. O manifesto foi
    montado a partir do código Java e do teste de API; a migration ficou de fora. Antes de rodar os mutantes, abrir a
    migration da entrega e marcar cada linha do `create table` no manifesto.
- **Revisão:** Code Review do PR #584, no SHA `f1f3487` (MEDIUM) — DEV-0232 (#434) · **PR:** #584
  - **Impacto:** o `not null` da coluna nova `payment_checkout.plan` (V12 do account-service) tinha teste, mas não
    mutante. A CHECK `plan in (...)` aceita nulo, então o `not null` é a única guarda contra checkout sem plano, que
    quebraria o webhook de pagamento no `Plan.valueOf(null)`.
  - **Correção:** mutante M13 de `mutations/DEV-0232.json`, que tira o `not null` e cai no
    `SubscriptionMigrationTest`.
  - **Prevenção:** décima quinta ocorrência. O manifesto cobriu o `default`, o `drop default` e a CHECK da mesma
    linha, mas não o `not null`: numa linha de `add column`, cada palavra-chave de restrição (`not null`,
    `default`, `check`, `references`) é uma linha da tabela de mutantes.
- **Revisão:** Code Review do PR #597, no SHA `d1558a9` (MEDIUM) — DEV-0298 (#577) · **PR:** #597
  - **Impacto:** na `inactive_photos_notice` (V27 do client-service) só a CHECK tinha mutante. Os `not null` de
    `erase_on` e `claimed_at` não tinham teste nem mutante, e a PK, alvo do `on conflict` da reserva, tinha teste mas
    não mutante. A CHECK `erase_on > last_access_on` aceita nulo: um aviso sem o dia sumiria da exclusão em silêncio.
  - **Correção:** escrita direta sem `erase_on` e sem `claimed_at`, esperando o nome da coluna, em
    `theDatabaseRejectsANoticeOutsideTheRules`; mutantes M25 a M27 de `mutations/DEV-0298.json`.
  - **Prevenção:** décima sexta ocorrência. Em `create table`, a regra da linha vale igual: cada `not null` e a
    `primary key` são linhas da tabela de mutantes, não só as CHECKs nomeadas.
- **Revisão:** Code Review do PR #606, no SHA `6d62d13` (MEDIUM) — DEV-0310 (#599) · **PR:** #606
  - **Impacto:** na `client_meal_photos` (V28 do client-service), a PK, alvo do `on conflict` do upsert, e os `not null`
    de `has_photos` e `occurred_at` não tinham teste de escrita direta nem mutante. Sem o `not null` do instante, a
    comparação do upsert daria nulo, e a linha nunca mais seria atualizada.
  - **Correção:** `theMealPhotosTableRejectsADuplicateClientAndEmptyColumns` grava a chave repetida e cada coluna nula,
    esperando o nome da constraint ou da coluna; mutantes M18 a M20 de `mutations/DEV-0310.json`.
  - **Prevenção:** décima sétima ocorrência, a segunda seguida em `create table` de projeção. Antes do PR, para cada
    `create table`, conte as linhas com `primary key`, `not null`, `references` e `check` e confira um mutante por
    linha no manifesto.
- **Revisão:** Code Review do PR #640, no SHA `f7ccb6e` (MEDIUM) — DEV-0316 (#610) · **PR:** #640
  - **Impacto:** nas tabelas novas do health-service (V2 a V4), só as CHECKs de tipo e de data tinham teste e mutante.
    A PK de `client_link` e de `deleted_account` (alvos de `on conflict`), os `not null` das colunas do vínculo,
    `ck_client_link_status`, `ck_client_link_ended` e os `not null` de `deleted_at` e `restored_at` não tinham
    nenhum dos dois; a PK de `client_entitlement` tinha teste e não tinha mutante. As CHECKs com `in` aceitariam o tipo
    e o status nulos sem o `not null`.
  - **Correção:** `theLinkTableRejectsADuplicateLinkAndEmptyOrInconsistentColumns` e
    `theDeletedAccountListAndTheRestoreMarkerRejectDuplicatesAndEmptyColumns` gravam direto no banco e esperam o nome
    da constraint ou da coluna; o nulo do `occurred_at` do direito passou a esperar o nome da coluna; mutantes M49 a
    M59 de `mutations/DEV-0316.json`.
  - **Prevenção:** décima oitava ocorrência, a terceira seguida em `create table` de projeção, agora num serviço
    novo. A contagem da décima sétima vale para cada migration do PR, inclusive a lista `deleted_account` e o marcador
    `restore_pending` copiados de outro serviço: tabela copiada traz as restrições, mas não os testes delas.

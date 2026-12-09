# training-service

Dono de: exercícios, restrições de mobilidade, fichas, execuções por série e recordes.

Esqueleto da DEV-0141, com o template da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)). Responsabilidades e eventos: [ENGENHARIA.md §2–3](../../docs/00-oficial/ENGENHARIA.md).

## Projeção de vínculos e clientes (DEV-0039)

- Fila `training.client-events`, durável e ligada a `fithub.client` para `client.link-activated.v1`,
  `client.link-ended.v1` e `client.client-updated.v1`. Consumo idempotente pela `java-commons`; 3 tentativas e
  depois `training.client-events.dlq`. Payload fora do contrato (JSON inválido ou JSON válido com campo faltando, tipo desconhecido ou nome em branco)
  é rejeitado sem voltar para a fila e termina na `.dlq`, sem payload no log e sem contar como processado.
- Só vínculos de personal entram na projeção (BR-03). Encerramento sempre vence: ativação atrasada ou repetida não
  reativa um vínculo encerrado. `ClienteAtualizado` atrasado não desfaz o mais recente.
- **Verificação de acesso por vínculo:** `ClientAccess.requireActiveLink(conta, clientId)`. Todo endpoint com
  `clientId` passa por ela; sem vínculo ativo, 404 (não revela que o cliente existe). Conta com `sub` fora do formato
  UUID também recebe 404.
- `GET /clients/{clientId}` (papel `personal`): dados básicos do cliente vinculado (nome, nascimento, gênero).

## Exercícios (DEV-0053)

- Exercício: nome (2 a 120 caracteres), um ou mais grupos musculares, equipamento, instruções (até 4000) e mídia por
  URL `https` de até 500 caracteres. O FitHub não hospeda o vídeo do personal; só o GIF do catálogo importado fica no
  bucket das mídias, e o exercício guarda o caminho dele (DEV-0207, abaixo).
- Dois tipos: `CATALOG`, comum a todos os personais, e `OWN`, visível só para o dono (BR-13). O dono é o `sub` do
  token (ADR-009).
- Exercício importado guarda fonte, id externo, licença e autor ([ADR-010](../../docs/00-oficial/adr/ADR-010-base-de-exercicios.md));
  a API devolve a atribuição para a tela mostrar o crédito.
- `GET /exercises/{id}` (papel `personal` ou `client`): exercício do catálogo ou próprio. O de outro personal e o id desconhecido
  respondem o mesmo 404.
- `GET /exercises?name=&muscleGroup=&equipment=&page=&size=` (papel `personal` ou `client`, DEV-0055): o catálogo mais os
  exercícios próprios de quem busca, nunca os de outro personal (BR-13). O nome busca por trecho, sem diferenciar
  maiúsculas nem acentos (`fold_search` da migration V5, aplicada ao nome gravado e ao texto buscado; `%` e `_` são
  literais). Os filtros se combinam (E lógico). Resposta `{items, total, page, size}`, ordenada por nome; página a
  partir de 0, 20 itens por padrão e até 50. Filtro fora da lista, página negativa ou tamanho fora de 1 a 50 respondem
  400 com o campo em `errors`.
- **Exercício próprio** (DEV-0056, FR-24), papel `personal`:
  - `POST /exercises` cria (201, endereço em `Location`), com as regras do modelo; o dono vem sempre do token.
  - `PUT /exercises/{id}` edita e `DELETE /exercises/{id}` arquiva (204). Só o dono altera: exercício de outro
    personal, do catálogo ou inexistente responde o mesmo 404.
  - Arquivar não apaga (`archived_at`, migration V6): o exercício continua legível por id, com `archivedAt`, para as
    fichas antigas, mas sai da busca e não muda mais (editar responde 409). Arquivar de novo não troca a data. Só
    exercício próprio pode ser arquivado pelo dono; do catálogo, só o importado de uma fonte aposentada, pela
    importação (domínio e `ck_exercise_archived_own`, refeita na V25, DEV-0207).

## Importação do exercises-dataset (DEV-0207)

- Copia o [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)
  ([ADR-018](../../docs/00-oficial/adr/ADR-018-midia-dos-exercicios.md)) para o catálogo local: lê o
  `data/exercises.json` e os GIFs de um clone **fora do repositório** e o português das partes versionadas em
  `src/main/resources/catalog/exercises-dataset.pt-BR.*.json` (DEV-0313, com o `NOTICE` do MIT ao lado).
- **Desligada por padrão.** Liga na subida, numa thread à parte, como a do wger; o roteiro de produção está no
  [infra/README.md](../../infra/README.md#importação-do-catálogo-de-exercícios-dev-0207):

  ```text
  FITHUB_EXERCISES_DATASET_ENABLED=true
  FITHUB_EXERCISES_DATASET_DIR=/caminho/do/clone
  FITHUB_EXERCISES_MEDIA_ENABLED=false   # padrão; true só com a licença da mídia (DEV-0205)
  ```

- **Item do catálogo:** fonte `exercises-dataset`, id externo do conjunto, licença `MIT` e autor do texto (o do aviso
  MIT); com o GIF, a licença `Gym visual` e o crédito "© Gym visual — https://gymvisual.com/". Nome e passos em
  português; as instruções são os passos numerados, um por linha (`1. ...`).
- **Mapeamento** versionado e testado em `ExerciseDatasetMapping` (`ExerciseDatasetMappingTest`): os 28 equipamentos
  viram os 8 do FitHub, com `OTHER` para acessório sem equivalente ou valor fora da tabela; o grupo vem só do músculo
  alvo (`target`, 19 valores). O FitHub não tem grupo "outro": alvo fora da tabela deixa o item sem grupo, e ele é
  pulado e contado. Item sem tradução também é pulado.
- **Mídia** (`FITHUB_EXERCISES_MEDIA_ENABLED=true`): cada GIF sobe para o bucket `fithub-exercise-media` com um UUID
  aleatório como nome, e o exercício guarda o caminho `/fithub-exercise-media/<uuid>.gif` em `mediaUrl` **só depois**
  do envio confirmado (a borda guarda o erro em cache). O GIF sobe uma vez: o exercício que já tem a mídia a mantém
  nas reexecuções, mesmo com a mídia desligada. Só um `.gif` comum dentro do clone vale (nada de `..`, caminho
  absoluto ou link simbólico para fora). Configuração do S3: `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`,
  `S3_SECRET_KEY` (na produção, a identidade `TRAINING_S3_*`, só com esse bucket).
- **Pode rodar de novo:** atualiza pelo par (fonte, id externo), não duplica, não regrava o que não mudou e não apaga
  exercício (nem o que saiu do conjunto, nem o que está em ficha).
- **O wger é aposentado na mesma execução**, depois do conjunto inteiro: os exercícios dele que não estão em nenhuma
  ficha (como item ou alternativa, em qualquer versão) são arquivados e saem da busca; os que estão em ficha continuam.
  Repetir não muda a data. Se a importação falha no meio, o wger fica como estava.
- **Falha** (clone ausente, `exercises.json` vazio ou fora do formato, nenhuma parte da tradução, armazenamento fora
  do ar) interrompe o job; o que já foi gravado continua, e a próxima execução segue de onde parou. O log traz só as
  contagens ou o tipo do erro.

## Importação da base do wger (DEV-0054)

> Aposentada pelo exercises-dataset (DEV-0207, ADR-018): fica desligada. Ligada, ela desarquivaria os exercícios dela
> que a importação do conjunto arquivou.

- Copia a API pública do wger (`/exerciseinfo/`, paginada por `limit`/`offset`) para o catálogo local, com o nome e
  as instruções em português quando houver tradução e em inglês quando não. Os ids de músculo, categoria e
  equipamento do wger viram os grupos e equipamentos do FitHub pelo mapa versionado em `WgerMapping`.
- **Desligada por padrão.** Para importar, suba o serviço com a variável abaixo; o job roda uma vez, numa thread à
  parte, depois que o serviço já está no ar:

  ```text
  FITHUB_EXERCISES_IMPORT_ENABLED=true
  ```

  `FITHUB_EXERCISES_IMPORT_BASE_URL` troca a raiz da API (padrão `https://wger.de/api/v2`). Não há endpoint público.
- **Pode rodar de novo:** atualiza pelo id externo (fonte + id), não duplica, não regrava o que não mudou e não apaga
  exercício que saiu da base.
- **Licença (ADR-010):** o texto guarda a licença e o autor da tradução usada (ou os do exercício, quando a tradução
  não tem). A mídia entra só com licença Creative Commons e autor registrados nela, e o crédito dela vai em
  `mediaLicense` e `mediaAuthor` da atribuição (migration V4). Sem mídia assim, o exercício entra sem mídia.
- Item sem nome, sem grupo muscular mapeável ou sem licença e autor do texto é pulado e só contado no log.
- **Falha da base** (erro HTTP, tempo esgotado, resposta fora do formato) interrompe o job; o que já foi importado
  fica como estava e o serviço continua no ar. O log traz só as contagens ou o tipo do erro.

## Restrições de mobilidade (DEV-0058)

- Restrição do aluno: região do corpo (`CERVICAL`, `SHOULDER`, `ELBOW`, `WRIST_HAND`, `THORACIC`, `LUMBAR`, `HIP`,
  `KNEE`, `ANKLE_FOOT`) e descrição de 1 a 500 caracteres (FR-26). É do aluno (BR-01): quando o vínculo acaba, o
  personal perde o acesso, mas ela continua.
- **Personal** (papel `personal`, sempre com vínculo ativo pelo `ClientAccess`): `GET` e `POST
  /clients/{clientId}/restrictions`, `PUT` e `DELETE /clients/{clientId}/restrictions/{id}`. Sem vínculo, ou com a
  restrição de outro aluno, 404. Região fora da lista ou descrição fora do tamanho respondem 400 com o campo.
- **Aluno** (papel `client`): `GET /me/restrictions`, só leitura. A nutricionista nunca vê (BR-03).
- Ao incluir na ficha um exercício de região restrita, a ficha traz o alerta (DEV-0062).

## Ficha de treino (DEV-0059)

- Ficha do personal para o aluno: nome (2 a 80), início, validade de 1 a 52 semanas (vence em início + validade) e de
  1 a 7 divisões em sequência, com a letra da posição (A a G) e nome opcional de até 60 caracteres (FR-28, FR-32).
- Estados: `DRAFT` → `PUBLISHED` → `REPLACED`. Publicar uma ficha deixa a que estava ativa para o mesmo aluno como
  `REPLACED`: uma ativa por vez (FR-34, índice único parcial `ux_workout_plan_published`).
- O conteúdo fica numa versão (`workout_plan_version` → `workout_division`) desde o rascunho.
- Rotas do personal (papel `personal`): `POST` e `GET /clients/{clientId}/plans`, `GET` e `PUT /plans/{planId}`, `POST /plans/{planId}/publish` e `GET /plans/expiring?withinDays=`
  (padrão 7, de 0 a 60; fichas publicadas de alunos com vínculo ativo que vencem no período ou já venceram, com o
  "hoje" de `America/Sao_Paulo`).
- Criar, listar, editar e publicar exigem vínculo ativo (404 sem ele). O autor continua lendo as fichas que criou depois
  que o vínculo acaba (BR-05); outro personal recebe 404.

## Prescrição por exercício (DEV-0060)

- Cada divisão tem até 30 exercícios, na ordem, com séries (1 a 20), repetições fixas ou em faixa (`repsMin` e
  `repsMax`, de 1 a 100; sem `repsMax`, fixas), carga sugerida (0 a 1000 kg, passos de 0,5), descanso (0 a 600 s),
  observação (até 500) e técnica opcional (`BI_SET`, `TRI_SET`, `DROP_SET`, `REST_PAUSE`), mais até 3 alternativas,
  diferentes do principal e sem repetir (FR-30, FR-31; migration V9).
- O `PUT /plans/{planId}` leva as divisões com os itens e troca o conteúdo do rascunho inteiro. O erro de um campo
  aponta a divisão e o item, como `divisions[1].items[0].sets`.
- Exercício (principal ou alternativa) precisa ser do catálogo ou próprio do autor e não estar arquivado; um que foi
  arquivado depois de entrar na ficha continua nela.
- Publicar exige ao menos um exercício em cada divisão (BR-10): senão, 400 com a divisão.

## Versões da ficha (DEV-0061)

- Editar a ficha publicada (`PUT /plans/{planId}` com `baseVersion`) cria a versão seguinte, já publicada; a anterior
  nunca muda (FR-33, BR-09). O rascunho continua editado no lugar, sem gerar versão.
- `baseVersion` é a versão em que a edição se baseou: obrigatória na publicada (400 sem ela) e, se não for a atual,
  409 sem gravar nada (outra edição chegou antes). Duas edições da mesma base ao mesmo tempo também dão 409, pela
  unicidade (ficha, número). Ficha substituída não aceita edição (409).
- Leitura: `GET /plans/{planId}/versions` e `/versions/{number}` para o autor (mesmo sem vínculo, BR-05);
  `GET /me/plans/{planId}/versions` e `/versions/{number}` para o aluno dono da ficha, só as versões publicadas (o
  rascunho responde 404). Os registros de execução do E6 vão apontar para a versão.

## Alerta de restrição na ficha (DEV-0062)

- A resposta da ficha (criar, ler, listar, editar, publicar) traz `alerts[]`: cada exercício, principal ou alternativa,
  que envolve uma região restrita do aluno, com divisão, posição do item, região e a descrição da restrição (FR-27).
- **Alerta, não bloqueio** (BR-11): salvar e publicar nunca são recusados por restrição.
- Calculado na hora, com as restrições atuais, e só com vínculo ativo: sem vínculo, o autor lê a ficha com `alerts`
  vazio, sem ver as restrições do aluno (BR-05). As versões antigas não trazem alerta.
- Mapa grupo muscular → regiões (`MuscleRegions`):

  | Grupo muscular | Regiões |
  |---|---|
  | `QUADRICEPS`, `HAMSTRINGS`, `GLUTES`, `ADDUCTORS` | `KNEE`, `HIP` |
  | `CALVES` | `ANKLE_FOOT`, `KNEE` |
  | `CHEST`, `SHOULDERS`, `TRICEPS`, `BICEPS` | `SHOULDER`, `ELBOW` |
  | `FOREARMS` | `WRIST_HAND`, `ELBOW` |
  | `BACK` | `SHOULDER`, `THORACIC` |
  | `LOWER_BACK`, `ABS` | `LUMBAR` |
  | `NECK` | `CERVICAL` |
  | `FULL_BODY` | todas |

## Treino do aluno: fichas ativas e sessão (DEV-0065)

- `GET /me/plans/active` (papel `client`): as fichas publicadas do aluno, cada uma com a versão atual, o próximo treino
  da sequência (`nextDivision`, `nextDivisionLetter`), a marca de vencida (o aluno continua vendo e registrando) e a
  sessão aberta, se houver. Os itens trazem nome, mídia e atribuição do exercício e das alternativas, inclusive o
  exercício próprio do personal (BR-13): o aluno não usa as rotas de exercício do personal.
- **De quem é a ficha** (DEV-0212): `professionalName` traz o nome de exibição do personal que publicou a ficha, para
  o cartão da tela Hoje. Vem da projeção `professional` (migration V24), alimentada pelo `ProfissionalCadastrado`
  (`account.professional-registered.v1`, fila `training.account-events`); o evento mais novo por `occurredAt` vence.
  Ausente na ficha própria e para o profissional de quem o evento ainda não chegou (quem se cadastrou antes desta
  entrega, porque o account-service só publica o evento no cadastro).
- **Sessão** (`workout_session`, migration V10): `PUT /me/sessions/{sessionId}` com `planId` inicia o próximo treino; o id
  é gerado pelo app, então repetir não duplica. Uma sessão aberta por ficha (outra responde 409; índice único
  `ux_workout_session_open`). `POST /me/sessions/{sessionId}/finish` finaliza; finalizar de novo não muda nada.
- **Próximo treino:** a divisão seguinte à da última sessão finalizada, em ordem (A→B→C→A); sem sessão, A. Se a versão
  nova tiver menos divisões, volta ao começo pelo resto. A sessão guarda a versão da ficha (BR-09).
- Ficha de outro aluno, rascunho ou sessão de outro aluno respondem 404.
- Testes: o pool de conexões fica em 3 nos testes (`src/test/resources/config/application.yml`), porque cada
  configuração de teste sobe um contexto do Spring (aprendizado `testes-de-integracao.md`).

## Registro por série (DEV-0066)

- `PUT /me/sessions/{sessionId}/sets/{setId}` (papel `client`): carga (0 a 1000 kg, passos de 0,25) e repetições (0 a
  300) reais de uma série de um item da divisão (FR-48; migration V11). O id é gerado pelo app: repetir corrige a
  mesma série (só carga e repetições: outro item ou número com o mesmo id responde 409); outra série no mesmo lugar
  (item e número) responde 409. O id de uma série de outro treino não é corrigido (409) nem apagado (404). `DELETE` apaga.
- A série fica na sessão, que guarda a versão da ficha: depois de o personal editar a ficha, os registros feitos ficam
  na versão anterior e o próximo treino usa a nova (BR-09).
- **Correção no mesmo dia** (BR-08, QUESTÃO-04): até o fim do dia em que o treino começou, em `America/Sao_Paulo`; depois,
  409. Vale também para o treino já finalizado.
- `GET /me/sessions/{sessionId}`: o treino na versão da sessão, com o prescrito de cada item, as séries já feitas e as
  do último treino finalizado com o exercício (`last`), para o app pré-preencher.

## Alternativa e comentário do treino (DEV-0067)

- A série pode trazer `exerciseId`: vazio, vale o exercício do item; senão, precisa ser uma alternativa prevista no
  item (FR-49, "exercício indisponível"). Outro exercício responde 400 no campo.
- O pré-preenchimento usa o exercício realmente feito: o item traz `last` (do exercício do treino) e
  `alternativesLast` (do último treino com cada alternativa).
- `PUT /me/sessions/{sessionId}/feedback`: comentário até 500 caracteres e sensação de 1 (muito fácil) a 5
  (exaustivo), opcionais, no mesmo prazo da correção das séries (migration V12). O treino devolve os dois.

## Recordes pessoais (DEV-0068)

- Calculados na leitura, das séries registradas e dos recordes manuais; não há tabela derivada para manter, e apagar a
  série ou o lançamento desfaz o recorde.
- Por exercício: **maior carga** (com ao menos 1 repetição) e **1RM estimado** por Epley (`carga × (1 + reps/30)`),
  só de 1 a 12 repetições; com 1 repetição vale a própria carga. No empate, vale a marca mais antiga. Cada recorde traz
  a marca que o deu (carga, repetições, data, origem `SET` ou `MANUAL` e o id).
- `previousMaxLoads` (DEV-0282): as maiores cargas anteriores, uma por dia em que a maior carga subiu antes da atual
  (no mesmo dia, vale a maior), da mais nova para a mais antiga, até 5. Vazia na primeira marca.
- `GET /me/records`, `POST /me/records` (201) e `DELETE /me/records/{recordId}` (204, 404 se for de outro aluno):
  o aluno lê e lança à mão (carga de 0,25 a 1000 kg em passos de 0,25, 1 a 300 repetições, data não futura, exercício
  do catálogo ou de uma ficha que recebeu; migration V13).
- `GET /clients/{clientId}/records`: o personal com vínculo ativo lê os recordes do aluno (404 sem vínculo). A
  nutricionista não tem rota (BR-03).

## Ficha própria do aluno (DEV-0069)

- Sem personal, ou junto com ele, o aluno monta a ficha na mesma estrutura (FR-52): rascunho, publicação, versões ao
  editar a publicada e exercício em cada divisão para publicar. Exercício só do catálogo (o próprio é do personal).
- `POST`/`GET /me/own-plans`, `GET`/`PUT /me/own-plans/{planId}` e `POST /me/own-plans/{planId}/publish` (papel
  `client`). Uma própria ativa por vez; publicar outra substitui a anterior.
- **QUESTÃO-03: coexiste.** A ficha própria convive com a do personal e é só do aluno: o personal não a vê (404 por id,
  ausente da lista). Não tem alerta de restrição (o alerta é para o personal, FR-27).
- **Só para consulta com personal ativo** (DEV-0256, decisão do Tito em 01/12/2026): com vínculo de personal ativo,
  dentro do acompanhamento, criar, editar e publicar ficha própria respondem 403 com o título "Ficha própria só para
  consulta"; listar e ver continuam, e a publicada continua aceitando sessão. Encerrado ou vencido o vínculo, a edição
  volta.
- Publicada, aparece em `GET /me/plans/active` e aceita sessão e séries como a do personal.
- Migration V14: `personal_id` opcional e `author` (`PERSONAL` ou `CLIENT`), com a CHECK `ck_workout_plan_author`
  ligando os dois, e o índice único `ux_workout_plan_own_published` (uma própria publicada por aluno).
- O aluno também lê e busca o catálogo em `/exercises` (papel `client`); exercício próprio de personal não aparece.

## Histórico de treinos (DEV-0072)

- `GET /me/sessions?page=` (papel `client`): os treinos finalizados do aluno, do mais novo para o mais antigo, em
  páginas de 20 (a partir de 0; negativa responde 400). Cada um traz a ficha e o treino na versão em que foi feito, as
  datas, quantas séries teve e a sensação. O detalhe é `GET /me/sessions/{sessionId}` (DEV-0066).
- Filtros opcionais (DEV-0282), combinados e com o `total` filtrado: `division` (a letra, de A a Z, sem diferenciar
  maiúscula) e `exercise` (trecho do nome de um exercício com série registrada no treino, sem diferenciar maiúsculas
  nem acentos, pelo `fold_search` da V5; `%` e `_` são literais; até 120 caracteres). Fora das regras, 400 com o campo.
- O histórico e as fichas recebidas são do aluno: continuam depois que o vínculo acaba (BR-06).

## Evolução do treino (DEV-0091)

- `GET /clients/{clientId}/progress/training` (personal com vínculo ativo; sem vínculo, 404) e `GET /me/progress/training`
  (aluno), com `from` e `to` opcionais: padrão das últimas 4 semanas, até 26 semanas (FR-56, FR-58).
- **Aderência:** treinos finalizados contra esperados.
    - Cada ficha publicada espera, por semana, tantos treinos quanto as suas divisões (ABC = 3), na proporção dos dias em
      que valeu (da primeira publicação até a substituição).
    - O período é dividido em semanas de 7 dias a partir do início (a última pode ser menor).
    - O percentual sai do esperado exato, com uma casa; sem treino esperado, fica ausente.
- **Carga e volume por exercício:** um ponto por sessão finalizada com o exercício: a maior carga com ao menos 1
  repetição e o volume (soma de carga × repetições). A alternativa conta como o exercício que foi feito.
- O personal vê só as fichas dele: a ficha própria do aluno não entra (QUESTÃO-03). O aluno vê todas.
- `GET /professionals/me/clients/activity` (personal): cada aluno com vínculo ativo e a data do último treino finalizado
  nas fichas do personal, base da lista de inativos (FR-59).
- Tudo é calculado na leitura, sem tabela derivada. A nutricionista não tem rota (BR-03).


## Assinatura e limite do plano (DEV-0101, DEV-0246)

- Consome o `AssinaturaAlterada` (`account.subscription-changed.v1`, fila `training.account-events`, com fila de
  mensagens mortas) e guarda em `professional_subscription` o `active`, o `validUntil` e, desde a DEV-0230, o
  `paidUntil` e os limites de clientes ativos (`maxActiveClients` do plano pago, `freeMaxActiveClients` do Início).
  O evento mais novo por `occurredAt` vence, inclusive fora de ordem.
- **Limite do plano** (DEV-0246, FR-05): até o `paidUntil` vale o `maxActiveClients`; depois, o
  `freeMaxActiveClients`. Limite nulo é sem limite, e zero é aceito. Com mais clientes ativos (vínculo ativo dentro do
  acompanhamento) que o limite, criar, editar e publicar ficha respondem 403 com o título "Limite do plano" e a conta
  ("Você tem N clientes ativos, e o seu plano permite até M..."). A contagem é feita a cada pedido: um vínculo
  encerrado ou vencido libera de novo, sem outro evento.
- **Evento antigo** (com `validUntil`, anterior à DEV-0230): sem assinatura válida (`validUntil` no passado ou, sem
  ele, `active` falso), as mesmas ações respondem 403 com o título "Assinatura vencida" ("Sua assinatura venceu. Renove
  para criar ou editar prescrições."). Ler o que já existe continua, para o profissional e para o cliente (FR-06,
  BR-14).
- Profissional de quem nenhum evento chegou não é bloqueado. Isso vale para quem se cadastrou antes desta entrega,
  porque o account-service só publica o evento no cadastro.

## Limites do cliente grátis (DEV-0234, PRD 9.2)

- Consome o `DireitoDoClienteAlterado` (`client.entitlement-changed.v1`, na fila `training.client-events`) e guarda em
  `client_entitlement` (V22) o `linkedUntil` e o `plusUntil`. Vale o mais novo por `occurredAt` e, no empate, o último
  a chegar. Payload sem `clientId`, `linked` ou `occurredAt` vai para a `.dlq`. O direito anterior à exclusão da
  conta é descartado, como os eventos de vínculo, e a exclusão apaga a linha.
- **Plano:** Plus enquanto o dia de hoje em São Paulo não passou do `linkedUntil` ou enquanto o instante de agora é
  anterior ao `plusUntil`; grátis no resto, sem esperar outro evento. Cliente sem linha nunca teve vínculo: grátis.
- **No grátis**, com 403 e o título "Limite do plano grátis":
    - criar ficha própria quando já existe uma, de qualquer estado (`POST /me/own-plans`); as que existem continuam
      editáveis e publicáveis;
    - a evolução (`GET /me/progress/training`) com início antes de 90 dias atrás, contando hoje; o padrão de 4 semanas
      e as 12 semanas do app ficam dentro;
    - lançar recorde à mão (`POST /me/records`); os automáticos continuam, e os manuais que já existem continuam na
      lista, na exportação e podem ser apagados.
- A lista dos treinos, as fichas recebidas e a exportação não têm limite (FR-62). A evolução vista pelo personal não
  passa por esse limite.

## Exclusão do cliente (DEV-0162)

O consumidor dos eventos do client-service também recebe o `ContaExcluida` (`client.account-deleted.v1`) e aplica o
[ADR-012](../../docs/00-oficial/adr/ADR-012-retencao-e-exclusao.md), na transação do consumo idempotente:

- **Sai de vez:** sessões e séries registradas (com os comentários), recordes manuais, restrições de mobilidade, a ficha própria e as projeções do cliente e dos vínculos. A projeção `professional` (DEV-0212) fica: é o lado profissional da mesma conta, que o ADR-012 mantém.
- **Fica:** as fichas dos personais, com todas as versões, com o id do cliente trocado por um id aleatório (o mesmo para todas
  as prescrições dessa pessoa).
- **Lista de contas excluídas** (`deleted_account`): só o id e a data, com expurgo a cada
  `fithub.deleted-accounts.purge-interval` (padrão 6 h) do que passou de 30 dias.
- O `VinculoEncerrado` da exclusão chega antes do `ContaExcluida` (mesma fila, ordem do outbox) e corta o acesso
  mesmo que o consumo do segundo atrase.

## Exportação dos dados (DEV-0166)

| Rota | Quem | Resposta |
|---|---|---|
| `GET /me/export` | cliente | Todos os dados que o training tem do cliente do token |

- **O que entra:** as fichas dos personais (só as versões publicadas, que são as que o cliente vê), a ficha própria
  (com os rascunhos), as sessões com as séries, os comentários e a sensação, os recordes e as restrições de mobilidade.
- O rascunho da ficha do personal fica de fora: ainda não foi entregue ao cliente.
- O app junta com a exportação do client-service (DEV-0104) e do nutrition (DEV-0167), na tela da DEV-0168.

## Auditoria de acesso (DEV-0170)

- Cada leitura das restrições de mobilidade do aluno pelo personal vinculado (`GET /clients/{clientId}/restrictions`)
  fica registrada em `professional_access_log` (V17): quem leu, de quem, o quê e quando, nunca o conteúdo. A leitura
  do próprio aluno não grava.
- Abrir a ficha com alertas de restrição (DEV-0062) também registra a leitura, porque o alerta mostra a região e a
  descrição da restrição. Registra quando o aluno tem restrições, mesmo sem alerta na ficha (achado do PR #312).
- **Expurgo:** a cada `fithub.access-log.purge-interval` (padrão 6 h), sai o que passou de 6 meses (ADR-012, item 6).
  Fica mesmo depois da exclusão da conta, até o prazo.
- **Exportação:** `GET /me/export` traz o registro em `accessLog`.

## Reaplicar as exclusões depois de restaurar um backup (DEV-0172)

- Depois de restaurar um backup (DEV-0108), o dado de quem excluiu a conta depois do backup volta. A restauração grava
  um marcador em `restore_pending`, e o expurgo periódico da lista `deleted_account`, que também roda na subida do
  serviço, reaplica a exclusão de cada conta da lista e apaga o marcador. Só apaga, sem evento e sem mudar a data da
  lista.
- Sem marcador, a reaplicação não roda: o dado criado depois da exclusão, como o perfil de cliente recriado por quem
  também é profissional, não é apagado por ela. A exceção é restaurar um backup feito depois da recriação e ainda
  com o id na lista (até 30 dias depois da exclusão): a reaplicação apaga também o perfil recriado.

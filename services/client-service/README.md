# client-service

Dono de: perfil e perfil de saúde do cliente, vínculos e consentimentos, avaliações corporais e fotos.

Esqueleto da DEV-0141, com o template da DEV-0015 (estrutura, execução e testes em [services/README.md](../README.md)). Responsabilidades e eventos: [ENGENHARIA.md §2–3](../../docs/00-oficial/ENGENHARIA.md).

## Perfil do cliente (DEV-0032)

| Rota | Resposta |
|---|---|
| `PUT /clients/me/profile` | 201 cria; 200 atualiza; 400 com o campo inválido |
| `GET /clients/me/profile` | 200 com o perfil e a idade calculada; 404 se ainda não houver |

- A conta é sempre o `sub` do token; não existe leitura do perfil de outra pessoa (a do profissional
  vinculado chega na DEV-0040).
- Campos: nome (1 a 200), data de nascimento, gênero (`FEMALE`, `MALE`, `OTHER`, `PREFER_NOT_TO_SAY`),
  altura em cm (100 a 250) e objetivo (`WEIGHT_LOSS`, `HYPERTROPHY`, `CONDITIONING`, `HEALTH`, `OTHER`).
- **Idade mínima de 18 anos** enquanto a QUESTÃO-05 do PRD (menores de idade) estiver aberta:
  `ClientProfile.MINIMUM_AGE`.
- A idade é calculada na leitura, nunca gravada (FR-09). Criar e atualizar são um upsert: pedidos
  simultâneos da mesma conta terminam com um perfil, e só um deles responde 201.

## Perfil de saúde (DEV-0033)

| Rota | Resposta |
|---|---|
| `PUT /clients/me/health` | 200 grava (substitui o anterior); 400 com o campo inválido, ou sem o aceite do termo do perfil de saúde (`consent`) enquanto a conta não aceitou a versão vigente; 409 sem o perfil do cliente, ou termo desatualizado (DEV-0179) |
| `GET /clients/me/health` | 200 com as condições e o texto livre; 404 se ainda não houver |
| `GET /clients/me/health/terms` | 200 com o termo do perfil de saúde (`termsVersion`, `termsText`) e se a conta já o aceitou (`accepted`). O aceite fica em `health_consent`, com a versão e o momento, sai com a conta na exclusão e aparece na exportação em `healthConsents` (DEV-0179) |

- Dado sensível (LGPD, art. 11): nunca vai para log, mensagem de erro ou evento. O teste
  `HealthProfileApiTest.theHealthDataNeverAppearsInTheLog` confere a saída do serviço.
- Condições como conjunto (`DIABETES`, `HYPERTENSION`, `PREGNANCY`, `RECENT_SURGERY`, `OTHER`): repetidas
  contam uma vez, lista vazia é nenhuma. Texto livre opcional de até 1000 caracteres.
- Exige o perfil do cliente já criado (409 com Problem Details); a chave estrangeira garante o mesmo no banco.

## Evento ClienteAtualizado (DEV-0034)

- Gravado no outbox (`client.client-updated.v1`, exchange `fithub.client`) na mesma transação do perfil:
  gravação desfeita não publica.
- Sai na criação do perfil e quando nome, nascimento ou gênero mudam; mudar só altura ou objetivo não publica.
  O payload leva o estado completo desses campos, `clientId` (a conta do Keycloak) e `occurredAt`.
- A gravação trava o perfil (`select ... for update`) para comparar o antes e o depois. Sem o antes, o evento
  sai: um a mais é inofensivo para o consumidor, que substitui a cópia local.

## Convites (DEV-0035)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /invitations` | `personal` ou `nutritionist` | 201 com link, código e `emailSent`; 400 e-mail inválido; 403 sem o papel; 409 se o `ProfissionalCadastrado` ainda não chegou |
| `GET /invitations` | idem | Convites do profissional, com a situação (`PENDING`, `EXPIRED`, `ACCEPTED`, `CANCELLED`) |
| `DELETE /invitations/{id}` | idem | 204 (repetir também é 204); 404 se não for dele; 409 se já aceito |
| `POST /invitations/public-lookup` | sem login (DEV-0229) | só `{"token"}` do link, nunca o código: nome e tipo do profissional e o e-mail do convite (vazio no convite para compartilhar), nada do vínculo; 404 desconhecido ou sem token; 410 vencido, usado ou cancelado. Fica em `fithub.security.public-paths` |
| `POST /invitations/lookup` | qualquer conta | `{"token"}` ou `{"code"}`: nome e tipo do profissional e o que será compartilhado; 404 desconhecido; 410 vencido, usado ou cancelado |
| `GET` e `POST /professionals/me/invite-code` | `personal` ou `nutritionist` | Consulta ou troca o código pessoal (o antigo deixa de valer) |

- Token (256 bits, base64url) e código (8 caracteres sem 0/O e 1/I) saem de `SecureRandom` e só existem em
  claro na resposta da criação e no e-mail; o banco guarda o hash SHA-256. Nada disso vai para log, e a consulta
  usa `POST` para o segredo não aparecer em URL.
- Convite vale 7 dias e é de uso único (o aceite é a DEV-0036). O link é `fithub.invitations.link-base` +
  token (padrão `fithub://convite/`, aberto pelo app mobile).
- E-mail pelo SMTP (`spring.mail.*`; padrão o Mailpit do compose em `localhost:1025`). Falha de envio não
  desfaz o convite: `emailSent` volta `false` e o profissional compartilha o link. O health não depende do SMTP.
- Projeção de profissionais: consumidor do `ProfissionalCadastrado` na fila `client.professional-registered`
  (idempotente pela `java-commons`; 3 tentativas e depois `client.professional-registered.dlq`). O id é o
  `sub` do profissional (ADR-009), então o token identifica quem convida.
- Plano pago do profissional (DEV-0359, ADR-021 item 9): consumidor do `AssinaturaAlterada` na fila
  `client.professional-subscription-changed` (idempotente; payload fora do contrato vai direto para a `.dlq`). Guarda só
  o `paidUntil` em `professional_paid_plan` (V31; nulo sem período pago), com o evento mais novo valendo (`occurredAt`,
  o mesmo instante também). A linha sai na exclusão da conta sem cadastro de profissional; a que também é de
  profissional fica com ela. Serve à lista filtrável do admin (DEV-0354).

## Aceite e consentimento (DEV-0036)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /links` | cliente (perfil já criado) | `{"token"}` ou `{"code"}` (convite ou código pessoal), `"consent": true`, `"termsVersion": "v2"`: 201 com o vínculo; 400 sem consentimento; 404 desconhecido; 409 vínculo ativo do mesmo tipo, consigo mesmo, termo desatualizado ou sem perfil; 410 convite sem validade |

- O termo (`ConsentTerms`, versão `v2` desde a DEV-0160, com as restrições) e o escopo vêm na consulta do convite (`termsVersion`, `termsText`,
  `sharedData`); o aceite repete a versão mostrada. Mudar o texto exige uma versão nova.
- Vínculo, consentimento (data, escopo e versão; sem IP nem aparelho) e a baixa do convite numa transação.
- Garantias no banco: `ux_client_link_active_type` (1 ativo de cada tipo por cliente, BR-07),
  `uq_client_link_invitation` (um convite, um vínculo) e `ck_client_link_not_self`.
- Recusar é não aceitar: sem `consent: true`, nada é gravado e o convite continua pendente.

## Encerramento e listas de vínculos (DEV-0037)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /links/{id}/end` | cliente ou profissional que é parte | 200 com `status`, `endedAt` e `endedBy` (repetir devolve o primeiro encerramento); 404 se a conta não for parte |
| `GET /links` | cliente | Vínculos ativos e encerrados, com o nome do profissional, a versão do último termo aceito (`consentVersion`) e `consentOutdated` (ativo com termo de versão anterior) |
| `POST /links/{id}/consent` | cliente do vínculo | `"consent": true`, `"termsVersion"` vigente: 200 com a versão que passou a valer; aceitar de novo a vigente não grava nada; 400 sem consentimento; 404 se a conta não for o cliente; 409 termo desatualizado ou vínculo encerrado (DEV-0160) |
| `GET /professionals/me/clients` | `personal` ou `nutritionist` | Clientes com vínculo ativo (só nome e data; perfil e saúde são da DEV-0040) |

- O encerramento é imediato e definitivo (BR-05): o vínculo encerrado não volta, e o cliente pode aceitar outro
  profissional do mesmo tipo (BR-07). `ck_client_link_ended` exige data e autor no encerrado.
- Dois encerramentos ao mesmo tempo: vale o que o banco gravou primeiro (`update ... where status = 'ACTIVE'`).

## Eventos de vínculo (DEV-0038)

- `VinculoAtivado` (`client.link-activated.v1`) no aceite e `VinculoEncerrado` (`client.link-ended.v1`) no
  encerramento, gravados no outbox na mesma transação (exchange `fithub.client`). Operação desfeita não publica.
- Os payloads levam só ids (os `sub` das contas, ADR-009), o tipo, o escopo do consentimento (`profile`,
  `health_profile`, `body_assessments`, `photos`), quem encerrou e as datas; nenhum dado do perfil ou da saúde.
- Encerrar de novo, ou perder a corrida de um encerramento simultâneo, não publica outro `VinculoEncerrado`.

## Direito do cliente (DEV-0233, FR-61)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /clients/me/entitlement` | cliente | `plan` (`FREE` ou `PLUS`, agora), `reason` (`LINKED`, `AFTER_LINK`, os 30 dias depois do fim do vínculo, `PAID`, o Plus assinado, ou `COURTESY`, o Plus de cortesia do admin; ausente no grátis), `linkedUntil` (o último dia de acompanhamento entre os vínculos ativos) e `plusUntil` (o fim mais tardio entre os 30 dias, o Plus pago e a cortesia; ausente sem nenhum deles) |

- Com vínculo ativo dentro do acompanhamento, o cliente tem tudo do Plus, pago pelo profissional; sem vínculo, fica no
  grátis, a não ser nos 30 dias de Plus depois do fim do vínculo (DEV-0236): contados do fim do último dia de
  acompanhamento ou do encerramento, o que vier antes, pelo vínculo que terminou mais tarde. O Plus assinado (DEV-0302) chega pelo
  `PlusDoClienteAlterado` na fila `client.client-plus-changed` (DEV-0305), gravado em `client_paid_plus` (V25) só se não
  for mais antigo que o último e se não for de até o instante da exclusão da conta (o posterior vale, para quem volta e assina de novo); fora do vínculo, vale o Plus que termina mais tarde (o pago
  no empate), e cada evento aplicado republica o direito. O Plus de cortesia do admin (DEV-0333, abaixo) entra do mesmo
  jeito: vale o fim mais distante, com o pago antes da cortesia e a cortesia antes dos 30 dias no empate.
- Cada `VinculoAtivado`, `VinculoEncerrado` e `VinculoRenovado` é seguido, na mesma transação, do
  `DireitoDoClienteAlterado` (`client.entitlement-changed.v1`) com o direito como ficou: `linked`, `linkedUntil` e
  `plusUntil` (que o vínculo ativo já leva, porque o vencimento do acompanhamento não gera evento). O consumidor troca de grátis para Plus e de volta pelas datas, sem esperar outro evento.
- A subida republica o direito de todos os clientes que já tiveram vínculo, têm o Plus pago ou uma cortesia uma vez por versão
  (`ClientEntitlements.PUBLICATION_VERSION`, tabela `client_entitlement_publication`, V21). Quem cria um consumidor
  novo sobe a versão para ele receber o direito de quem já existe, e o binding novo entra em
  `infra/compose/rabbitmq/topology` (DEV-0271): em produção ele existe antes da subida que republica. Está na versão 5, desde o Plus pago da DEV-0305 (a 4 veio com o `plusUntil` da DEV-0236, a 3 veio com o consumo do nutrition
  (DEV-0292), e a 2, com o do training, DEV-0234).

### Limites do grátis no client-service (DEV-0235, DEV-0272, PRD 9.2)

- A avaliação online registra só o peso: circunferências ou % de gordura da bioimpedância dão 403 "Limite do plano
  grátis". As dobras, online, já eram recusadas (400).
- Não entram fotos novas: pedir a URL de envio e confirmar o envio dão 403. A confirmação também é barrada, para a URL
  pedida ainda no Plus não guardar foto depois da queda para o grátis.
- A série da evolução corporal começa no máximo 90 dias antes de hoje, contando hoje (DEV-0272): sem `from`, começa
  nesse dia, como o app pede; um período que começa antes dá 403. A série que o profissional vê não muda.
- O que o cliente já tem continua visível, na exportação e excluível (FR-62). A avaliação presencial é do
  profissional vinculado e não passa por esse limite.

## Aviso do fim do acompanhamento (DEV-0244, FR-63)

- **E-mail das contas** (`account_email`, V22, decisão do Tito em 01/12/2026): a claim `email` do token é gravada
  quando o cliente cria ou edita o perfil e aceita um convite, e quando o profissional lê ou troca o código pessoal e
  cria um convite. Todo vínculo nasce do código ou do convite. Token sem e-mail, ou com mais de 320 caracteres, não
  grava nada; o mesmo e-mail não regrava a linha.
- **Rotina** (`fithub.links.notice-interval`, padrão 1 h): os vínculos ativos com a data do acompanhamento entre hoje e
  daqui a 7 dias (America/Sao_Paulo) mandam um e-mail ao cliente e outro ao profissional, para quem tem e-mail guardado.
  O texto traz os nomes, o tipo do profissional e a data, sem dado de saúde.
- **Uma vez:** cada aviso (vínculo, data e destinatário) é reservado em `follow_up_notice` antes do envio, com chave
  única; com duas instâncias, só quem reservou envia. Uma renovação traz uma data nova e um aviso novo. O envio que falha
  (inclusive por uma exceção inesperada) fica com `failed_at` e volta depois de uma hora, atrás dos avisos nunca tentados,
  sem parar os outros. A conta sem e-mail recebe o aviso quando o e-mail chegar, se ainda estiver na janela.
- O log traz só a quantidade de avisos, nunca endereços nem nomes.

## Leitura pelo profissional vinculado (DEV-0040)

| Rota | Quem | Resposta |
|---|---|---|
| `GET /professionals/me/clients/{clientId}/profile` | `personal` ou `nutritionist` com vínculo ativo | 200 com o perfil e a idade; 404 sem vínculo ativo |
| `GET /professionals/me/clients/{clientId}/health` | idem | 200 com a saúde; 404 sem vínculo ativo ou sem saúde informada |

- Vínculo encerrado corta o acesso na hora (BR-05). Personal e nutricionista vinculados leem os dois (BR-04).
- Cada leitura da saúde grava `health_access_log` (profissional, cliente, data) antes de o dado sair; a tabela não
  tem coluna para o conteúdo lido (NFR-03).

## Avaliação corporal (DEV-0044)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /clients/me/assessments` | cliente | 201, avaliação `ONLINE` com o cliente como autor; 400 com o campo; 403 no grátis com medidas ou % de gordura (DEV-0235) |
| `GET /clients/me/assessments` | cliente | Histórico, da medição mais recente para a mais antiga |
| `DELETE /clients/me/assessments/{id}` | cliente | 204; 404 se não for dele |
| `POST /professionals/me/clients/{clientId}/assessments` | profissional com vínculo ativo | 201, avaliação `PRESENTIAL` com o profissional como autor; 404 sem vínculo |
| `GET /professionals/me/clients/{clientId}/assessments` | idem | Histórico do cliente |
| `GET /clients/me/assessments/series` | cliente | Série da evolução corporal (DEV-0093); `from` e `to` opcionais, 400 se invertidos; no grátis, começa no máximo 90 dias antes de hoje e dá 403 se o período começar antes (DEV-0272) |
| `GET /professionals/me/clients/{clientId}/assessments/series` | profissional com vínculo ativo | A mesma série do cliente; 404 sem vínculo |

- Peso de 20 a 400 kg; circunferências (pescoço, tórax, cintura, abdômen, quadril, braço, antebraço, coxa e
  panturrilha) de 10 a 300 cm, opcionais; até 1 casa decimal; medição não pode estar no futuro.
- `sexForFormulas` (`FEMALE` ou `MALE`) é opcional e só serve aos cálculos de % de gordura (DEV-0045 e 0046).
- Imutável: corrige-se registrando outra; só o cliente, dono dos dados, exclui.
- **Dobras e Pollock (DEV-0045):** só na presencial, em mm (1 a 80): peitoral, axilar média, tríceps, subescapular,
  abdominal, suprailíaca e coxa. Com `sexForFormulas` e o nascimento do perfil, a gravação calcula o % de gordura por
  Jackson & Pollock de 3 e 7 dobras (equação de Siri), devolvido em `bodyFat` com a origem (`POLLOCK_3`, `POLLOCK_7`).
  Sem os dados do protocolo, a avaliação é gravada sem o valor.
- **Marinha (DEV-0046):** na avaliação online, com `sexForFormulas`, pescoço, cintura, quadril (mulher) e a altura do
  perfil, a gravação estima o % de gordura pela fórmula da Marinha dos EUA (origem `NAVY`) e grava a altura usada.
  Medida faltando: avaliação gravada sem a estimativa (fluxo alternativo do PRD).
- **Série da evolução (DEV-0093, FR-56 a FR-58):** o peso, uma série por circunferência medida (na ordem do formulário)
  e uma série de % de gordura por método (`POLLOCK_3`, `POLLOCK_7`, `NAVY`, `BIOIMPEDANCE`), em ordem de data da
  medição. Métodos nunca se misturam numa série (BR-12); valor não medido não vira ponto. Sem `from` e `to`, todo o
  histórico.
- **Bioimpedância (DEV-0047):** `bioimpedanceBodyFatPercent` (3 a 70%) em qualquer avaliação, sem cálculo, devolvido com a
  origem `BIOIMPEDANCE`, separado dos calculados.

## Fotos de evolução (DEV-0048)

| Rota | Quem | Resposta |
|---|---|---|
| `POST /clients/me/assessments/{id}/photos/{pose}/upload-url` | cliente | URL pré-assinada de `PUT` (5 min) e `uploadId`; 400 se não for JPEG/PNG; 403 no grátis (DEV-0235) |
| `POST /clients/me/assessments/{id}/photos/{pose}/confirm` | cliente | Confere tipo e tamanho (até 10 MB) no objeto; substitui a foto anterior da pose; 403 no grátis (DEV-0235) |
| `GET /clients/me/assessments/{id}/photos` | cliente | Fotos com URL pré-assinada de leitura (5 min) |
| `DELETE /clients/me/assessments/{id}/photos/{pose}` | cliente | 204; o arquivo sai do bucket |
| `GET /professionals/me/clients/{clientId}/assessments/{id}/photos` | profissional com vínculo ativo | Fotos com URL de leitura; 404 sem vínculo |

- Poses `FRONT`, `SIDE` e `BACK`, uma foto por pose. O bucket nunca é público; URLs e chaves de objeto não vão para log.
- Excluir a avaliação ou a foto de uma pose apaga do bucket tudo o que está sob o prefixo dela, inclusive envios que
  nunca foram confirmados. A confirmação grava a foto nova antes de apagar a anterior e os envios pendentes da pose.
- Expurgo: a cada `fithub.storage.purge-interval` (padrão 1 h), saem os envios não confirmados gravados há mais de
  `fithub.storage.pending-max-age` (padrão 1 h). O log traz só a quantidade.
- Configuração: `S3_ENDPOINT` (padrão `http://localhost:8333`, o SeaweedFS do compose), `S3_PUBLIC_ENDPOINT` (o endereço
  que o app alcança, usado nas URLs assinadas), `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` e `S3_PHOTOS_BUCKET`
  (padrão `fithub-photos`, criado no primeiro envio se não existir).

## Exclusão da conta (DEV-0105)

| Rota | Quem | Resposta |
|---|---|---|
| `DELETE /clients/me` | cliente | 204; repetir também responde 204 |

Aplica o [ADR-012](../../docs/00-oficial/adr/ADR-012-retencao-e-exclusao.md):

- **Sai de vez, em uma transação:** perfil, saúde, avaliações e fotos registradas, vínculos e consentimentos (com os
  avisos do acompanhamento, em cascata), o e-mail guardado para o aviso (DEV-0244) e o e-mail dos convites que o
  cliente aceitou ou que estavam pendentes para o e-mail do token. Se a conta também é de profissional, o e-mail volta a
  ser guardado na próxima leitura do código pessoal.
- **Na mesma transação:** o `ContaExcluida` (`client.account-deleted.v1`, só o id) vai para o outbox, e o id entra na
  lista `deleted_account` (V13). O evento sai sempre, mesmo sem nada aqui, porque training e nutrition podem ter
  dado do cliente.
- **Depois do commit:** saem do bucket os objetos sob `clients/<id>/`. Com o armazenamento fora do ar, o expurgo de
  envios não confirmados os apaga, porque nenhuma foto registrada aponta mais para eles.
- **Fica:** o registro das leituras de dados sensíveis pelos profissionais (saúde, avaliações e fotos; DEV-0040 e
  DEV-0106, por 6 meses) e o lado profissional da mesma conta.
- **Expurgo da lista:** a cada `fithub.deleted-accounts.purge-interval` (padrão 6 h), saem os ids excluídos há mais
  de 30 dias. O log traz só a quantidade.
- O login no Keycloak e os dados de training e nutrition saem nos consumidores do evento (DEV-0161, DEV-0162 e
  DEV-0163).

## Exportação dos dados (DEV-0104)

| Rota | Quem | Resposta |
|---|---|---|
| `GET /clients/me/export` | cliente | Todos os dados que o client-service tem do cliente do token |

- **O que entra:** o e-mail guardado para o aviso do acompanhamento (DEV-0244), perfil, perfil de saúde, avaliações com as fotos (URL pré-assinada de 5 minutos), vínculos ativos
  e encerrados com o consentimento de cada um (escopo, versão do termo e data) e as leituras do perfil de saúde pelos
  profissionais (quem e quando, sem o conteúdo), além do Plus pago e da última cortesia do Plus com os motivos
  (`plusCourtesy`, DEV-0333).
- O app junta esta exportação com a do training (DEV-0166) e a do nutrition (DEV-0167), na tela da DEV-0168.

## Último acesso (DEV-0297)

- Toda requisição autenticada de uma conta com o papel `client` conta como acesso: o `ClientAccessInterceptor` grava,
  depois da requisição, o dia no calendário de São Paulo em `client_last_access` (V26). O upsert só escreve quando a
  data guardada é anterior, então há no máximo uma escrita por cliente por dia, e só para quem tem perfil: a conta
  excluída não é recriada pelo token que ainda vale. A falha ao gravar só vai para o log e nunca muda a resposta.
- Quem já tinha perfil começou com a data da migration. O dado entra na exportação (`lastAccessOn`) e sai na exclusão
  da conta. Serve ao expurgo das fotos do grátis inativo (ADR-012, item 7; DEV-0298).

## Números do negócio (DEV-0329)

| Rota | Quem | Resultado |
|---|---|---|
| `GET /admin/metrics` | admin | Só contagens: clientes com perfil, clientes e profissionais ativos (último acesso a partir de `activeSince`, hoje e os 29 dias anteriores), vínculos ativos por tipo (dentro da data do acompanhamento) e clientes novos em cada um dos últimos 12 meses de São Paulo |

- O acesso do profissional é gravado como o do cliente, pelo mesmo `ClientAccessInterceptor`: a requisição autenticada
  de uma conta com o papel `personal` ou `nutritionist` grava o dia em `professional_last_access` (V29), no máximo uma
  vez por dia e só para quem tem o cadastro do profissional. Serve só à contagem dos ativos; sai com o profissional.
- As regras de contagem estão no [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md) ("Números do
  negócio").

## Busca e detalhe da conta no admin (DEV-0330)

| Rota | Quem | Resultado |
|---|---|---|
| `POST /admin/accounts/search` | admin | `{"query": "..."}`: com `@`, o e-mail exato (sem diferenciar maiúsculas); sem `@`, pelo menos 2 letras de um trecho do nome do perfil de cliente ou do profissional (`%` e `_` valem como letras). Até 20 contas, em ordem de nome: id, nome, e-mail, se é cliente e o tipo de profissional. 400 para termo vazio, curto ou com mais de 320 caracteres |
| `GET /admin/accounts/{accountId}` | admin | Nome, e-mail, o lado cliente (criação do perfil, último acesso, plano e o motivo do Plus), o lado profissional (tipo, chegada do cadastro, último acesso) e todos os vínculos da conta, como cliente e como profissional, com a outra parte, o início, a data do acompanhamento e o estado no dia. 404 sem perfil, sem cadastro de profissional e sem e-mail |

- A busca vai no corpo de um POST para o e-mail e o nome não ficarem na URL. O nome vem do `client_profile` ou da
  projeção `professional`, e o e-mail, do `account_email` (DEV-0244): nada de Keycloak. Nada de saúde nem dos outros
  campos do perfil sai daqui.
- Cada conta que aparece na busca grava `ACCOUNT_FOUND`, e cada detalhe, `ACCOUNT_VIEWED`, em `admin_action_log` (V30,
  o mesmo formato da tabela do account-service), com o admin, a conta e o instante, na mesma transação. O termo buscado
  não é gravado.

## Plus de cortesia no admin (DEV-0333)

| Rota | Quem | Resultado |
|---|---|---|
| `POST /admin/accounts/{accountId}/plus-courtesy` | admin | `{"until": "2027-01-31", "reason": "..."}`: concede (ou troca) a cortesia até o fim do dia `until` em São Paulo, de hoje até 12 meses a partir de hoje, com o motivo de 1 a 200 caracteres. 200 com a cortesia; 400 com o campo (`until` ou `reason`); 409 `PROFILE_REQUIRED` para conta sem perfil de cliente (só profissional, excluída ou desconhecida) |
| `POST /admin/accounts/{accountId}/plus-courtesy/end` | admin | `{"reason": "..."}`: encerra agora a cortesia que vale. 200 com a cortesia encerrada; 400 sem motivo; 409 `PLUS_COURTESY_NOT_ACTIVE` sem cortesia valendo |

- A cortesia fica em `client_plus_courtesy` (V32, uma linha por cliente) e entra no direito do cliente como o motivo
  `COURTESY`: o `DireitoDoClienteAlterado` leva o `plusUntil` aos outros serviços, sem cobrança e sem o account-service.
  Concessão e encerramento travam o direito, gravam e só então tiram o instante do evento.
- O detalhe (`GET /admin/accounts/{accountId}`) traz `client.plusCourtesy` (o último dia, o motivo, a concessão, o
  encerramento com o motivo e se vale agora); a lista conta a cortesia valendo como Plus. A exportação do titular traz
  `plusCourtesy`, com os motivos; a exclusão da conta a apaga.
- Cada concessão grava `PLUS_COURTESY_GRANTED` e cada encerramento `PLUS_COURTESY_ENDED` em `admin_action_log`, com a
  data e o motivo. Regras no [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md) item 12.

## Reenvio de convite no admin (DEV-0364)

| Rota | Quem | Resultado |
|---|---|---|
| `POST /admin/accounts/{accountId}/invitations/{invitationId}/resend` | admin | `{"reason": "..."}`: reenvia por e-mail o convite pendente do profissional `accountId`, com o motivo de 1 a 200 caracteres. O mesmo convite (id, e-mail e duração do acompanhamento) ganha token e código novos (só o hash fica no banco) e mais 7 dias de validade; o link e o código anteriores deixam de valer. 200 com o convite (`id`, `email`, `createdAt`, `expiresAt`) e `emailSent`; 400 sem motivo ou com mais de 200 caracteres; 404 para convite que não existe, de outro profissional ou sem e-mail; 409 `INVITATION_NOT_PENDING` para convite aceito, vencido ou cancelado, sem e-mail |

- O detalhe (`GET /admin/accounts/{accountId}`) traz `professional.pendingInvitations`: os convites por e-mail
  pendentes e dentro da validade, do mais novo para o mais antigo, com o e-mail do convidado, a criação e a validade.
  Saem na mesma leitura auditada como `ACCOUNT_VIEWED`.
- O reenvio trava a linha do convite (`for update`) antes de tirar o instante; o aceite grava só se o token ainda é o
  que ele leu (`markAccepted` com o `token_hash`). Reenvio e aceite simultâneos não se cruzam: quem chega depois recebe
  409 (reenvio de convite aceito) ou 410 (aceite pelo link trocado).
- O e-mail sai depois do commit, como na criação; se o SMTP falhar, `emailSent` vem `false` e o link novo já vale.
- Cada reenvio grava `INVITATION_RESENT` em `admin_action_log`, com o id do convite, a validade anterior e a nova e o
  motivo, sem o e-mail do convidado. Regras no [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md) item 14.

## Lista de contas no admin (DEV-0354)

| Rota | Quem | Resultado |
|---|---|---|
| `POST /admin/accounts/list` | admin | `{"type", "plan", "active", "sort", "page"}`, todos opcionais: tipo `CLIENT` ou `PROFESSIONAL`; plano `FREE`, `PLUS` (o cliente com o Plus) ou `PAID` (o profissional pago); ativo (acesso hoje ou nos 29 dias anteriores, em São Paulo); ordem `CREATED_AT` (padrão, da mais nova), `LAST_ACCESS` ou `PAID_UNTIL` (do fim do período pago mais próximo); página a partir de 0. Até 50 contas por página, com `hasNext`: id, nome, e-mail, a criação mais antiga dos dois lados, o acesso mais recente, o plano do cliente e o tipo e o `paid` do profissional. 400 para página negativa ou valor fora da lista |

- O plano do cliente é o mesmo do detalhe (vínculo, 30 dias depois do fim dele, o Plus pago ou a cortesia); o do profissional é
  pago com o `paid_until` da projeção `professional_paid_plan` (V31) depois de agora. Com o tipo, o filtro de plano
  vale para aquele lado; sem ele, `FREE` é a conta sem o Plus e sem o plano pago. Regras no
  [ADR-021](../../docs/00-oficial/adr/ADR-021-painel-de-admin.md) item 10.
- Cada página grava `ACCOUNTS_LISTED` em `admin_action_log`, sem alvo, com os filtros e a página no valor novo, e
  `ACCOUNT_LISTED` para cada conta mostrada. A próxima cobrança e o atraso vêm do account-service
  (`POST /admin/accounts/billing`); a web junta as duas respostas.

## Fotos de evolução por inatividade (DEV-0298)

- `InactivePhotosScheduler` roda a cada `fithub.photos.inactivity-interval` (padrão 6 h). As regras andam por dia, então
  rodar mais vezes não repete nada; o intervalo menor só garante a rodada diária entre reinícios.
- **Aviso:** aos 5 meses sem entrar (`client_last_access`), quem está no grátis, tem foto de evolução ou do prato
  (DEV-0310) e tem e-mail
  guardado recebe o e-mail, uma vez por período de inatividade (`inactive_photos_notice`, V27; o período é o dia do
  último acesso). A reserva vem antes do envio; sem confirmação, o aviso volta depois de 1 h. O e-mail traz o dia da
  exclusão e o link que abre o app (`fithub.photos.app-link`, padrão `fithub://`), onde entrar cancela e o Perfil tem
  o "Baixar meus dados".
- **Exclusão:** no dia informado (os 6 meses, ou 30 dias depois do aviso se ele atrasou), só com o aviso do período
  atual enviado. Na transação, a trava do direito e a do último acesso; depois, a releitura do período e do plano.
  Saem os registros das fotos; a avaliação fica com `photos_erased_for_inactivity_at` (`photosErasedForInactivityAt`
  na API). Os objetos saem um a um depois do commit; o que falhar fica para o expurgo dos envios não confirmados.
- **Evento:** `client.inactive-photos-erased.v1` (`FotosApagadasPorInatividade`) pelo outbox, para o nutrition apagar
  as fotos do prato (DEV-0299). Sai também quando o cliente só tem foto do prato (DEV-0310).
- **Fotos do prato (DEV-0310):** a fila `client.meal-photos-changed` consome o `nutrition.meal-photos-changed.v1`
  (DEV-0312) e projeta em `client_meal_photos` (V28) se o cliente tem foto do prato; o evento mais novo por
  `occurredAt` vence, e o de até o instante da exclusão da conta não recria o dado. O aviso e a exclusão valem para
  quem tem foto de evolução ou do prato, e o e-mail cita as duas. Evento sem `clientId`, `hasPhotos` ou `occurredAt`
  vai direto para a DLQ, sem reentrega. A exclusão não muda a projeção: ela converge quando o nutrition, ao apagar as
  fotos, publica `hasPhotos=false`. Até lá, outra rodada pode publicar a exclusão de novo, sem efeito, porque o
  consumidor do nutrition é idempotente.
- **Dados do titular:** os avisos e a projeção entram na exportação (`inactivePhotosNotices` e `hasMealPhotos`) e
  saem na exclusão da conta.

## Auditoria de acesso (DEV-0106)

- Cada leitura de dado sensível pelo profissional vinculado fica registrada em `health_access_log` (V7 e V14): quem
  leu, de quem, o quê (`resource`: `HEALTH`, `ASSESSMENTS` ou `PHOTOS`) e quando, nunca o conteúdo.
- Gravam: a saúde (DEV-0040), a lista de avaliações, a série corporal e as fotos de uma avaliação. A leitura do
  próprio cliente não grava.
- **Expurgo:** a cada `fithub.access-log.purge-interval` (padrão 6 h), sai o que passou de 6 meses (legítimo
  interesse e dever de segurança, LGPD art. 7º, IX, e art. 46; ADR-012, item 6). Fica mesmo depois da exclusão da conta, até o prazo.
- **Exportação:** `accessLog` traz todas as leituras; `healthReads` segue só com as da saúde, por compatibilidade.

## Reaplicar as exclusões depois de restaurar um backup (DEV-0172)

- Depois de restaurar um backup (DEV-0108), o dado de quem excluiu a conta depois do backup volta. A restauração grava
  um marcador em `restore_pending`, e o expurgo periódico da lista `deleted_account`, que também roda na subida do
  serviço, reaplica a exclusão de cada conta da lista e apaga o marcador. Só apaga, sem evento e sem mudar a data da
  lista.
- Sem marcador, a reaplicação não roda: o dado criado depois da exclusão, como o perfil de cliente recriado por quem
  também é profissional, não é apagado por ela. A exceção é restaurar um backup feito depois da recriação e ainda
  com o id na lista (até 30 dias depois da exclusão): a reaplicação apaga também o perfil recriado.
- O e-mail dos convites pendentes não é conhecido na reaplicação e fica no convite restaurado (débito DEV-0174, #317).

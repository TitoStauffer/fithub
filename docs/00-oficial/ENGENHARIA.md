# Engenharia — FitHub

**Versão:** 1.0.0
**Data:** 2026-11-21
**Status:** Em revisão

> Decisões técnicas, arquitetura, stack, workflow e método de trabalho.
> O "o quê" e o "porquê" do produto estão no [PRD.md](PRD.md); a divisão do
> trabalho está em [BACKLOG.md](BACKLOG.md). Onde este documento conflitar com
> documentos da primeira versão (hoje só no histórico do git, ver
> [docs/HISTORICO.md](../HISTORICO.md)), **vale este**.

Legenda: **DECIDIDO** = escolhido pelo Tito · **PROPOSTO** = sugestão minha,
vale até alguém contestar.

---

## 1. Decisões de stack

| Área | Escolha | Status |
|---|---|---|
| Arquitetura | Microsserviços independentes desde o MVP | DECIDIDO |
| Linguagem / framework | Java 25 + Spring Boot 4 | DECIDIDO |
| Build Java | Maven (parent POM + BOM no monorepo) | PROPOSTO (mantém o atual) |
| Banco | PostgreSQL, um banco lógico por serviço | PROPOSTO |
| Migrations | Flyway | DECIDIDO (mantém) |
| Mensageria | RabbitMQ + outbox transacional | DECIDIDO |
| Identidade | Keycloak (OIDC), login e-mail/senha e Google | DECIDIDO |
| Borda / roteamento | Traefik (TLS, roteamento por path) | PROPOSTO |
| Armazenamento de arquivos | S3 compatível: SeaweedFS em container, no ambiente local ([ADR-006](adr/ADR-006-seaweedfs-s3-local.md)) e na VPS de produção ([ADR-014](adr/ADR-014-borda-e-deploy.md)). Um S3 gerenciado (Cloudflare R2 ou similar) fica para quando o volume crescer: os serviços falam só a API S3, então a troca é de configuração | DECIDIDO |
| Web (profissional) | React + Vite + TypeScript, TanStack Query, shadcn/ui | DECIDIDO |
| Mobile (cliente) | React Native + Expo + TypeScript, EAS para build e lojas | DECIDIDO |
| Tipos da API no front | Gerados a partir do OpenAPI de cada serviço | PROPOSTO |
| Deploy inicial | Docker Compose em VPS | DECIDIDO |
| CI/CD | GitHub Actions + imagens no GHCR | PROPOSTO |
| Gestão de tarefas | GitHub Issues + GitHub Projects | DECIDIDO |
| Método | Kanban com marcos por épico | DECIDIDO |
| Git | Trunk-based, PRs curtos, squash merge, chave `DEV-NNNN` em issue, branch, commit e PR | DECIDIDO |
| Revisão | Bots de Code Review e QA no estilo do CashIn (Claude Code CLI em runner self-hosted) + Merge Readiness | DECIDIDO |
| Regras de trabalho | [AGENTS.md](../../AGENTS.md) na raiz | DECIDIDO |

---

## 2. Mapa de serviços

```
            ┌──────────────┐        ┌───────────────┐
            │ Web (React)  │        │ App (Expo)    │
            │ profissional │        │ cliente       │
            └──────┬───────┘        └──────┬────────┘
                   │  HTTPS + JWT          │
                   └──────────┬────────────┘
                        ┌─────▼─────┐        ┌────────────┐
                        │  Traefik  │◄──────►│  Keycloak  │  login, Google,
                        └─────┬─────┘        └────────────┘  tokens, perfis
      ┌──────────────┬────────┼──────────────┬──────────────┬──────────────┐
┌─────▼──────┐ ┌─────▼──────┐ ┌▼────────────┐ ┌▼─────────────┐ ┌▼─────────────┐
│ account    │ │ client     │ │ training    │ │ nutrition    │ │ health       │
│ -service   │ │ -service   │ │ -service    │ │ -service     │ │ -service     │
└─────┬──────┘ └─────┬──────┘ └──────┬──────┘ └──────┬───────┘ └──────┬───────┘
      │              │               │               │                │
      └──────────────┴──────── RabbitMQ (eventos) ───┴────────────────┘
      cada serviço com seu próprio banco PostgreSQL
```

### Responsabilidades

| Serviço | É dono de | Lado do produto |
|---|---|---|
| **Keycloak** (pronto, não é código nosso) | Credenciais, login e-mail/senha e Google, recuperação de senha, sessões, papéis (`PERSONAL`, `NUTRITIONIST`, `CLIENT`, `ADMIN`) | Todos |
| **account-service** | Profissional (tipo, CREF/CRN), organização (autônomo = organização de 1 pessoa), assinatura e plano | Personal e Nutri |
| **client-service** | Perfil e perfil de saúde do cliente, vínculos e consentimentos, avaliações corporais (peso, circunferências, dobras, % de gordura), fotos de evolução | Cliente (compartilhado com profissionais autorizados) |
| **training-service** | Base de exercícios e exercícios próprios, restrições de mobilidade, fichas (divisões, versões), execuções por série, recordes | Personal + Cliente |
| **nutrition-service** | Base de alimentos (TACO) e alimentos próprios, restrições e preferências alimentares, planos (refeições, alternativas, versões), registro de refeições | Nutri + Cliente |
| **health-service** | Totais diários de saúde do celular (passos, sono, calorias ativas, frequência cardíaca, atividades) e o aceite dos dados de saúde por profissional ([ADR-019](adr/ADR-019-dados-de-saude.md)); esqueleto desde a DEV-0315 | Cliente (compartilhado com profissionais com aceite) |

### Por que esse recorte
- Os três lados do produto viram serviços (`training` = lado personal,
  `nutrition` = lado nutri). O "lado cliente" se divide: os **dados do
  cliente** ficam no `client-service`, e a **execução** fica junto da
  prescrição (treino no `training`, refeição no `nutrition`), porque a
  execução só faz sentido contra a ficha ou o plano.
- O cliente é dono das avaliações corporais (decisão de produto), então elas
  ficam no `client-service`, e personal e nutri escrevem lá quando autorizados.
- O `client-service` é dono dos vínculos, e é dele que saem os eventos que
  liberam ou cortam o acesso dos profissionais nos outros serviços.

---

## 3. Comunicação entre serviços

**Regra geral (PROPOSTO):** serviços **não chamam uns aos outros de forma
síncrona** no caminho principal. Os fronts chamam cada serviço diretamente
(via Traefik), e os serviços conversam por eventos.

- **Eventos** via RabbitMQ (exchange `topic` por serviço de origem). Publicação
  pelo **outbox transacional**: o evento é gravado na mesma transação do dado e
  um publicador envia ao broker. Consumidores são **idempotentes** (tabela de
  eventos processados).
- **Fila de cada consumidor** (DEV-0035): durável, com o nome
  `<serviço>.<evento>` (ex.: `client.professional-registered`), ligada à
  exchange de origem. O listener tenta 3 vezes; depois, a mensagem vai para a
  fila de mensagens mortas `<fila>.dlq`, em vez de voltar à fila sem fim.
  Payload fora do contrato vai direto para a `.dlq`.
- **Binding antes do consumidor** (DEV-0271): o outbox não trata mensagem
  sem rota, e o broker confirma o envio mesmo assim. Por isso, toda fila e
  todo binding de consumidor também ficam em `infra/compose/rabbitmq/topology`,
  que o `rabbitmq-users` declara antes de qualquer serviço subir (e os testes
  de integração, com o mesmo script). Binding novo entra no arquivo na mesma
  entrega; o `ServiceSkeletonContract` de cada serviço falha se faltar. Assim,
  uma republicação na subida do produtor não se perde antes de o consumidor
  novo subir. No compose de desenvolvimento a ordem não é garantida: lá, suba o
  consumidor antes de republicar.
- **Verificação de acesso por vínculo** (DEV-0039, DEV-0151): training e
  nutrition projetam os vínculos do próprio tipo (`VinculoAtivado`/`VinculoEncerrado`) e
  os dados básicos dos clientes (`ClienteAtualizado`). `ClientAccess` exige
  vínculo ativo em todo endpoint com `clientId` e responde 404 sem ele.
- **Projeções locais:** cada serviço mantém uma cópia mínima do que precisa
  dos outros. A cópia dos dados básicos do cliente só existe enquanto ele tem
  vínculo ativo no serviço e sai quando o último vínculo termina (DEV-0153). Exemplo: `training` mantém uma tabela de vínculos ativos para
  decidir se o personal pode ver um aluno, sem perguntar ao `client-service` a
  cada request. Isso atende o NFR-06 (um lado cair não derruba o outro).
- **Contratos de eventos** versionados em `libs/event-contracts` (JSON Schema).
  Mudança incompatível = nova versão do evento. A versão faz parte da routing
  key (`<origem>.<evento>.v<N>`). Durante a migração, o produtor publica as duas
  versões até o último consumidor migrar, e o consumidor ignora campos que não
  conhece. As regras do que é compatível estão no
  [README da lib](../../libs/event-contracts/README.md#versionamento) (DEV-0018).

### Eventos iniciais

| Evento | Routing key | Origem | Consumidores | Para quê |
|---|---|---|---|---|
| `VinculoAtivado` (cliente, profissional, tipo, escopo, data do acompanhamento, escolha do histórico de treinos) | `client.link-activated.v1` | client | training, nutrition, health (DEV-0316) | Liberar acesso do profissional até a data (DEV-0240; a data é opcional no v1) e, no training, o histórico de antes do vínculo só se o cliente compartilhou (DEV-0291; opcional no v1, sem ele vale como compartilhado) |
| `VinculoEncerrado` | `client.link-ended.v1` | client | training, nutrition, health (DEV-0316) | Cortar acesso |
| `VinculoRenovado` (data nova do acompanhamento) | `client.link-renewed.v1` | client | training, nutrition, health (DEV-0316) | Estender o acesso até a data nova (DEV-0240); nunca reativa vínculo encerrado |
| `DireitoDoClienteAlterado` | `client.entitlement-changed.v1` | client | training (desde a DEV-0234), client (DEV-0235), nutrition (DEV-0292), health (DEV-0316) | Plano grátis ou Plus do cliente: Plus até o último dia de acompanhamento dos vínculos ativos ou até o `plusUntil` (DEV-0233, FR-61), que inclui o Plus pago e o de cortesia (DEV-0333) |
| `PlusDoClienteAlterado` | `account.client-plus-changed.v1` | account | client (desde a DEV-0305) | O Plus pago do cliente: cada cobrança confirmada estende o `paidUntil`, e o estorno o encerra (DEV-0302); o client-service junta com o Plus do vínculo no direito do cliente |
| `ClienteAtualizado` (nome, nascimento, gênero) | `client.client-updated.v1` | client | training, nutrition | Exibir dados básicos sem chamada síncrona. Também é gravado logo depois de cada `VinculoAtivado`, e os consumidores só guardam a cópia com vínculo ativo (DEV-0153) |
| `ProfissionalCadastrado` | `account.professional-registered.v1` | account | training (DEV-0212), client (DEV-0035) | No client-service, a projeção do profissional (nome, tipo e código pessoal do convite); no training, o nome do profissional na ficha ativa do aluno |
| `AssinaturaAlterada` | `account.subscription-changed.v1` | account | training, nutrition, client (DEV-0359) | Bloquear criação de prescrições acima do limite de clientes ativos do plano (DEV-0246); no client-service, só o fim do período pago (`paidUntil`), para a lista do admin filtrar pelo plano pago (DEV-0354, ADR-021) |
| `RegistroConferido` | `account.professional-registration-reviewed.v1` | account | client (DEV-0268) | O admin conferiu ou recusou o registro no conselho (DEV-0231, FR-60); o client-service mostra o selo "registro conferido" |
| `ContaExcluida` | `client.account-deleted.v1` | client | todos | Exclusão e anonimização (LGPD) |
| `FotosDoPratoAlteradas` | `nutrition.meal-photos-changed.v1` | nutrition | client | O cliente passou a ter ou deixou de ter foto do prato (DEV-0312); o client-service o usa no aviso e na exclusão das fotos por inatividade (DEV-0310) |
| `FotosApagadasPorInatividade` | `client.inactive-photos-erased.v1` | client | nutrition (DEV-0299) | Fotos do prato apagadas junto com as de evolução, depois de 6 meses sem entrar no grátis (DEV-0298) |

---

## 4. Segurança e acesso

- Keycloak emite o JWT (OIDC). Cada serviço é um **resource server** que
  valida o token (Spring Security OAuth2 Resource Server). Não existe um
  serviço de identidade próprio. O módulo `identity` atual é **aposentado**.
- **Autorização em duas camadas:** papel (do token) + regra de domínio
  (vínculo ativo com o cliente, consultado na projeção local). Todo endpoint
  que recebe um `clientId` verifica o vínculo. Isso fecha o buraco atual,
  onde qualquer usuário logado lê qualquer paciente.
- A web usa Authorization Code + PKCE. O mobile também, via
  `expo-auth-session`.
- **Sessão na web** (DEV-0027, `apps/web/src/features/auth`): `keycloak-js`
  em Authorization Code + PKCE S256.
  - Os tokens ficam só em memória; nada vai para `localStorage` ou
    `sessionStorage`. O adaptador guarda no `localStorage`, só durante o
    redirecionamento, o `state` e o verificador do PKCE, e apaga na volta.
  - Ao recarregar a página, a sessão é retomada pelo Keycloak (iframe
    escondido, `silent-check-sso.html`). Se o navegador bloquear, a rota
    protegida leva ao login, que volta direto enquanto houver sessão.
  - O token é renovado antes de vencer. Só a recusa do Keycloak (refresh
    token inválido) encerra a sessão local e leva ao login uma vez; rede fora
    por instantes mantém a sessão e o token atual enquanto ele valer (DEV-0146).
    Quem volta do login sem sessão vê um erro, sem novo redirecionamento.
  - Se a API recusar até o token renovado, a sessão local é apagada e a tela
    mostra "Sair e entrar de novo", sem redirecionar: sair encerra a sessão no
    Keycloak, o que impede o laço de login (DEV-0146).
  - Rota de profissional exige `personal` ou `nutritionist`; sem o papel, a
    pessoa vai para o onboarding (DEV-0031), que cadastra o profissional e
    renova o token para trazer o papel. A proteção de verdade é sempre da API.
  - As chamadas às APIs usam `createApiFetch` (`src/lib/http.ts`): Bearer
    token, uma nova tentativa com token renovado num 401, e o token só vai
    para os endereços base das APIs do FitHub, com o caminho: em produção
    elas dividem a origem com a web, o Keycloak e os buckets (DEV-0176).
- **Sessão no mobile** (DEV-0028, `apps/mobile/src/features/auth`):
  `expo-auth-session` em Authorization Code + PKCE S256, no navegador do
  sistema, voltando pelo esquema `fithub://auth`.
  - Só o refresh token é guardado, no cofre do sistema
    (`expo-secure-store`): Keychain no iOS, restrito ao aparelho e acessível
    só com ele desbloqueado; no Android, cifrado com chave do Keystore. O
    access token fica em memória. Nada de token em `AsyncStorage` ou log.
  - Uma renovação que começou antes do logout não grava nada depois dele
    (nem em memória nem no cofre) e não derruba um login feito depois. As
    operações no cofre rodam em fila, e falha do cofre não prende o app com
    a sessão aberta.
  - O escopo `offline_access` mantém a sessão entre aberturas do app, até o
    logout ou a revogação. Refresh token recusado apaga o cofre e leva à
    tela de entrada; falha de rede mantém a sessão guardada.
  - O logout apaga o cofre e revoga a sessão no Keycloak pelo refresh token.
  - As chamadas usam `createApiFetch` (`src/lib/apiFetch.ts`), com as
    regras da web: Bearer token e uma nova tentativa no 401. O token vai só
    para os endereços base das APIs do FitHub, com o caminho, como na web
    (DEV-0178): em produção, o Keycloak e os buckets dividem a origem e não
    recebem o token.
- **Avaliação corporal** (DEV-0044): o cliente registra a online em
  `/clients/me/assessments`; o profissional vinculado, a presencial em
  `/professionals/me/clients/{clientId}/assessments`. O tipo vem da rota, e o
  autor, do token. Imutável; só o cliente exclui. Dobras cutâneas só na
  presencial, com % de gordura por Pollock 3 e 7 (DEV-0045) calculado na
  gravação, cada valor marcado pela origem (FR-19). Na online, a fórmula da
  Marinha dos EUA (DEV-0046) usa a altura do perfil, gravada junto. O % de
  bioimpedância é informado à mão (DEV-0047).
- **Fotos de evolução** (DEV-0048, ADR-006): SeaweedFS pela API S3 (AWS SDK
  v2 com o cliente HTTP do JDK), bucket privado, upload e leitura só por URL
  pré-assinada de 5 minutos; a confirmação confere tipo e tamanho no objeto.
  Configuração em `fithub.storage.*` (variáveis `S3_*`).
- **Leitura pelo profissional vinculado** (DEV-0040): `GET
  /professionals/me/clients/{clientId}/profile` e `/health` exigem vínculo
  ativo (404 sem ele, ou com ele encerrado). Cada leitura da saúde é registrada
  em `health_access_log` (quem, de quem, quando), sem o dado lido (NFR-03).
- **Data do acompanhamento** (DEV-0224, FR-63, FR-64): o convite leva a
  duração (`followUpMonths`, 1 a 12, padrão 3) e o vínculo nasce com
  `follow_up_until`, um dia do calendário de `America/Sao_Paulo` (o último
  dia de acesso). O estado vencido não é gravado: sai da data na leitura
  (`Link.stateOn`). Toda checagem de vínculo ativo do client-service recebe o
  dia de hoje e recusa o vencido (404, como o encerrado). O profissional do
  vínculo muda a data em `PUT /links/{id}/follow-up`, de hoje até 12 meses à
  frente, enquanto o vínculo está ativo ou vencido há até 30 dias; depois
  disso, ou encerrado, 409. A renovação grava o `VinculoRenovado` no outbox
  da mesma transação (DEV-0240). Training e nutrition guardam a data na
  projeção (`follow_up_until`, com o instante do evento que a definiu: vale a
  do evento mais novo) e recusam o vencido pelo relógio do banco no calendário
  de São Paulo; projeção sem data, de antes da DEV-0240, vale sem ela.
- **Encerramento automático** (DEV-0241, FR-64): uma rotina do client-service
  (a cada hora por padrão, `fithub.links.expiry-interval`) encerra o vínculo
  ativo vencido há mais de 30 dias (`follow_up_until` anterior a hoje menos 30
  dias, calendário de São Paulo), com `ended_by = SYSTEM` e o
  `VinculoEncerrado` (`endedBy: "system"`) no outbox da mesma transação. A
  gravação é condicional ao estado e à data, então duas instâncias publicam uma
  vez só, e o vínculo renovado no meio da rodada não é encerrado.
- **Eventos de vínculo** (DEV-0038): `VinculoAtivado` no aceite e
  `VinculoEncerrado` no encerramento, no outbox da mesma transação; só o
  encerramento que o banco gravou publica (repetir não publica de novo).
- **Encerramento do vínculo** (DEV-0037): `POST /links/{id}/end` pela parte
  que a conta é (cliente ou profissional; quem não é parte recebe 404), imediato
  e definitivo, com data e autor; repetir não muda nada (vale o primeiro). O
  cliente lista os vínculos em `GET /links`; o profissional, os clientes ativos
  em `GET /professionals/me/clients`.
- **Aceite e consentimento** (DEV-0036): `POST /links` com o token, o código
  do convite ou o código pessoal do profissional, `consent: true` e a versão
  do termo mostrada (`v1`). Vínculo, consentimento (data, escopo e versão) e a
  baixa do convite numa transação; no máximo 1 vínculo ativo de cada tipo
  (índice parcial único), um convite vira no máximo um vínculo e ninguém se
  vincula a si mesmo (CHECKs).
- **Convites** (DEV-0035): `POST`, `GET` e `DELETE /invitations` (só
  `personal` ou `nutritionist`) e `POST /invitations/lookup` para a tela de
  aceite; código pessoal em `/professionals/me/invite-code`. Token e código
  gerados com `SecureRandom`, guardados só como hash SHA-256, valem 7 dias e
  são de uso único. O e-mail sai pelo SMTP (Mailpit no compose). O
  client-service conhece o profissional pela projeção do
  `ProfissionalCadastrado`.
- **Perfil de saúde** (DEV-0033): `PUT` e `GET /clients/me/health`, que exige o
  perfil do cliente (409 sem ele). Dado sensível: nunca em log, mensagem de
  erro ou evento.
- **Perfil do cliente** (DEV-0032): `PUT` e `GET /clients/me/profile` no
  client-service, com a conta vinda do `sub` do token. Idade calculada a
  partir da data de nascimento e mínimo de 18 anos enquanto a QUESTÃO-05
  estiver aberta.
- **Cadastro do profissional** (DEV-0029, [ADR-008](adr/ADR-008-atribuicao-de-papel-pelo-account-service.md)):
  `POST` e `GET /professionals/me` no account-service. A conta vem do `sub` do
  token; o cadastro e a organização de uma pessoa são gravados juntos e, depois
  do commit, o account-service atribui `personal` ou `nutritionist` no
  Keycloak pelo client confidencial `fithub-account-service`. Se o Keycloak
  falhar, o cadastro fica com o papel `PENDING` e uma tarefa agendada tenta de
  novo a cada 30 s. Depois do cadastro, o front renova a sessão para o token
  trazer o papel novo.
- **Evento `ClienteAtualizado`** (DEV-0034): gravado no outbox na mesma
  transação do perfil do cliente, na criação e quando nome, nascimento ou
  gênero mudam. Payload pelo contrato `client.client-updated.v1`; saúde,
  objetivo e altura não saem do client-service.
- **Evento `ProfissionalCadastrado`** (DEV-0030): gravado no outbox na mesma
  transação do cadastro, só na primeira vez (pedido repetido não grava de
  novo). Payload pelo contrato `account.professional-registered.v1`: id,
  tipo (`personal_trainer` ou `nutritionist`), nome do perfil do Keycloak e
  data. O id do profissional é o `sub` da conta (DEV-0149,
  [ADR-009](adr/ADR-009-identidade-comum-entre-servicos.md)), o mesmo que os
  outros serviços veem no token; o registro CREF/CRN não sai do account-service.
- **Realm `fithub` versionado** em `infra/keycloak/realm-fithub.json`
  (DEV-0024, [ADR-007](adr/ADR-007-papeis-e-clients-do-realm.md)):
  - Papéis de realm: `client`, `personal`, `nutritionist` e `admin`. Conta
    nova recebe só `client`. O papel de profissional é atribuído pelo
    `account-service` no cadastro do profissional; `admin`, manualmente.
  - **Painel de admin** ([ADR-021](adr/ADR-021-painel-de-admin.md), DEV-0245):
    o fluxo de login `fithub browser` exige OTP de quem tem o papel `admin`
    (quem não o configurou é levado a configurar no login). Toda rota
    `/admin/**` exige o papel no filtro da `java-commons` e no
    `@PreAuthorize("hasRole('ADMIN')")` do controller, que a regra ArchUnit
    `adminRoutesRequireTheAdminRole` cobra em todo serviço. O admin nunca vê
    dado de saúde, e cada ação dele é auditada no serviço que a executa.
  - Clients públicos `fithub-web` e `fithub-mobile`: só Authorization Code
    com PKCE S256. Fluxo implícito e login por senha direta ficam desligados.
  - Cadastro e login por e-mail, verificação de e-mail, recuperação de
    senha, senha de no mínimo 8 caracteres e proteção contra força bruta.
  - O arquivo não tem usuário, credencial nem secret. O CI confere as
    guardas no arquivo e no Keycloak de pé (job `Local Infrastructure`).
  - **Cadastro em duas etapas:** com a verificação de e-mail ligada, o
    Keycloak pede só o e-mail e o nome no cadastro; a senha é definida depois
    de a pessoa confirmar o e-mail. Só o dono do e-mail cria a senha. A
    checagem do Keycloak de pé (DEV-0145) faz um cadastro e confere que a
    tela não pede senha, que a conta nasce sem credencial e que o e-mail de
    verificação chega ao Mailpit com a moldura do tema `fithub`.
  - **Tema `fithub`** (DEV-0026) em `infra/keycloak/themes/fithub`: herda as
    telas do `keycloak.v2` e muda só CSS e textos (login) e a moldura dos
    e-mails. Sem script, sem página de login própria e sem recurso externo.
    As cores são as do guia de identidade visual (DEV-0218), as mesmas do
    `apps/web/src/index.css`: fundo areia, cartão, texto, destaque laranja
    pêssego e o anel de foco no destaque, com pelo menos 3:1 sobre o cartão
    e sobre a página. O `realm.test.mjs` confere cada cor do CSS e da
    moldura do e-mail contra o `@fithub/design-tokens`. A fonte Plus Jakarta
    Sans vem de arquivos `woff2` do próprio tema (`login/resources/fonts`,
    com a licença OFL ao lado); o único `url()` permitido é o dessa pasta.
    A moldura do e-mail usa as cores do guia, mas a fonte do sistema, porque
    os clientes de e-mail não carregam fonte do tema.
- Fotos: bucket privado e URL pré-assinada de curta duração. Nunca é pública.
- Auditoria: acessos de profissionais a dados sensíveis são registrados no
  serviço dono do dado.
- Segredos fora do repositório (`.env` no servidor, GitHub Secrets no CI).

---

## 5. Padrão interno de cada serviço

Mantém o que já existe no código atual:

```
<servico>/src/main/java/com/fithub/<servico>/
├── domain/          agregados, value objects, eventos de domínio, portas (interfaces)
├── application/     casos de uso (um por classe), DTOs de entrada e saída
├── infrastructure/  JPA, RabbitMQ (outbox e consumers), S3, clientes externos
└── interfaces/      controllers REST, tratamento de erros, OpenAPI
```

- Domínio sem dependência de Spring ou JPA (garantido por **ArchUnit**).
- Spring MVC com **virtual threads** (sem WebFlux).
- Erros no padrão **RFC 9457 (Problem Details)**. Bloqueio de regra de negócio
  traz também o `reason` (veja "Códigos de bloqueio" abaixo).
- API REST documentada com springdoc-openapi. O OpenAPI gerado alimenta o
  pacote de tipos do front: o contrato de cada serviço fica versionado em
  `packages/api-types/openapi`, e os tipos TypeScript são gerados dele. O CI
  falha se o contrato ou os tipos ficarem desatualizados (DEV-0022,
  [packages/api-types](../../packages/api-types/README.md)).
- Paginação, datas ISO-8601 em UTC, IDs UUID (v7).

### Códigos de bloqueio (DEV-0341)

Todo 403 e 409 de **regra de negócio** (e o 410 do convite vencido) traz, além de `title` e `detail`, a
propriedade `reason`: um código estável em inglês e MAIÚSCULAS. A web e o app
decidem por ele; o `title` e o `detail` são só texto para a pessoa e podem mudar
(nenhuma tela reconhece um erro pelo texto, DEV-0360). Validação (400), não
encontrado (404) e a recusa por papel ("Acesso negado", do `@PreAuthorize`)
ficam sem `reason`. A exceção é o 404 que a tela precisa separar de outro 404 da
mesma rota: hoje só o `HEALTH_PROFILE_NOT_INFORMED`.

- Cada serviço declara os seus códigos no enum `ProblemReason` de
  `interfaces/rest`, que vira o `enum` do campo `reason` do schema `Problem` no
  OpenAPI, e monta a resposta com `RuleProblems.of` (`libs/java-commons`). Ele
  registra no log `status` e `reason`, nunca o `detail` (que pode citar números
  do cliente).
- O contrato só cresce: código publicado não muda de nome nem de sentido, e
  código novo é acréscimo compatível. Quem lê trata `reason` desconhecido como
  ausente e, enquanto houver servidor de antes do `reason` em uso, cai no
  `title` como fallback.
- O mesmo código vale o mesmo em todos os serviços (`FREE_PLAN_LIMIT` é sempre o
  limite do plano grátis do E17).

| Código | Status | Serviços | Quando | Situação |
|---|---|---|---|---|
| `FREE_PLAN_LIMIT` | 403 | health, nutrition, training, client | O pedido fica fora do plano grátis (E17, PRD 9.2) | implementado |
| `HEALTH_CONSENT_REQUIRED` | 403 | health | O cliente não liberou os dados de saúde ao profissional | implementado |
| `TERMS_OUTDATED` | 409 | health, client | O termo aceito mudou depois que a tela o mostrou | implementado |
| `SUBSCRIPTION_EXPIRED` | 403 | nutrition, training | A assinatura do profissional venceu (BR-14) | implementado |
| `ACTIVE_CLIENT_LIMIT` | 403 | nutrition, training | Mais clientes ativos que o plano permite (DEV-0246) | implementado |
| `MEAL_PLAN_STATE_CONFLICT` | 409 | nutrition | Operação fora do estado do plano alimentar (já publicado, substituído) | implementado |
| `MEAL_PLAN_EDIT_CONFLICT` | 409 | nutrition | Outra edição ou publicação do plano alimentar chegou antes | implementado |
| `MEAL_LOG_CONFLICT` | 409 | nutrition | Registro de refeição repetido, de outra refeição ou fora do dia | implementado |
| `PLAN_EDIT_CONFLICT` | 409 | training | Outra edição da ficha chegou antes | implementado |
| `PLAN_STATE_CONFLICT` | 409 | training | Operação fora do estado da ficha | implementado |
| `OWN_PLAN_LOCKED` | 403 | training | Ficha própria só para consulta, com personal ativo | implementado |
| `EXERCISE_ARCHIVED` | 409 | training | Exercício arquivado | implementado |
| `SESSION_CLOSED` | 409 | training | Série registrada fora do prazo do treino | implementado |
| `SESSION_CONFLICT` | 409 | training | Treino em andamento ou id repetido de treino ou série | implementado |
| `PROFILE_REQUIRED` | 409 | client | O perfil ainda não foi criado (no Plus de cortesia do admin, a conta não tem o perfil de cliente) | implementado |
| `INVITATION_ALREADY_ACCEPTED` | 409 | client | Cancelar convite já aceito | implementado |
| `PROFESSIONAL_NOT_READY` | 409 | client | Cadastro do profissional ainda em processamento | implementado |
| `LINK_RENEWAL_CLOSED` | 409 | client | Renovar vínculo sem renovação | implementado |
| `LINK_ENDED` | 409 | client | Operação em vínculo encerrado | implementado |
| `CURRENT_LINK_EXISTS` | 409 | client | Já há vínculo ativo do mesmo tipo (traz `currentProfessionalName`) | implementado |
| `LINK_NOT_ALLOWED` | 409 | client | Vínculo consigo mesmo, repetido ou perdido na corrida de dois aceites | implementado |
| `INVITATION_EXPIRED` | 410 | client | Convite sem validade | implementado |
| `PLUS_COURTESY_NOT_ACTIVE` | 409 | client | Encerrar o Plus de cortesia sem cortesia valendo (DEV-0333) | implementado |
| `HEALTH_PROFILE_NOT_INFORMED` | 404 | client | O profissional tem vínculo ativo, mas a saúde ainda não foi informada; o outro 404 da rota é o acesso que acabou (DEV-0360) | implementado |
| `INVITATION_NOT_PENDING` | 409 | client | O admin reenvia um convite aceito, vencido ou cancelado (DEV-0364) | implementado |
| `SELF_REVIEW` | 403 | account | O admin conferindo o próprio cadastro | implementado |
| `PROFESSIONAL_ALREADY_REGISTERED` | 409 | account | Cadastro de profissional já existe | implementado |
| `SUBSCRIPTION_ACTIVE` | 409 | account | Checkout com período pago valendo | implementado |
| `SUBSCRIPTION_IN_PROGRESS` | 409 | account | Já há assinatura viva no Asaas (profissional ou Plus) | implementado |
| `SUBSCRIPTION_NOT_FOUND` | 409 | account | Trocar de plano ou cancelar o Plus sem assinatura | implementado |
| `PLUS_ACTIVE` | 409 | account | Checkout do Plus com o Plus pago valendo | implementado |
| `SELF_BLOCK` | 403 | account | O admin bloqueando a própria conta (DEV-0334) | implementado |
| `ACCOUNT_ALREADY_BLOCKED` | 409 | account | Bloquear uma conta já bloqueada (DEV-0334) | implementado |
| `ACCOUNT_NOT_BLOCKED` | 409 | account | Desbloquear uma conta que não está bloqueada (DEV-0334) | implementado |
| `ACCOUNT_NOT_BLOCKABLE` | 409 | account | O Keycloak recusa bloquear a conta: admin, fora do `app-accounts`, ou sem login (DEV-0334) | implementado |

Inventário da fatia health + nutrition (conferido em 13/12/2026 com
`grep "@ExceptionHandler"` em `services/{health,nutrition}-service/src/main`):

- Os únicos handlers de 403 e 409 de regra são estes, e todos montam a resposta
  com `RuleProblems.of`:
  - health: `HealthSummaryController` (`FREE_PLAN_LIMIT`,
    `HEALTH_CONSENT_REQUIRED`) e `HealthConsentController` (`TERMS_OUTDATED`);
  - nutrition: `MealPlanController` (`SUBSCRIPTION_EXPIRED`,
    `ACTIVE_CLIENT_LIMIT`, `MEAL_PLAN_STATE_CONFLICT`,
    `MEAL_PLAN_EDIT_CONFLICT`), `MyMealLogController` (`MEAL_LOG_CONFLICT`
    e, desde a DEV-0309, `FREE_PLAN_LIMIT`) e `DietProgressController` e
    `MyDietProgressController` (`FREE_PLAN_LIMIT`); os três com
    `FREE_PLAN_LIMIT` montam a resposta pelo
    `DietProgressResponses.freePlanLimit`.
- Os demais handlers desses serviços são 400 de validação ou 404 de não
  encontrado, sem `reason`: `HealthDayController`, `ClientController`,
  `FoodController`, `FoodRestrictionController`, `MyMealPlanController` e os
  400/404 dos controllers acima.
- O app não decide pelo `title`: os pontos que tratam 403/409/410 comparam só o
  `status` (`HealthConsentsScreen`, `HealthFormScreen`, `MealLogScreen`,
  `AcceptInvitationScreen`, `SignInScreen`) ou mostram o `detail` da API
  (`OwnPlanScreen`). Passar o app a ler o `reason` fica para quando ele precisar
  distinguir dois bloqueios de mesmo status (na DEV-0346, o
  `AcceptInvitationScreen` e o `HealthFormScreen` passaram a ler).

Inventário da fatia training (DEV-0345, conferido em 14/12/2026 com
`grep "@ExceptionHandler"` em `services/training-service/src/main`):

- Os únicos handlers de 403 e 409 de regra são estes, e todos montam a resposta
  com `RuleProblems.of` (o `title` de cada um não mudou):
  - `PlanController` (`SUBSCRIPTION_EXPIRED` e `ACTIVE_CLIENT_LIMIT`, pelo
    `SubscriptionRequiredException.limitReached()`; `PLAN_EDIT_CONFLICT`;
    `PLAN_STATE_CONFLICT`);
  - `OwnPlanController` (`FREE_PLAN_LIMIT`, `OWN_PLAN_LOCKED`,
    `PLAN_EDIT_CONFLICT`, `PLAN_STATE_CONFLICT`);
  - `MyProgressController` e `MyRecordController` (`FREE_PLAN_LIMIT`);
  - `OwnExerciseController` (`EXERCISE_ARCHIVED`, pelo
    `ExerciseProblems.archived`);
  - `MySessionController` (`SESSION_CLOSED` para o prazo do treino,
    `SESSION_CONFLICT` para o id repetido, no mesmo handler e com o mesmo
    `title`) e `MyWorkoutController` (`SESSION_CONFLICT`, treino em andamento
    ou id de outro treino).
- Os demais handlers do serviço são 400 de validação ou 404 de não encontrado,
  sem `reason`: `ClientController`, `ClientRecordController`,
  `ExerciseController`, `MyPlanVersionController`, `ProgressController`,
  `RestrictionController` e os 400/404 dos controllers acima.
- Na web, `isSubscriptionExpired` (`features/subscription/subscription.ts`)
  trata como bloqueio da assinatura nos editores de ficha e de plano alimentar
  só o 403 com `SUBSCRIPTION_EXPIRED` ou `ACTIVE_CLIENT_LIMIT`; outro 403 com
  `reason` cai no aviso comum, e o 403 sem `reason` (servidor de antes dele)
  continua valendo pelo status. O `ApiProblemError` carrega o `reason` lido em
  `problem()` (`lib/api.ts`).

Inventário da fatia client (DEV-0346, conferido em 14/12/2026 com
`grep "@ExceptionHandler"` em `services/client-service/src/main`):

- Os únicos handlers de 403, 409 de regra e 410 são estes, e todos montam a
  resposta com `RuleProblems.of` (o `title` de cada um não mudou):
  - `AssessmentController` e `PhotoController` (`FREE_PLAN_LIMIT`);
  - `HealthProfileController` (`TERMS_OUTDATED`, `PROFILE_REQUIRED`);
  - `InvitationController` (`INVITATION_EXPIRED` no 410,
    `INVITATION_ALREADY_ACCEPTED`, `PROFESSIONAL_NOT_READY`) e
    `InviteCodeController` (`PROFESSIONAL_NOT_READY`);
  - `LinkController` (`LINK_RENEWAL_CLOSED`, `LINK_ENDED`,
    `INVITATION_EXPIRED` no 410, `CURRENT_LINK_EXISTS` com o
    `currentProfessionalName`, `LINK_NOT_ALLOWED`, `TERMS_OUTDATED`,
    `PROFILE_REQUIRED`) e `AdminAccountController` (`PROFILE_REQUIRED` e
    `PLUS_COURTESY_NOT_ACTIVE` no Plus de cortesia, DEV-0333; `INVITATION_NOT_PENDING` no reenvio do convite,
    DEV-0364).
    `CURRENT_LINK_EXISTS` e `LINK_NOT_ALLOWED` têm o
    mesmo `title` ("Vínculo não permitido"); só o `reason` os distingue. Quando dois aceites
    do mesmo tipo correm, o perdedor recebe `LINK_NOT_ALLOWED` sem o nome, como
    antes.
- O `reason` entra no schema `Problem` e no `CurrentLinkProblem` do OpenAPI.
- Os demais handlers do serviço são 400 de validação ou 404 de não encontrado,
  sem `reason`: `ClientProfileController`, `ProfessionalClientsController` e os
  400/404 dos controllers acima. A exceção é o 404 da saúde ainda não informada
  em `GET /professionals/me/clients/{id}/health` (`ProfessionalClientsController`,
  `HEALTH_PROFILE_NOT_INFORMED`, DEV-0360): a web (`clientHealth` em
  `lib/clientApi.ts`) mostra "ainda não informou" só com ele, e o 404 sem ele é
  o acesso que acabou.
- No app, o `ApiProblemError` (`apps/mobile/src/lib/api.ts`) expõe o `reason`.
  O `AcceptInvitationScreen` só oferece a troca no 409 com
  `CURRENT_LINK_EXISTS` e o nome; o `HealthFormScreen` só volta a pedir o termo
  no 409 com `TERMS_OUTDATED` (o `PROFILE_REQUIRED` só mostra a mensagem). Nos
  dois, o 409 sem `reason` (servidor de antes dele) vale como antes.

Inventário da fatia account (DEV-0347, conferido em 14/12/2026 com
`grep "@ExceptionHandler\|ErrorResponseException"` em
`services/account-service/src/main`). Com ela, os cinco serviços dão o `reason`
nos bloqueios de regra, e a DEV-0341 fica completa:

- Os únicos 403 e 409 de regra são estes, e todos montam a resposta com
  `RuleProblems.of` (o `title` de cada um não mudou):
  - `AdminProfessionalController` (`SELF_REVIEW`, no handler) e
    `ProfessionalController` (`PROFESSIONAL_ALREADY_REGISTERED`, no handler);
  - `AdminAccountBlockController` (DEV-0334: `SELF_BLOCK`,
    `ACCOUNT_ALREADY_BLOCKED`, `ACCOUNT_NOT_BLOCKED` e
    `ACCOUNT_NOT_BLOCKABLE`, nos handlers);
  - `CheckoutController` (`SUBSCRIPTION_ACTIVE`, `SUBSCRIPTION_IN_PROGRESS`),
    `PlanChangeController` (`SUBSCRIPTION_NOT_FOUND`) e `PlusController`
    (`PLUS_ACTIVE`, `SUBSCRIPTION_IN_PROGRESS` no checkout e
    `SUBSCRIPTION_NOT_FOUND` no cancelamento). Esses três lançam
    `ErrorResponseException` no meio do `switch`: o helper `conflict(...)` de
    cada um embrulha o `RuleProblems.of`. `SUBSCRIPTION_NOT_FOUND` tem o mesmo
    `title` ("Sem assinatura") nos dois usos.
- Os demais erros do serviço ficam sem `reason`: o helper `problem(...)` desses
  três controllers (400 de plano ou ciclo obrigatório e de plano sem checkout,
  404 de cadastro não encontrado), o 404 do `SubscriptionController`, o 400 do
  motivo e o 503 do Keycloak no `AdminAccountBlockController`, o 401 do
  `AsaasWebhookController` e os 400/404 dos handlers dos controllers acima. A
  recusa por papel (`@PreAuthorize`) também fica sem `reason`, e o teste da
  conferência confere isso.
- A web e o app não decidem nada desses erros pelo `title` nem só pelo status:
  o onboarding, a conferência, a assinatura e o Plus da web mostram a mensagem
  da API (`detail`), e o app não chama essas rotas. Ler o `reason` fica para
  quando uma tela precisar distinguir dois deles.

### Bibliotecas compartilhadas
Somente **técnicas**, nunca de domínio:
- `libs/java-commons`: configuração de segurança (resource server),
  Problem Details, base do outbox e de consumidores idempotentes, logging.
- `libs/event-contracts`: schemas dos eventos.
- `libs/java-testing` (só escopo de teste): regras ArchUnit desta seção e a
  base de teste de integração com Postgres e RabbitMQ reais.

Cada serviço escuta numa porta própria no desenvolvimento local: `account`
8081, `client` 8082, `training` 8083, `nutrition` 8084, `health` 8085 (o Keycloak usa a 8080).

Domínio compartilhado entre serviços é proibido. Se dois serviços precisam do
mesmo conceito, cada um tem o seu modelo.

### Padrão de código (DEV-0129)

As convenções de nome e de idioma estão no [AGENTS.md](../../AGENTS.md).
Formatação e lint são aplicados por ferramenta e conferidos no CI: código
fora do padrão reprova o job da área (Java Services ou Apps).

| Área | Ferramenta | O que confere | Como corrigir localmente |
|---|---|---|---|
| Java | Spotless + palantir-java-format | Formatação, imports não usados, espaço no fim da linha | `mvn spotless:apply` |
| Java | Checkstyle (`config/checkstyle/checkstyle.xml`) | Imports (sem curinga, sem não usado), nomes, complexidade ciclomática até 12, chaves em bloco de mais de uma linha | Ajuste manual; `mvn checkstyle:check` mostra arquivo e linha |
| TypeScript | ESLint (typescript-eslint, react-hooks no web; eslint-config-expo no mobile) | Lint, com `--max-warnings 0` | `pnpm --filter <app> run lint` |
| TypeScript, JSON, Markdown | Prettier (`.prettierrc.json` na raiz) | Formatação nos workspaces web, mobile e api-types | `pnpm --filter <app> run format` |
| Geral | `.editorconfig` | 4 espaços (2 em YAML), UTF-8, linha final | O editor aplica |

- **O Spotless confere só os arquivos alterados** em relação à `origin/master`
  (ratchet). O código anterior ao padrão é formatado quando for tocado, sem um
  PR de formatação em massa. No Windows, com o checkout em CRLF, o ratchet
  vê todo arquivo como alterado: rode `spotless:apply` só nos arquivos do PR
  ou dentro de um contêiner Linux, como o CI.
- **O Checkstyle confere tudo.** Regra nova entra com o código existente já
  em conformidade. Nos testes e na `libs/java-testing`, regras do ArchUnit e
  contêineres do Testcontainers podem ser `static final` em camelCase;
  logger se chama `log`.
- **Guarda curta numa linha** (`if (x) return y;`) é aceita. Se o formatador
  quebrar a linha, o bloco ganha chaves.
- Os dois goals Java não estão ligados ao ciclo de build: `mvn verify` e o
  build das imagens não dependem do histórico do Git. O CI roda
  `mvn spotless:check checkstyle:check` num passo próprio.
- Camadas continuam com o ArchUnit (acima). As ferramentas de automação em
  `tools/` têm projeto npm próprio e não entram no Prettier por enquanto.

---

## 6. Estrutura do monorepo (PROPOSTO)

```
fithub/
├── services/
│   ├── account-service/
│   ├── client-service/
│   ├── training-service/
│   ├── nutrition-service/
│   └── health-service/
├── libs/
│   ├── java-commons/
│   ├── java-testing/
│   └── event-contracts/
├── apps/
│   ├── web/                 React + Vite + TS (profissional)
│   └── mobile/              Expo + TS (cliente)
├── packages/
│   └── api-types/           tipos TS gerados do OpenAPI
├── infra/
│   ├── compose/             docker-compose.dev.yml, docker-compose.prod.yml
│   ├── keycloak/            export do realm
│   └── traefik/
├── docs/
│   └── 00-oficial/          PRD, ENGENHARIA, BACKLOG, ADRs
├── pom.xml                  parent Maven (Java 25, Spring Boot 4 BOM)
└── pnpm-workspace.yaml      workspaces JS
```

O código atual (`backend/`, `frontend/`) é **referência**: os agregados e
testes de `training`, `nutrition` e `patients` devem ser portados para os
novos serviços quando cada épico chegar. Ele não é evoluído no lugar.

---

## 7. Ambientes e infraestrutura

| Ambiente | Como roda |
|---|---|
| **Local** | `docker compose -f infra/compose/docker-compose.dev.yml up -d --wait` sobe Postgres (um banco por serviço), RabbitMQ, Keycloak, SeaweedFS (S3) e Mailpit ([infra/README.md](../../infra/README.md)). Os serviços rodam na IDE ou também via compose |
| **Produção** | VPS da Hostinger (KVM 4, data center em Campinas, SP, Brasil; contratada pelo Tito em 01/12/2026) com Docker Compose ([ADR-014](adr/ADR-014-borda-e-deploy.md)): Traefik (TLS Let's Encrypt), Keycloak, RabbitMQ, Postgres em container com volume, SeaweedFS para as fotos e os serviços. Cada container tem limite de memória (DEV-0211), e a soma (9,6 GB desde o health-service) pede uma VPS de 16 GB ([infra/README.md](../../infra/README.md)) |
| **Staging** | Fora do início. Criar quando houver usuários reais (mesma VPS, outro compose) |

- **Backups:** dump diário de cada banco num volume da VPS, com 30 dias de
  retenção (DEV-0108); a cópia para fora da VPS é do Tito (ADR-014). As fotos
  do SeaweedFS ficam fora do dump, e o backup automático do provedor da VPS,
  que copia o disco inteiro, as cobre.
- **Observabilidade:** logs JSON com `traceId` (Micrometer Tracing /
  OpenTelemetry) desde o início, mais Actuator health. Coleta centralizada
  num Grafana com Loki e Tempo, no container `grafana/otel-lgtm`, sem custo
  (DEV-0109, [ADR-013](adr/ADR-013-observabilidade.md)): os serviços exportam
  os spans por OTLP quando o endpoint está configurado, o coletor lê os
  arquivos de log JSON, e o trace atravessa o RabbitMQ pelo `traceparent`
  gravado no outbox. As métricas de sucesso do PRD (DEV-0113) são contagens
  agregadas que cada serviço calcula a partir do próprio banco a cada 5
  minutos (`AggregateGauges` da java-commons). Elas não têm rótulo que aponte
  uma pessoa e vão por OTLP para o Prometheus, só quando o ambiente liga a
  exportação, com um painel provisionado no Grafana. A exportação leva também
  os medidores padrão do Spring (JVM, requisições HTTP pelo modelo da rota,
  pool do banco). Medidor novo não pode ter rótulo que aponte uma pessoa.
  Cinco regras de alerta (serviço sem sinal, 5xx, webhook do Asaas, mensagem
  na `.dlq` e erro no log) ficam provisionadas no mesmo Grafana e são
  avaliadas sempre; o e-mail só sai quando o `.env` liga o SMTP do Grafana
  (DEV-0192, [ADR-016](adr/ADR-016-alertas.md)).

---

## 8. CI/CD

GitHub Actions, com filtro por caminho (só builda o que mudou). O workflow `CI`
tem um job por área (`Java Services`, `Apps`, `Local Infrastructure`, além do
`GitHub Reviewer`). Desde a DEV-0363, o `Java Services` agrega o `Java Build`
(build e testes) e os fragmentos `Java Mutation (i/n)` (mutantes java, §9),
que rodam em paralelo. Cada job sempre roda e só trabalha quando a área mudou, e
teste pulado sem `DEV-xxxx` na justificativa derruba o job (DEV-0016; detalhes em
[revisao-automatizada.md](revisao-automatizada.md)).

1. **PR:** `PR title` (título, branch e issue com a mesma chave DEV), build e
   testes do serviço ou app afetado (unitários, ArchUnit, integração com
   Testcontainers), lint e typecheck no front. Precisa estar verde para merge.
   Depois do CI verde rodam Code Review, QA, Coordinator e Merge Readiness
   (AGENTS.md). O Code Review recusa arquivo binário, com duas exceções que
   chegam ao modelo só como caminho, tamanho e SHA-256: a fonte `woff2` do
   tema do Keycloak (DEV-0222) e as imagens do app em caminhos fixos,
   `apps/mobile/assets/*.png`, `apps/web/public/*.png` e `*.ico`, sem
   subpasta e com a assinatura do formato (DEV-0350). Imagem nova fora
   desses caminhos precisa mudar o reviewer antes (detalhes em
   [revisao-automatizada.md](revisao-automatizada.md)).
2. **Merge na master:** gera a imagem Docker de cada serviço e a da web
   (`fithub-web`, DEV-0176) e publica no GHCR com a tag do commit
   (`ghcr.io/<dono>/fithub-<servico>:<sha>`), no job `Publish Images`,
   depois do `Java Services` e do `Apps` verdes no mesmo commit. Publica
   todos, não só os alterados, para que um run cancelado ou falho não deixe
   serviço sem imagem (cada execução é idempotente). Só esse
   job tem `packages: write`, com o `GITHUB_TOKEN`. Cada serviço tem um
   Dockerfile multi-stage (build Maven e runtime só com o JRE, usuário sem
   privilégio). No PR, o `Java Build` já constrói a imagem dos serviços
   alterados e barra imagem que rode como root (DEV-0017). Esse build recebe o repositório Maven que o
   `mvn verify` do job já baixou (`--build-context m2=...`), em vez de voltar ao Maven Central; sem o contexto,
   como no build local, o Dockerfile usa um estágio vazio e baixa tudo (DEV-0155). O `Publish Images` faz o
   mesmo: restaura o cache do Maven, completa o repositório com um `mvn package` e passa o contexto. Com o
   contexto, o estágio de build roda o Maven offline (`-o`), e um artefato que falte vira erro, nunca um
   download do Central (DEV-0186). Ele também ignora o registro de origem dos artefatos
   (`_remote.repositories`): o Maven do runner (3.10) grava a chave do repositório com um hash, e o Maven
   3.9 da imagem a lia como outro repositório ("present, but unavailable").
3. **Deploy:** workflow manual `Deploy` (`workflow_dispatch`, DEV-0110,
   [ADR-014](adr/ADR-014-borda-e-deploy.md)) com o SHA de um commit da master:
   copia por SSH a infra desse commit e roda `docker compose pull` e
   `up -d --wait` com o `docker-compose.prod.yml`, todos os serviços na mesma
   tag. Um domínio só, com o Traefik roteando por caminho e TLS do Let's
   Encrypt. Vira automático quando houver staging.
4. **Mobile:** EAS Build e EAS Update disparados manualmente.
5. **Dependências:** Renovate ou Dependabot semanal.

---

## 9. Estratégia de testes

| Camada | Ferramenta | O que cobre |
|---|---|---|
| Domínio | JUnit 5 | Regras de negócio, sem Spring |
| Casos de uso | JUnit 5 + Mockito | Orquestração e portas |
| Arquitetura | ArchUnit | Domínio isolado, sem acesso cruzado entre camadas |
| Persistência e mensageria | Testcontainers (Postgres, RabbitMQ) | Repositórios, migrations, outbox, consumers |
| API | `@SpringBootTest` + MockMvc + token de teste | Contrato HTTP, autorização por vínculo |
| Contratos de evento | Validação contra o JSON Schema | Produtor e consumidor falam a mesma língua |
| Front web | Vitest + React Testing Library | Comportamento das telas |
| Mobile | Jest + React Native Testing Library | Fluxos críticos (registro de série, refeição) |

**Regra:** nada de teste falso (`assertTrue(true)`). Teste desabilitado precisa
de `@Disabled("motivo + DEV-xxxx")`.

### Verificação por mutação (DEV-0116)

Toda guarda nova (validação, regra de acesso, invariante) prova que o teste a
pega com um manifesto `mutations/<CHAVE>.json`, versionado junto da tarefa:

```json
{
  "issue": "DEV-0123",
  "mutants": [
    {
      "id": "M1",
      "description": "Profissional sem vínculo passa a ver o cliente",
      "area": "java",
      "file": "services/training-service/src/main/java/.../LinkGuard.java",
      "find": "if (!link.isActive()) throw new AccessDeniedException(",
      "replace": "if (false) throw new AccessDeniedException(",
      "command": ["mvn", "-B", "-ntp", "-pl", "services/training-service", "test", "-Dtest=LinkGuardTest"]
    }
  ]
}
```

- **`area`:** decide o job que roda o mutante: `java` nos fragmentos `Java Mutation (i/n)`, agregados pelo `Java Services`; `apps` no `Apps`; e `tools` no `GitHub Reviewer`.
- **`find`:** trecho exato que precisa aparecer **uma vez** no arquivo. `replace` é o mutante.
- **`command`:** argv sem shell, com executável `mvn`, `pnpm`, `node` ou `npm` e sem metacaracteres de shell (`& | < > ^ % "`). Ele precisa **passar** sem o mutante (execução de base) e **falhar** com o mutante aplicado. A lista de executáveis não é barreira de segurança, porque o manifesto vem do PR, como os testes; o job de mutação não recebe segredos.

O CI roda só os manifestos alterados no PR, e um manifesto alterado liga as
áreas que cita. O job falha se:
- o manifesto for inválido;
- o comando falhar já sem o mutante, ou não executar (executável ausente, timeout, sinal);
- um trecho não for único;
- um mutante sobreviver;
- o arquivo não voltar byte a byte ao original.

Aplicador: `tools/repo-checks/mutations.mjs`. Rodar localmente:
`node tools/repo-checks/mutations.mjs --area java mutations/DEV-0123.json`.

**Mutantes java em fragmentos (DEV-0363).** Cada mutante java compila o serviço
e sobe o contexto do Spring com Testcontainers, de 20 a 30 segundos no runner.
Com cerca de 80 mutantes num PR (o #702), o passo único depois do build levou de
26 a mais de 35 minutos e uma execução foi cancelada pelo limite de 45 minutos
do job. Por isso:

- O job `Java Mutation (i/n)` é um matrix de fragmentos (hoje 4), separado do
  `Java Build` e em paralelo com ele, cada um com seu checkout e o cache do
  Maven. Cada fragmento roda `mutations.mjs --area java --shard i/n`: o bloco
  contíguo `i` de `n` da lista de mutantes java dos manifestos alterados (na
  ordem dos manifestos e dos mutantes). Os blocos cobrem cada mutante
  exatamente uma vez e diferem em tamanho no máximo em um; contíguo mantém
  juntos os mutantes do mesmo comando, e cada fragmento repete menos execuções
  de base. Com mais fragmentos que mutantes, os excedentes terminam sem
  trabalhar.
- As garantias não mudam: em cada fragmento, manifesto inválido, execução de
  base que falha, trecho não único, sobrevivente e arquivo não restaurado
  reprovam. `fail-fast: false` deixa todos os fragmentos terminarem, e o
  relatório traz todos os sobreviventes.
- O check exigido continua `Java Services`, agora um agregador
  (`if: !cancelled()`): só passa se o `Detect changes`, o `Java Build` e todos
  os fragmentos terminaram com `success`. Falha ou job pulado o reprovam; com o
  run cancelado pelo grupo de concurrency, ele fica `cancelled`, como os outros
  jobs pendentes, e o Merge Readiness o releva quando outro run do mesmo SHA o
  substitui. `always()` não serve: rodaria no run cancelado e deixaria um
  `failure` no SHA.
- A lista do matrix precisa ser `1..n` (o `n` vem do `strategy.job-total`):
  índice repetido ou pulado deixaria um bloco sem rodar. O
  `ci-scripts.test.mjs` confere a lista, o `--shard`, o `fail-fast` e o
  agregador, com mutantes em `mutations/DEV-0363.json`.
- Cada fragmento escreve no resumo do job os mutantes que rodou, os mortos, os
  erros e o tempo; o `Java Services` mostra o resultado de cada parte e o tempo
  de parede da área java desde o `Detect changes`.
- Alternativas descartadas: aumentar o limite do job só adiava o problema;
  reaproveitar o build entre mutantes não é possível, porque cada mutante muda
  o código principal; e trocar o comando declarado (só o método, sem `-am`)
  mudaria a prova que o manifesto descreve.

---

## 10. Workflow de desenvolvimento

As regras completas (papéis, merge, Code Review, débitos técnicos) estão no
[AGENTS.md](../../AGENTS.md). Resumo:

```
Issue [DEV-0042] - ... em "Pronto" (com critérios de aceitação)
   ↓
Branch a partir da master:  feature|fix|chore/DEV-0042-descricao-curta
   ↓
Commits:  [DEV-0042] - título
          (linha em branco)
          * mudança de impacto
   ↓
PR "[DEV-0042] - título", template preenchido, "Closes #N"
   ↓
CI (PR title + build/testes) → Code Review → QA (trilho completo)
   → Coordinator → Merge Readiness = READY_TO_MERGE
   ↓
Squash merge na master → imagem publicada → deploy só quando o Tito pedir
```

- `master` está sempre compilando e implantável.
- Feature incompleta entra escondida (rota não exposta), nunca quebrada.
- Uma decisão técnica relevante vira **ADR** em `docs/00-oficial/adr/`
  (contexto, decisão, consequências).
- Correção de bug: investigar a causa raiz e apresentar o diagnóstico antes de
  corrigir. Todo bug corrigido ganha um teste de regressão.

### Definition of Ready (tarefa pode entrar em andamento)
- Objetivo e critérios de aceitação claros
- Dependências concluídas
- Cabe em 1 PR, de até 1 a 2 dias

### Definition of Done
- Critérios de aceitação atendidos
- Testes escritos e passando no CI
- Migrations versionadas
- OpenAPI atualizado (se mudou API) e contrato de evento atualizado (se mudou evento)
- Sem segredos no código
- PR revisado e mergeado
- Documentação oficial atualizada, se a tarefa mudou alguma decisão

---

## 11. Método de trabalho

**Kanban com marcos** (dev solo + Claude Code).

### Quadro (GitHub Projects)

| Coluna | Significado |
|---|---|
| Backlog | Tarefas ainda não refinadas |
| Pronto | Atende a Definition of Ready |
| Em andamento | **Limite: 2** |
| Em revisão | PR aberto |
| Feito | Mergeado |

- **Épico = marco** (GitHub Milestone), com uma entrega demonstrável no fim.
- **Tarefa = issue** com título `[DEV-NNNN] - ...` e rótulos: `epico:<id>`,
  `servico:<nome>` ou `app:<web|mobile>`,
  `tipo:<feat|fix|chore|docs|spike|decisao|debito-tecnico>`,
  `tamanho:<P|M>` (P ≤ meio dia, M ≤ 2 dias). Tarefa maior que M deve ser
  quebrada.
- **Débitos técnicos** vindos de revisão ficam no milestone permanente
  `TD — Débitos técnicos` (regra de entrada no AGENTS.md).
- **Revisão semanal** (15 min): o que foi entregue, o que travou, reordenar o
  topo do "Pronto".
- **Fim de épico:** demonstração do fluxo funcionando e revisão rápida (o que
  aprendemos, o que muda no backlog).

### Trabalhando com o Claude Code
- Uma tarefa por sessão. A sessão começa lendo a issue, o PRD e este
  documento.
- Tarefas sem dependência entre si podem rodar em sessões paralelas, cada uma
  na sua branch ou worktree.
- O Claude (papel de PM) abre o PR e faz o merge de qualquer PR com
  `READY_TO_MERGE`; o Tito só é acionado em caso urgente ou decisão de produto
  fora do PRD (AGENTS.md, seção Merge). Deploy só com pedido do Tito.
- Questões em aberto descobertas durante a tarefa são registradas no PRD
  (seção 21) ou como issue, e não resolvidas por conta própria.

---

## 12. Riscos técnicos

| Risco | Mitigação |
|---|---|
| Microsserviços aumentam o custo de cada feature (deploy, contratos, consistência eventual) para um dev solo | Poucos serviços (5, com o health-service do E15), bibliotecas técnicas compartilhadas, compose local com um comando, CI por caminho |
| Consistência eventual na projeção de vínculos (acesso liberado ou cortado com atraso) | Outbox com publicação rápida; corte de acesso tratado como prioridade; testes de integração do fluxo |
| Keycloak é pesado para operar | Realm versionado no repo, imagem oficial, backup do banco dele junto com os outros |
| Spring Boot 4 / Java 25 ainda novos para algumas bibliotecas | Verificar compatibilidade no épico de fundação antes de escolher cada lib |
| VPS única é ponto único de falha | Aceitável no MVP; backups externos e procedimento de restauração documentado |

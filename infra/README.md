# infra

Infraestrutura local e de produção.

- `compose/` — `docker-compose.dev.yml`, ambiente local (DEV-0012); `docker-compose.prod.yml`, produção (DEV-0110)
- `backup/` — backup diário dos bancos e restauração, com o teste de ponta a ponta (DEV-0108)
- `keycloak/` — realm `fithub` versionado (DEV-0024), com o teste das guardas e a checagem no Keycloak de pé
- `observability/` — configuração do coletor OpenTelemetry do `otel-lgtm`, com o teste de ponta a ponta (DEV-0109)
- `traefik/` — rotas da borda em produção (DEV-0110)

## Ambiente local

Na raiz do repositório:

```sh
docker compose -f infra/compose/docker-compose.dev.yml up -d --wait   # sobe e espera todos saudáveis
docker compose -f infra/compose/docker-compose.dev.yml ps             # estado e healthcheck
docker compose -f infra/compose/docker-compose.dev.yml down           # para, mantendo os dados
```

Todas as portas ficam só em `127.0.0.1`. Credenciais abaixo são **apenas de desenvolvimento**.
Para trocar porta ou senha, copie `compose/.env.example` para `compose/.env` (ignorado pelo Git).

| Serviço | Porta | Acesso |
|---|---|---|
| PostgreSQL 17 | 5432 | superusuário `postgres` / `postgres` |
| Bancos dos serviços | 5432 | bancos `account`, `client`, `training`, `nutrition`, `health`: usuário igual ao nome do banco, senha `fithub` |
| RabbitMQ | 5672 (AMQP), 15672 (painel) | `fithub` / `fithub` — painel em http://localhost:15672 |
| Keycloak | 8080 | admin `admin` / `admin` — http://localhost:8080 (banco `keycloak` no Postgres) |
| SeaweedFS (S3) | 8333 | access key `fithub-dev`, secret `fithub-dev-secret`, endpoint http://localhost:8333 ([ADR-006](../docs/00-oficial/adr/ADR-006-seaweedfs-s3-local.md)) |
| Mailpit | 1025 (SMTP), 8025 (painel) | sem autenticação — e-mails em http://localhost:8025 |

Cada serviço só conecta no próprio banco: o `CONNECT` público é revogado na criação.

### Sistema inteiro (web no PC e app no iPhone pelo Expo Go)

Um comando sobe a infraestrutura, os serviços, a web e uma borda nginx que faz o papel do Traefik de produção
(DEV-0181, `compose/docker-compose.app.yml`). Tudo fica num endereço só, `http://<FITHUB_HOST>:8000`: a web em `/`, as
APIs em `/api/<serviço>`, o Keycloak em `/auth` e os buckets das fotos. O navegador e o celular usam o mesmo endereço,
então o token sai com um emissor só, que os serviços aceitam.

**Preparar, uma vez:**

1. Em `compose/.env` (copie de `compose/.env.example`), ponha em `FITHUB_HOST` o IP do PC na rede (no PowerShell,
   `ipconfig`, linha "Endereço IPv4") e `FITHUB_BIND=0.0.0.0`. É o único lugar do endereço: o app no Expo Go descobre
   o IP sozinho, pelo endereço do Metro. Sem isso, tudo fica em `localhost`, só no PC.
2. Libere no firewall do Windows, só na rede privada, as portas `8000` (borda) e `8081` (Metro, do Expo).
3. No iPhone, instale o **Expo Go** (App Store) e deixe-o na mesma rede Wi-Fi do PC.
4. Para o checkout da assinatura (opcional), ponha em `compose/.env` a chave do **sandbox** do Asaas,
   **entre aspas simples**: ela começa com `$`, e sem as aspas o compose a lê como variável e a entrega vazia.
5. **Fixe o IP do PC no roteador** (recomendado): o roteador entrega os IPs por DHCP e pode trocar o do PC, e aí o
   `FITHUB_HOST`, a opção do Chrome (abaixo) e o endereço no celular ficam velhos. No painel do roteador (em geral
   `http://192.168.0.1` ou o endereço do "Gateway padrão" do `ipconfig`), procure **DHCP → Reserva de endereço** (ou
   "IP fixo", "Static lease", "Address reservation"), escolha o PC pelo nome ou pelo endereço físico (no PowerShell,
   `ipconfig /all`, linha "Endereço Físico" do adaptador em uso) e reserve o IP atual. O nome do menu muda de um
   roteador para outro.
6. **Chrome no PC:** o login da web pelo IP (`http://<FITHUB_HOST>:8000`) só funciona com a opção abaixo. O login do
   Keycloak usa a Web Crypto do navegador, que só existe em contexto seguro (HTTPS ou `localhost`), e o endereço pelo IP,
   sem HTTPS, não é; sem a opção, a web mostra "Não foi possível entrar". Abra `chrome://flags/#unsafely-treat-insecure-origin-as-secure`,
   ponha o endereço atual (`http://<FITHUB_HOST>:8000`), escolha **Enabled** e clique em **Relaunch**. Outra saída é um
   atalho do Chrome com
   `--unsafely-treat-insecure-origin-as-secure=http://<FITHUB_HOST>:8000 --user-data-dir=<pasta só para isso>`.
   **Quando o IP muda, refaça a opção com o endereço novo:** ela vale só para o endereço escrito nela.
7. **Safari do iPhone:** ele não tem essa opção, então a web local pelo IP **não faz login** no iPhone. O app no Expo
   Go faz, porque o login dele não depende do navegador: teste o lado do cliente pelo app e a web pelo PC.

**Subir e parar (na raiz):**

```sh
docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml up -d --build --wait
docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml down
```

- A infraestrutura sai das portas da máquina (tudo passa pela borda), então o perfil não briga com outro Postgres ou
  Keycloak já de pé no PC. O painel do Mailpit continua em http://localhost:8025, para os e-mails de convite.
- O console do Keycloak abre só no PC, em http://localhost:8090 (`FITHUB_KEYCLOAK_ADMIN_PORT`, admin do `.env`). A borda, que
  pode estar aberta na rede, publica do Keycloak só o realm `fithub` e os recursos das telas, como em produção.
- Depois de mudar código de um serviço ou da web, suba de novo com `--build`.

**Dados de exemplo** ([dev-seed/README.md](dev-seed/README.md)): o serviço `seed` roda na subida e cria três contas
de teste, com a senha de `FITHUB_SEED_PASSWORD`: `personal@fithub.test`, `nutri@fithub.test` e `cliente@fithub.test`.
A personal e a nutricionista já estão cadastradas, o cliente está vinculado aos dois, e há uma ficha de treino e um
plano alimentar publicados. O seed também faz o realm local aceitar o retorno do Expo Go (`exp://`); o realm
versionado, que vai para produção, continua só com `fithub://auth`. A cada rodada, o seed reescreve os endereços da
web no realm local a partir do `FITHUB_HOST` (endereço raiz, retorno do login, retorno depois de sair e origem): o IP
antigo sai, e ficam o atual, o `exp://` do Expo Go e os endereços do realm versionado (`fithub://auth` e
`http://localhost:5173`). **Quando o IP do PC mudar,** troque o `FITHUB_HOST` e suba de novo com `up -d --wait`: os
serviços e a borda pegam o endereço novo, e o seed corrige o Keycloak. Para rodar o seed de novo:
`docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml run --rm seed`.

**Bancos num volume antigo:** o `postgres-databases` roda o `compose/postgres/init-databases.sh` a cada subida, como em
produção, e cria o banco e o usuário que faltam (um serviço novo, como o health-service). O Keycloak e os serviços
esperam por ele. Ele fica no `docker-compose.dev.yml`, então vale também para quem sobe só a infraestrutura e roda os
serviços pela IDE.

**App no iPhone:** na raiz, `pnpm --filter mobile start` e leia o QR code com a câmera do iPhone, que abre o Expo Go.
O login volta pelo `exp://` do Expo Go. O link de convite (`fithub://convite/...`) não abre no Expo Go: no app, use o
**código de 8 caracteres** do convite.

#### Roteiro de ponta a ponta

No PC, abra `http://<FITHUB_HOST>:8000` (o mesmo endereço do celular, não `localhost`).

1. **Cadastro do profissional:** na web, **Entrar → Cadastre-se** com um e-mail novo. Confirme o e-mail pelo Mailpit,
   defina a senha e faça o cadastro de personal (CREF). Ele cai no teste grátis.
2. **Convite:** em **Convites**, convide por e-mail (o e-mail chega no Mailpit) ou anote o código pessoal.
3. **Aceite no app:** no iPhone, crie uma conta de cliente pelo app (ou entre com `cliente@fithub.test` e encerre
   antes o vínculo com a personal de exemplo), preencha o perfil e aceite o convite pelo código, com o consentimento.
4. **Ficha e plano:** na web, crie e publique uma ficha para o cliente. Para o plano alimentar, entre como
   `nutri@fithub.test` (ou cadastre uma nutricionista) e publique um plano.
5. **Registro no app:** no iPhone, registre um treino da ficha (séries e carga) e uma refeição do plano.
6. **Evolução na web:** como personal, abra o cliente e confira a aderência, a carga e o volume do treino registrado.
7. **Checkout da assinatura:** em **Assinatura**, abra o checkout do sandbox do Asaas e pague com o cartão de teste
   do sandbox. O retorno volta para a web; sem URL pública, o webhook do Asaas não chega ao PC, então o período pago
   não muda localmente (fora do escopo).

### Observabilidade (logs e traces)

O `otel-lgtm` (coletor OpenTelemetry, Loki, Tempo, Prometheus e Grafana num container só,
[ADR-013](../docs/00-oficial/adr/ADR-013-observabilidade.md)) fica no perfil `observability`, porque a
imagem tem 2,8 GB. Na raiz:

```sh
mkdir -p .logs   # antes de subir: o coletor lê os logs dos serviços daqui
docker compose -f infra/compose/docker-compose.dev.yml --profile observability up -d --wait
```

| Serviço | Porta | Acesso |
|---|---|---|
| Grafana | 3000 (`GRAFANA_PORT`) | sem login, só local — http://localhost:3000 |
| Coletor OTLP/HTTP | 4318 (`OTLP_HTTP_PORT`) | recebe os spans dos serviços |

Para o serviço mandar traces e logs, rode-o com estas variáveis (exemplo do client-service):

```sh
MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT=http://localhost:4318/v1/traces
LOGGING_FILE_NAME=<raiz do repositório>/.logs/client-service.log
```

- Sem o endpoint, o serviço não exporta nada; sem o arquivo, só escreve no console.
- No Grafana, **Explore → Tempo** mostra o trace de uma requisição, inclusive o consumidor do evento no RabbitMQ.
  **Explore → Loki** mostra os logs: `{service_name="client-service"} | trace_id="<traceId>"`.
- **Métricas de sucesso (DEV-0113):** o painel **FitHub — Métricas de sucesso** vem provisionado (`observability/grafana/`).
  Para ver números do serviço local, rode-o com `MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED=true` e
  `MANAGEMENT_OTLP_METRICS_EXPORT_URL=http://localhost:4318/v1/metrics`. As definições estão no PRD, seção 19.
- **Alertas (DEV-0192, [ADR-016](../docs/00-oficial/adr/ADR-016-alertas.md)):** as cinco regras de
  `observability/grafana/fithub-alertas.yaml` aparecem em **Alerting → Alert rules**. No desenvolvimento, o SMTP do
  Grafana fica desligado e nada é enviado. Para ver o e-mail no Mailpit, suba o `otel-lgtm` com `GF_SMTP_ENABLED=true`,
  `GF_SMTP_HOST=mailpit:1025` e `GF_SMTP_FROM_ADDRESS`, num override local.
- O container não tem volume: os dados somem quando ele é removido (`down`).
- **Teste de ponta a ponta:** `sh infra/observability/observability.test.sh`, com o perfil de pé. Ele manda um span
  e uma linha de log com o mesmo `traceId` e confere que o Tempo e o Loki mostram os dois, que uma métrica chega ao Prometheus e o painel está provisionado, que as cinco regras de alerta e o destino de e-mail sobem e são avaliadas sem erro, e que as regras da `.dlq`, de erro inesperado, do webhook do Asaas e de 5xx disparam com um sinal de teste (um serviço fictício, `fithub-alerta-teste-service`). Roda no job Local
  Infrastructure.

### Realm do Keycloak

O Keycloak importa `keycloak/realm-fithub.json` na subida, **só quando o realm `fithub` ainda não
existe** no banco. O arquivo define os clients `fithub-web` e `fithub-mobile` (Authorization Code +
PKCE), os papéis `client`, `personal`, `nutritionist` e `admin`, o cadastro por e-mail e o envio de
e-mail pelo Mailpit ([ADR-007](../docs/00-oficial/adr/ADR-007-papeis-e-clients-do-realm.md)).

- **Criar uma conta de teste:** abra o cadastro pelo login de um client ou crie o usuário no console
  (http://localhost:8080, realm `fithub`). O e-mail de verificação chega em http://localhost:8025.
  Nenhum usuário é versionado.
- **Alterar o realm:** edite o JSON, rode `node --test infra/keycloak/realm.test.mjs` e recrie o realm
  local. O jeito mais simples é resetar os dados (abaixo); para manter os outros bancos, apague só o
  realm `fithub` no console e reinicie o Keycloak.
- **Tema das telas e dos e-mails:** `keycloak/themes/fithub`, montado no Keycloak do compose. Ele
  herda as telas do `keycloak.v2`: mude só o CSS (`login/resources/css/fithub.css`), os textos
  (`login/messages/messages_pt_BR.properties`) e a moldura dos e-mails (`email/html/template.ftl`).
  No `start-dev` o Keycloak não guarda o tema em cache: basta recarregar a página. Não adicione
  script, página `.ftl` de login nem recurso de outro domínio; o teste das guardas recusa.
  As cores são as do pacote `@fithub/design-tokens` (o `realm.test.mjs` confere cada uma), e a
  fonte Plus Jakarta Sans fica em `login/resources/fonts`, com a licença OFL ao lado (DEV-0218).
- **Cadastro:** a tela pede e-mail e nome. Depois de confirmar o e-mail (a mensagem chega no
  Mailpit), a pessoa define a senha.
- **Client do account-service:** `fithub-account-service`, confidencial, só para atribuir o papel
  de profissional (ADR-008). O secret vem de `FITHUB_ACCOUNT_SERVICE_SECRET` (o import do realm troca
  o marcador `${FITHUB_ACCOUNT_SERVICE_SECRET}` pelo valor); no compose local o padrão é
  `fithub-dev-account-service`, só de desenvolvimento.
- **Conferir o realm de pé:** `node infra/keycloak/check-live-realm.mjs http://localhost:8080`.
- **OTP do admin** (DEV-0245, [ADR-021](../docs/00-oficial/adr/ADR-021-painel-de-admin.md)): o realm usa o fluxo de
  login `fithub browser`, que exige o código de um aplicativo autenticador de quem tem o papel `admin`. No ambiente
  local, a conta `admin@fithub.test` do seed passa a configurar o OTP no primeiro login pela web; o seed continua
  pedindo o token dela por senha, fora desse fluxo. Depois que essa conta tem OTP, o login por senha do Keycloak
  também pede o código, e o seed falha no passo do admin: antes de rodá-lo de novo, apague a credencial OTP da conta
  no console (**Users → Credentials**). Um realm criado antes da DEV-0245 não ganha o fluxo sozinho:
  recrie o realm (como em "Alterar o realm") ou faça no console o que o arquivo faz (Authentication → duplicar o
  `browser`, acrescentar nos formulários um subfluxo condicional com a condição de papel `admin` e o OTP Form como
  obrigatório, e ligar o fluxo novo como o do navegador).

#### Dar o papel admin ao Tito

Faça em cada ambiente (local ou produção), com a conta do Tito já criada pelo cadastro normal:

1. Abra o console do Keycloak (local: http://localhost:8080; produção: pelo túnel SSH da seção Borda, em
   http://localhost:8080/auth/admin) e entre no realm `fithub`.
2. Em **Users**, abra a conta do Tito e confira que o e-mail está verificado.
3. Em **Role mapping → Assign role**, filtre pelos papéis do realm e atribua `admin`. Não dê papel do client
   `realm-management`: o painel não precisa dele.
4. Em **Groups**, tire a conta do grupo `app-accounts` (ADR-008, DEV-0184): fora dele, o `account-service` não
   consegue mudar o e-mail nem apagar a conta admin.
5. Em **Sessions**, encerre as sessões abertas da conta (**Sign out**). O papel e a exigência do OTP só valem a
   partir do próximo login.
6. O Tito entra na web: depois da senha, o Keycloak mostra o QR code; ele o lê no aplicativo autenticador (Google
   Authenticator, Microsoft Authenticator ou outro TOTP), digita o código e dá um nome ao aparelho. Daí em diante,
   todo login pede o código.
7. Confira: no menu da web aparece **Administração**, e `/admin` abre o painel. Se o aparelho for perdido, um admin
   do console apaga a credencial OTP da conta (**Credentials → Delete**), e o próximo login pede para configurar de
   novo.

Para tirar o papel, remova `admin` em **Role mapping**, devolva a conta ao grupo `app-accounts` se ela for de
cliente ou profissional, e encerre as sessões.
- Mudança feita só pelo console não vai para o repositório: leve para o JSON o que precisar ficar.
- Nunca coloque usuário, senha ou secret no arquivo; o teste das guardas recusa.

### Porta ocupada

Se a máquina já usa uma das portas (um Postgres local na 5432, por exemplo), sobrescreva só para o
comando ou no `.env`:

```sh
POSTGRES_PORT=55432 docker compose -f infra/compose/docker-compose.dev.yml up -d --wait
```

### Resetar os dados

Os bancos e usuários são criados na primeira subida, com o volume vazio, e o que faltar é criado a cada subida pelo
`postgres-databases` (`compose/postgres/init-databases.sh`), sem apagar nada. Para recomeçar do zero, apague os volumes:

```sh
docker compose -f infra/compose/docker-compose.dev.yml down -v
```

## Produção (DEV-0110)

Docker Compose numa VPS, com o Traefik na borda ([ADR-005](../docs/00-oficial/adr/ADR-005-deploy-compose-vps.md),
[ADR-014](../docs/00-oficial/adr/ADR-014-borda-e-deploy.md)). **Nada foi implantado ainda:** o deploy depende das
peças abaixo, que são do Tito.

### Borda

Um domínio só (`FITHUB_DOMAIN`), com TLS do Let's Encrypt e HTTP redirecionado para HTTPS:

| Caminho | Destino |
|---|---|
| `/api/account`, `/api/client`, `/api/training`, `/api/nutrition`, `/api/health` | o serviço, sem o prefixo (`/api/client/clients/me` chega como `/clients/me`) |
| `/auth/realms/fithub/`, `/auth/resources/` | Keycloak |
| `/fithub-photos/`, `/fithub-meal-photos/` | SeaweedFS (URLs pré-assinadas das fotos) |
| `/fithub-exercise-media/<uuid>.gif` | SeaweedFS, só `GET`/`HEAD`, sem credencial e com cache longo (mídias de exercício, ADR-018) |

Só o Traefik publica portas (80 e 443). O console do Keycloak e o Grafana ficam em `127.0.0.1` na VPS:

```sh
ssh -L 8080:127.0.0.1:8080 -L 3000:127.0.0.1:3000 <usuario>@<vps>   # console em http://localhost:8080/auth/admin, Grafana em http://localhost:3000
```

O console usa o endereço do túnel (`KC_HOSTNAME_ADMIN`): abra pela porta 8080 local, ou ajuste `KEYCLOAK_ADMIN_PORT`.

**Alertas (DEV-0192):** no Grafana, **Alerting → Alert rules** mostra o estado das cinco regras. O e-mail fica
desligado até existir o e-mail do domínio. Para ligar, descomente no `.env` `FITHUB_ALERT_EMAIL_ENABLED=true`,
`FITHUB_ALERT_EMAIL=<quem recebe>` e `FITHUB_ALERT_EMAIL_FROM=<remetente aceito pelo SMTP>` e recrie o `otel-lgtm`
(`docker compose ... up -d otel-lgtm`). O envio usa o SMTP de `SMTP_*`, com STARTTLS obrigatório. O remetente é
próprio porque o Grafana valida o endereço na subida mesmo com o envio desligado, e um endereço inválido derruba o
`otel-lgtm` inteiro; o padrão (`alertas@fithub.invalid`) é válido. Para testar, em **Alerting → Contact
points → FitHub e-mail**, use **Test**.

### Preparar a VPS (uma vez)

1. Use uma VPS de **16 GB de RAM e 4 vCPUs** (veja **Memória**, abaixo), com Ubuntu LTS e o backup automático do
   provedor ligado. Instale o Docker e faça login no GHCR com um token só de leitura de pacotes: `docker login ghcr.io`.
2. Aponte o DNS do domínio para a VPS e libere só as portas 22, 80 e 443 no firewall.
3. Crie a pasta do deploy (padrão `~/fithub`) e, nela, `infra/compose/.env` a partir de
   `compose/.env.prod.example`, com cada `<...>` trocado e `chmod 600`. Cada usuário de banco tem a sua senha
   (`ACCOUNT_DB_PASSWORD`, `CLIENT_DB_PASSWORD`…, `KEYCLOAK_DB_PASSWORD`), e cada serviço recebe só a do seu banco.
   No RabbitMQ, o administrador (`RABBITMQ_ADMIN_*`) fica só para a operação: cada serviço tem o seu usuário
   (`<SERVIÇO>_RABBITMQ_PASSWORD`), que só publica na própria exchange e só configura as próprias filas e a própria
   exchange. As exchanges dos serviços são declaradas pelo `rabbitmq-users`, e os serviços sobem com
   `FITHUB_MESSAGING_DECLARE_SOURCE_EXCHANGES=false` (DEV-0177). O `rabbitmq-users` também declara as filas e os
   bindings dos consumidores de `compose/rabbitmq/topology` antes de os serviços subirem (DEV-0271). No S3, o client, o nutrition e o training têm cada um
   a sua identidade (`CLIENT_S3_*`, `NUTRITION_S3_*`, `TRAINING_S3_*`), só com o próprio bucket. O bucket das mídias de
   exercício (`fithub-exercise-media`, DEV-0206) também é lido sem credencial, um GIF pelo nome, sem listagem
   ([ADR-018](../docs/00-oficial/adr/ADR-018-midia-dos-exercicios.md)). **Antes do primeiro deploy com a DEV-0206,
   crie `TRAINING_S3_ACCESS_KEY` e `TRAINING_S3_SECRET_KEY` no `.env`:** sem elas, o compose não sobe.
   **Antes do primeiro deploy com a DEV-0315, crie `HEALTH_DB_PASSWORD` e `HEALTH_RABBITMQ_PASSWORD` no `.env`.** O
   banco `health` nasce pelo `postgres-databases`, que roda o `postgres/init-databases.sh` a cada deploy: o script é
   idempotente, cria só o banco e o usuário que faltam e reaplica as senhas do `.env`. O compose local tem o mesmo job
   (DEV-0338).
4. **Asaas (DEV-0100, [ADR-015](../docs/00-oficial/adr/ADR-015-pagamento-asaas.md)):**
   - crie a conta de produção (pede CNPJ, MEI serve, e conta bancária) e gere a chave da API;
   - em **Integrações > Webhooks**, cadastre `https://<domínio>/api/account/webhooks/asaas`, com a fila sequencial
     e um token de 32 a 255 caracteres;
   - ponha a chave e o token no `.env` (`ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`).

   Para testar antes, use o sandbox, com `ASAAS_BASE_URL=https://api-sandbox.asaas.com/v3` e a chave do sandbox.
5. No GitHub, crie o environment `production` com os segredos `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KEY`
   (chave só para o deploy), `DEPLOY_SSH_KNOWN_HOSTS` (saída de `ssh-keyscan <vps>`, conferida) e, se a pasta não for
   a padrão, `DEPLOY_DIR`; e a variável `FITHUB_DOMAIN`. Em **Deployment branches**, deixe só a `master`: o
   `workflow_dispatch` roda o arquivo do workflow da branch escolhida, e sem essa regra uma branch com o `deploy.yml`
   alterado receberia a chave SSH. Se quiser uma segunda trava, ative **Required reviewers** com você mesmo.

### Implantar

Actions → **Deploy** → *Run workflow*, com o SHA completo de um commit da master cujo `Publish Images` passou. O
workflow:
1. confere que o commit está na master;
2. copia a infra desse commit para a VPS;
3. roda `pull` e `up -d --wait` com as imagens desse SHA;
4. confere o health de cada serviço e o realm pela borda.

Voltar uma versão é rodar de novo com o SHA anterior.

### Operação

- **Backup:** o container `backup` roda a `backup/backup.sh` todo dia às 03:00 UTC (`BACKUP_SCHEDULE`), no volume
  `backups`, com 30 dias de retenção. A cópia para fora da VPS ainda é do Tito. As fotos (SeaweedFS) ficam fora
  desse dump: quem as cobre é o backup automático do provedor, que copia o disco inteiro. Para restaurar, veja
  [backup/README.md](backup/README.md).
- **Memória (DEV-0211):** todo container de longa duração tem `mem_limit` no compose. Sem ele, a JVM dos serviços
  (`-XX:MaxRAMPercentage=75`, no Dockerfile) calcularia o heap sobre a VPS inteira, e um serviço sob carga derrubaria
  os outros. Os valores saem do pico medido no smoke de produção (29/11/2026), com folga:

  | Container | Limite | Pico medido |
  |---|---|---|
  | Cada serviço Java (5) | 896 MB (heap de 672 MB) | ~580 MB parado, na stack local |
  | Keycloak | 1.536 MB | 1.860 MB sem limite; 936 MB com ele |
  | `otel-lgtm` | 1.536 MB | 1.292 MB sem limite; 1.066 MB com ele |
  | Postgres | 768 MB | ~180 MB |
  | RabbitMQ | 512 MB | ~240 MB |
  | SeaweedFS | 384 MB | ~140 MB |
  | Traefik | 256 MB | ~170 MB |
  | Backup | 256 MB | — |
  | Web | 64 MB | ~20 MB |

  A soma dá **9,6 GB**. Numa VPS de 16 GB, sobra memória para o sistema e para crescer. Numa de 8 GB, o sistema
  sobe (parado ele usa uns 6 GB), mas os limites passam da memória, e um pico pode faltar memória para o sistema.
  Para ajustar, mude o `mem_limit` do container. O `prod.test.mjs` exige o limite em todos os containers, pelo
  menos 768 MB nos serviços Java e a soma até 14 GB.
- **Logs e traces:** o `otel-lgtm` guarda 30 dias no Loki e no Tempo (`observability/loki-config.yaml` e
  `tempo-config.yaml`); cada serviço escreve um arquivo de log por dia no volume `logs`, com 30 dias.
- **Web (DEV-0176):** a imagem `fithub-web` sai junto com as dos serviços, na mesma tag, e fica em `/`, com a
  menor prioridade no Traefik. Ela chama as APIs e o Keycloak por caminho (`/api/<serviço>`, `/auth`), no mesmo
  domínio, e devolve 404 para `/api`, `/auth` e os buckets que chegam a ela, como o console de administração.
- **Realm de produção (DEV-0176):** o realm importado usa `FITHUB_WEB_URL` (redirect URI, origem e logout da web) e
  `FITHUB_SMTP_*` (e-mail de verificação do cadastro), que o compose de produção passa ao Keycloak. Sem eles, o realm
  fica com os valores do desenvolvimento: `http://localhost:5173` e o Mailpit. O remetente desse e-mail é
  `KEYCLOAK_MAIL_FROM`, só o endereço. O import só roda com o realm ainda inexistente no banco: num banco que já tem o
  realm, mude esses campos pelo console.

### Landing page (DEV-0355): roteiro para quando houver domínio

A landing ([apps/landing](../apps/landing/README.md)) é um site estático: HTML, CSS, a fonte e os ícones, sem
JavaScript nem servidor próprio. **Ainda não é publicada:** falta o domínio, e o deploy só sai com pedido do Tito. Nada
abaixo existe no compose de produção; é o caminho combinado para quando for a hora.

1. **Domínio.** A proposta é a landing no domínio principal (`<domínio>`) e o sistema num subdomínio
   (`FITHUB_DOMAIN=app.<domínio>`), decisão do Tito na hora da compra do domínio. Aponte o DNS do domínio da landing para a VPS, como o do
   sistema.
2. **Build.** Com os endereços definitivos e o e-mail de suporte oficial:

   ```sh
   LANDING_SITE_URL=https://<domínio da landing>/ \
   LANDING_WEB_URL=https://<FITHUB_DOMAIN>/ \
   LANDING_SUPPORT_EMAIL=<e-mail de suporte do domínio> \
   pnpm --filter landing run build
   ```

   O resultado é a pasta `apps/landing/dist`. Sem `LANDING_WEB_URL`, os botões levariam ao `localhost`; sem
   `LANDING_SUPPORT_EMAIL`, o rodapé diz que o contato está a definir.
3. **Servir.** Um container `nginx` sem root (o mesmo padrão da imagem da web, `apps/web/Dockerfile`), com o `dist`
   copiado para dentro da imagem, e `mem_limit` de 32 MB (o `prod.test.mjs` exige limite em todo container). Para
   publicar a imagem no GHCR com a tag do commit, como a da web, o job `Publish Images` ganha a landing.
4. **Borda.** No `traefik/dynamic.yml`, um roteador `landing` com a regra `Host` do domínio da landing, o entrypoint
   `websecure`, o middleware `security-headers` e o certificado do Let's Encrypt, como as rotas do sistema. A rota não
   divide caminho com a web: cada uma tem o seu domínio.
5. **Conferir.** `https://<domínio da landing>/`, `/privacidade/` e `/termos/` abrem; os botões "Criar conta de
   profissional" levam à web; as metatags `og:url` e `canonical` trazem o domínio.

Os endereços `https://<domínio da landing>/privacidade/` e o e-mail de suporte são os que as lojas pedem (E13).

### Importação do catálogo de exercícios (DEV-0207)

O catálogo vem do [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset)
([ADR-018](../docs/00-oficial/adr/ADR-018-midia-dos-exercicios.md)): o training-service lê um clone do conjunto e grava
o texto em português (versionado no serviço) e, se ligado, os GIFs no bucket `fithub-exercise-media`. Na mesma
execução, os exercícios do wger que não estão em ficha são arquivados. O job é desligado por padrão e roda **uma vez**,
na subida, só com as variáveis abaixo; repetir não duplica nada. O detalhe está no
[README do serviço](../services/training-service/README.md).

**A mídia fica desligada na produção** até a licença por escrito da Gym visual (DEV-0205): o roteiro abaixo importa só o
texto. Ligar a mídia (`FITHUB_EXERCISES_MEDIA_ENABLED: "true"`) é decisão do Tito, depois de conferir a licença.

1. Antes, faça o deploy de um commit com a DEV-0207 (a migration V25 precisa estar aplicada).
2. Na VPS, clone o conjunto **fora do repositório e da pasta do deploy**, no commit citado no `NOTICE` da tradução
   (`services/training-service/src/main/resources/catalog/NOTICE`), e deixe-o legível para o usuário dos containers:

   ```sh
   git clone https://github.com/hasaneyldrm/exercises-dataset.git ~/exercises-dataset
   git -C ~/exercises-dataset checkout 7455efae41b330c265e7cd4b78dfa848e7ce5ebd
   chmod -R a+rX ~/exercises-dataset
   ```

3. Crie, também fora da pasta do deploy, o override `~/exercises-import.yml`, com o caminho absoluto do clone:

   ```yaml
   services:
     training-service:
       environment:
         FITHUB_EXERCISES_DATASET_ENABLED: "true"
         FITHUB_EXERCISES_DATASET_DIR: /dataset
         FITHUB_EXERCISES_MEDIA_ENABLED: "false"
       volumes:
         - /home/<usuário>/exercises-dataset:/dataset:ro
   ```

4. Recrie só o training-service com o override, na imagem que está em produção:

   ```sh
   cd ~/fithub
   export FITHUB_IMAGE_TAG=<SHA em produção>
   docker compose -f infra/compose/docker-compose.prod.yml -f ~/exercises-import.yml up -d --wait training-service
   ```

5. Confira o log (a importação leva alguns segundos e roda depois do serviço no ar). Espere 1.324 novos, 0 pulados,
   0 GIFs e os exercícios do wger arquivados. Se aparecer "interrompida", o motivo vem no log: corrija e repita o passo
   4, que continua de onde parou.

   ```sh
   docker compose -f infra/compose/docker-compose.prod.yml logs training-service | grep exercises-dataset
   docker compose -f infra/compose/docker-compose.prod.yml exec postgres psql -U postgres -d training -c \
     "select external_source, archived_at is not null as arquivado, count(*) from exercise where kind = 'CATALOG' group by 1, 2"
   ```

6. Volte o training-service ao normal, sem o override, e apague o override (o clone pode ficar para a mídia, depois):

   ```sh
   docker compose -f infra/compose/docker-compose.prod.yml up -d --wait training-service
   rm ~/exercises-import.yml
   ```

#### No ambiente local, com os GIFs (DEV-0338)

**Só no ambiente local**, por decisão do Tito em 12/12/2026: os GIFs da Gym visual entram no SeaweedFS do PC, para
validar o produto com a mídia. Eles ainda não têm a licença por escrito (DEV-0205), então **produção e beta continuam
sem a mídia** (ADR-018, item 4), e nada disso vai para o Git: o clone fica fora do repositório, que é público, e os
GIFs ficam só no volume local. O `docker-compose.app.yml` já repassa as variáveis ao training-service, desligadas por
padrão; não precisa de override.

1. Clone o conjunto **fora do repositório**, no commit citado no `NOTICE` da tradução
   (`services/training-service/src/main/resources/catalog/NOTICE`):

   ```sh
   git clone https://github.com/hasaneyldrm/exercises-dataset.git C:/Users/<você>/exercises-dataset
   git -C C:/Users/<você>/exercises-dataset checkout 7455efae41b330c265e7cd4b78dfa848e7ce5ebd
   ```

2. No `compose/.env`, com o caminho absoluto do clone (barras normais):

   ```sh
   FITHUB_EXERCISES_DATASET_PATH=C:/Users/<você>/exercises-dataset
   FITHUB_EXERCISES_DATASET_ENABLED=true
   FITHUB_EXERCISES_MEDIA_ENABLED=true
   ```

3. Recrie o training-service (na raiz). A importação roda na subida, numa thread à parte, e leva alguns minutos com os
   GIFs; o log mostra as contagens:

   ```sh
   docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml up -d --wait training-service
   docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml logs training-service | grep exercises-dataset
   ```

Repetir não duplica nada e não sobe o GIF de novo. Depois da primeira importação, pode voltar
`FITHUB_EXERCISES_DATASET_ENABLED` a `false` (ou apagar as linhas) para o serviço subir sem reler o conjunto: os
exercícios e os GIFs ficam no banco e no SeaweedFS locais.

### Testes

- `node --test infra/compose/prod.test.mjs`: guardas das portas, dos segredos obrigatórios, das imagens fixadas, das
  rotas, da retenção e do workflow de deploy (lê o compose resolvido pelo Docker Compose).
- `sh infra/compose/prod-smoke.test.sh`: sobe a borda, o Keycloak em modo de produção, o SeaweedFS, o backup e o
  `otel-lgtm` com valores de teste, e confere as rotas, o HSTS, o realm `master` fora da borda e o backup agendado.
  Usa as portas 8880 e 8443 (`FITHUB_HTTP_PORT`, `FITHUB_HTTPS_PORT`), mais a 8080 (`KEYCLOAK_ADMIN_PORT`) e a
  3000 (`GRAFANA_PORT`) em `127.0.0.1`. No Git Bash do Windows, rode com `MSYS2_ARG_CONV_EXCL=/etc/crontabs`: sem
  isso, o Git Bash troca o caminho do crontab no `docker compose exec` pelo dele, e a checagem do backup falha.

Os dois rodam no job Local Infrastructure.

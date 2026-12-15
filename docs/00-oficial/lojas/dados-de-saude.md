# Roteiro das lojas: dados de saúde

**Status:** pronto para o E13 (DEV-0115, publicação nas lojas). Nada foi enviado à Apple nem ao Google.
**Origem:** DEV-0328, a partir do [ADR-019](../adr/ADR-019-dados-de-saude.md).
**Última conferência com o código:** 15/12/2026 (DEV-0351, justificativa do Health Connect).

O app lê o Apple Saúde (HealthKit) no iPhone e o Health Connect no Android. As duas lojas revisam esse uso à parte do
resto do app. Este roteiro junta o que cada uma pede e os textos em português, conferidos com o que o app faz hoje:

- os tipos lidos estão em `HEALTHKIT_READ_TYPES` e `HEALTH_CONNECT_READ_RECORDS`
  ([`healthPlatform.ts`](../../../apps/mobile/src/features/health/healthPlatform.ts));
- as permissões e os plugins estão no [`app.json`](../../../apps/mobile/app.json);
- os perfis de build estão no [`eas.json`](../../../apps/mobile/eas.json).

As regras das lojas mudam. No dia do envio, confira o texto vigente das diretrizes da Apple e da política do Health
Connect no Google Play, e atualize este roteiro se algo mudou.

## O que o app faz com os dados de saúde

É o resumo que as duas revisões pedem e a base de todos os textos abaixo:

- **Lê** só o total de cada dia de passos, distância, calorias ativas, sono (duração e estágios), frequência cardíaca
  (média, mínima, máxima e de repouso) e atividades (tipo, duração e quantas sessões).
- **Não escreve** nada no app de saúde: o HealthKit não recebe nenhum tipo para escrita (`toShare`) e o Android não
  declara nenhuma permissão `WRITE_*`.
- **Lê só com o app aberto:**
  - ao abrir, no máximo a cada 15 minutos, e pelo botão de atualizar;
  - nunca em segundo plano: sem `background-delivery` no iPhone e sem `READ_HEALTH_DATA_IN_BACKGROUND` no Android;
  - a primeira conexão lê os últimos 30 dias, e as seguintes, os últimos 7. Por isso o app não pede o
    `READ_HEALTH_DATA_HISTORY`: o Health Connect já libera os 30 dias antes da permissão.
- **Guarda** os totais no servidor do FitHub, no Brasil (health-service), por 13 meses, e apaga tudo na exclusão da
  conta, que é feita no próprio app.
- **Mostra** ao próprio cliente. Ao profissional vinculado (personal ou nutricionista), só com o aceite dos dados de
  saúde ligado para ele, um por profissional, com termo de versão própria. A nutricionista vê só passos, calorias
  ativas e sono. Toda leitura do profissional é auditada.
- **Nunca** usa em publicidade ou marketing, não vende, não compartilha com mais ninguém e não usa em métricas de
  produto. Isso está no [termo dos dados de saúde](../legal/termo-dados-de-saude.md) (v2) e na
  [política de privacidade](../legal/politica-de-privacidade.md) (v5, seção 2, "Dados do Apple Saúde e do Health
  Connect").

## Antes de enviar a qualquer loja

Estes pontos são pré-requisitos e ficam fora desta tarefa:

1. **A área de saúde visível no build de produção.** Hoje o `production` do `eas.json` desliga as áreas em construção
   (`EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES=false`), e a Saúde está atrás dessa variável. Um binário com a permissão
   do HealthKit ou do Health Connect e a função escondida é recusado nas duas lojas (função que a revisão não acha e
   permissão sem uso). Ou a Saúde sai de trás da variável antes do envio, ou o binário vai sem os plugins de saúde.
2. **A política de privacidade publicada** numa URL pública e estável do domínio do FitHub, com os dados da empresa
   preenchidos (hoje `[a definir]`) e a revisão jurídica feita ([legal/README.md](../legal/README.md)). As duas lojas
   pedem a URL, e o Health Connect a mostra ao usuário (item 3 do Google Play). No app, a mesma URL vai em
   `EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL`, no `env` dos perfis `preview` e `production` do `eas.json`: sem ela, a
   justificativa do Health Connect mostra o resumo sem o link da política.
3. **Conta de demonstração** para a revisão: um cliente com vínculo ativo, com um personal e uma nutricionista, e o
   aceite dos dados de saúde ligado para o personal. O revisor conecta o próprio app de saúde; a conta só precisa
   deixar a área de saúde e a tela "Quem vê seus dados de saúde" acessíveis.
4. **Identificador do app** (`bundleIdentifier` e `package`) fixado na DEV-0112.

## Apple: revisão do HealthKit

### Capacidade e entitlements

- No Apple Developer, ligue a capacidade **HealthKit** no App ID do FitHub. Não ligue o acesso a registros clínicos
  (Clinical Health Records) nem o Background Delivery.
- O plugin do `@kingstinct/react-native-healthkit` gera, no prebuild, o entitlement `com.apple.developer.healthkit`.
  Com `background: false` ele não gera o `com.apple.developer.healthkit.background-delivery`, e sem `access` não gera
  o `com.apple.developer.healthkit.access`. Confira o arquivo `.entitlements` do build antes de enviar.

### Textos do Info.plist

- **`NSHealthShareUsageDescription`** (leitura), já no `app.json`:

  > O FitHub lê do Apple Saúde seus passos, distância, calorias ativas, sono, atividades e frequência cardíaca, para
  > mostrar sua evolução e, só com o seu aceite, compartilhar com seu personal ou sua nutricionista. O FitHub nunca
  > escreve no Apple Saúde.

- **`NSHealthUpdateUsageDescription`** (escrita): **não vai** no Info.plist. O `app.json` passa `false`, porque o app
  não pede nenhum tipo para escrita. Se um dia o app passar a escrever, o texto entra junto com o pedido, e a política
  e o termo mudam antes.

### Diretrizes que a revisão confere

- **5.1.3 (saúde):** o dado do HealthKit não vai para publicidade, marketing nem mineração de dados, não é vendido e só
  é compartilhado com terceiros com o consentimento do usuário, para o serviço de saúde e condicionamento que ele usa.
  No FitHub, o terceiro é o profissional aceito, um por um, pelo termo. O dado também não vai para o iCloud: ele fica
  no servidor do FitHub.
- **5.1.1 (privacidade):** a URL da política no App Store Connect e o acesso a ela dentro do app; a exclusão da conta
  no próprio app (já existe, DEV-0105).
- **2.5.1 (uso correto do framework):** a integração com o Apple Saúde aparece na interface ("Conectar app de saúde",
  no Perfil, e o painel Saúde) e na descrição da loja.

### Privacidade do app no App Store Connect ("App Privacy")

Para os dados de saúde, declare:

| Pergunta | Resposta |
|---|---|
| Tipos de dado | **Saúde e condicionamento físico**: "Saúde" (sono e frequência cardíaca) e "Condicionamento físico" (passos, distância, calorias ativas e atividades) |
| Uso | Funcionalidade do app |
| Ligado à identidade do usuário | Sim: os totais ficam na conta dele |
| Usado para rastreamento | Não |
| Publicidade, análise de produto ou personalização de anúncios | Não |

### Notas para a revisão (App Review Information)

Texto para o campo "Notes", em português. Se a Apple pedir em inglês, traduza mantendo o conteúdo:

> O FitHub conecta clientes a personal trainers e nutricionistas. O cliente pode conectar o Apple Saúde para ver os
> totais do dia (passos, distância, calorias ativas, sono, frequência cardíaca e atividades). O app só lê: não escreve
> nada no Apple Saúde e não lê em segundo plano. Para testar: entre com a conta de demonstração, abra Perfil > Conectar
> app de saúde e toque em Conectar. Os totais aparecem no cartão "Seu dia", na aba Hoje, e no painel Saúde. O
> profissional vinculado só vê esses dados se o cliente ligar o aceite para ele em Perfil > Quem vê seus dados de
> saúde. Os dados não são usados em publicidade nem vendidos ou compartilhados com mais ninguém. Política de
> privacidade: [URL].

Antes de colar, confira os caminhos das telas no build enviado: o cartão "Seu dia" e a tela "Quem vê" já existem, e o
painel Saúde chega com a DEV-0324.

### Trecho para a descrição da loja

> Conecte o Apple Saúde e acompanhe seus passos, sono, calorias ativas, atividades e frequência cardíaca junto com
> seus treinos e sua dieta. Você escolhe, profissional por profissional, quem vê esses dados.

## Google Play: declaração do Health Connect

### O que o app declara

- **`android.permissions`** traz só leituras do Health Connect, as mesmas de `HEALTH_CONNECT_READ_RECORDS`. Nenhuma
  `WRITE_*`, nem `READ_HEALTH_DATA_IN_BACKGROUND`, nem `READ_HEALTH_DATA_HISTORY`.
- A justificativa que o Health Connect abre pelo link "Política de privacidade" do pedido de permissão (a ação
  `ACTION_SHOW_PERMISSIONS_RATIONALE` até o Android 13 e o `ViewPermissionUsageActivity` a partir do 14) abre a tela
  "Seus dados de saúde no FitHub" (DEV-0351): o resumo da seção "O que o app faz com os dados de saúde" e o link para a
  política. O plugin próprio `withHealthConnectRationale` registra as duas entradas; a tela abre sem login.
- O Android mínimo é o 8.0 (API 26), pelo plugin `withHealthConnectMinSdk`.

### Passos no Play Console

1. **Política de privacidade:** a URL em "Conteúdo do app > Política de privacidade".
2. **Declaração de apps de saúde** ("Conteúdo do app > Apps de saúde"): marque as funções de atividade física e
   condicionamento, e sono. O FitHub não é dispositivo médico e não faz diagnóstico.
3. **Declaração das permissões do Health Connect:** o formulário de permissões sensíveis pede, para cada permissão, o
   caso de uso e a justificativa. Use os textos da tabela abaixo. A Google pode pedir um vídeo do fluxo: grave a
   conexão, o pedido de permissão com cada tipo, o link da política no pedido e o painel Saúde.
4. **Segurança dos dados** ("Data safety"):

   | Pergunta | Resposta |
   |---|---|
   | Dados coletados | "Saúde e condicionamento físico": informações de saúde (sono e frequência cardíaca) e de condicionamento físico (passos, distância, calorias ativas e atividades) |
   | Finalidade | Funcionalidade do app |
   | Opcional | Sim: só quem conecta o Health Connect |
   | Compartilhamento | Só com o profissional que o cliente aceita, por ação dele no app. Confira na hora se a definição de "compartilhamento" da Google vigente exclui a transferência iniciada pelo usuário; se não excluir, declare como compartilhado com essa finalidade |
   | Criptografia em trânsito | Sim (HTTPS) |
   | Exclusão a pedido | Sim: exclusão da conta no app, que apaga os dados de saúde na hora |

5. **Política de uso do Health Connect**, que a declaração aceita:
   - o dado só serve à função que o usuário vê;
   - nada de publicidade, venda ou transferência a terceiros fora disso;
   - nada de uso para crédito ou seguro;
   - nenhuma pessoa lê o dado, salvo com o consentimento do usuário, por segurança ou por lei.

   O termo v2 e a política v5 dizem isso. O dado não entra em métricas de produto (ADR-019, item 10).

### Justificativa no app

Resolvida na DEV-0351: as duas entradas abrem a tela com o resumo do uso dos dados e o link da política (README do
app, "Justificativa do Health Connect"). Antes da declaração, confira no build que vai para a loja: a URL da política
configurada (pré-requisito 2) e, no aparelho, o link "Política de privacidade" do pedido de permissão abrindo a tela.
Grave esse passo no vídeo do item 3.

### Justificativa por permissão

Textos para o formulário, em português. "Painel Saúde" é a área Saúde do app; "Seu dia" é o cartão da aba Hoje.

| Permissão | Tipo no Health Connect | Justificativa |
|---|---|---|
| `android.permission.health.READ_STEPS` | Passos (`Steps`) | O FitHub lê o total de passos de cada dia para mostrar ao cliente no cartão "Seu dia" e no painel Saúde e para avisar quando a atividade fica abaixo da média dele. Com o aceite do cliente, o personal e a nutricionista vinculados veem esse total. |
| `android.permission.health.READ_DISTANCE` | Distância (`Distance`) | O FitHub lê a distância total de cada dia para mostrar ao cliente quando ele usa só o celular, sem relógio, e no painel Saúde. Com o aceite do cliente, o personal vinculado vê esse total. |
| `android.permission.health.READ_ACTIVE_CALORIES_BURNED` | Calorias ativas (`ActiveCaloriesBurned`) | O FitHub lê o total de calorias ativas de cada dia para mostrar ao cliente junto com o treino e a dieta. Com o aceite do cliente, o personal e a nutricionista vinculados veem esse total. |
| `android.permission.health.READ_SLEEP` | Sono (`SleepSession`) | O FitHub lê as sessões de sono para calcular a duração de cada noite e o tempo em cada estágio, mostrar ao cliente e avisar quando o sono fica abaixo da média dele. Com o aceite do cliente, o personal e a nutricionista vinculados veem esses totais. |
| `android.permission.health.READ_EXERCISE` | Atividades (`ExerciseSession`) | O FitHub lê as atividades do dia para mostrar ao cliente o tipo, a duração e quantas sessões ele fez, ao lado dos treinos do FitHub. Com o aceite do cliente, o personal vinculado vê esses totais. |
| `android.permission.health.READ_HEART_RATE` | Frequência cardíaca (`HeartRate`) | O FitHub lê a frequência cardíaca para calcular a média, a mínima e a máxima de cada dia e mostrar ao cliente. Com o aceite do cliente, o personal vinculado vê esses totais. A nutricionista não vê. |
| `android.permission.health.READ_RESTING_HEART_RATE` | Frequência cardíaca de repouso (`RestingHeartRate`) | O FitHub lê a frequência cardíaca de repouso de cada dia para mostrar ao cliente e avisar quando ela fica acima da média dele. Com o aceite do cliente, o personal vinculado vê esse total. A nutricionista não vê. |

Todas valem com o mesmo fecho, que pode ir no campo de descrição geral do uso:

> Só leitura, com o app aberto. O FitHub guarda só o total de cada dia por 13 meses, apaga tudo quando o cliente exclui
> a conta e nunca usa esses dados em publicidade, nem os vende ou compartilha com quem o cliente não aceitou.

## Quando este roteiro muda

- Um tipo novo lido do app de saúde, ou qualquer escrita, muda primeiro o ADR-019, o termo (versão nova) e a política,
  e depois a tabela de permissões, o `NSHealthShareUsageDescription` e as duas declarações.
- Mudou quem vê ou o prazo de guarda: o termo, a política e o resumo do início deste roteiro.

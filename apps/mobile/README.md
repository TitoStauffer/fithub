# mobile

App mobile do cliente (DEV-0021): Expo + React Native + TypeScript. Esqueleto: as telas (registro de
série, refeições, avaliações) chegam com as histórias do E1 em diante.

| Peça                                                            | Versão             | Observação                                                                                                          |
| --------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Expo SDK                                                        | 58.0               | React Native 0.88 e React 19.3, nas versões que o SDK fixa                                                          |
| TypeScript                                                      | 6.0                | Mesma linha do app web                                                                                              |
| ESLint + eslint-config-expo                                     | 9.39 / 58.0        | A configuração do Expo ainda usa plugins sem suporte ao ESLint 10; volta para a 10 quando ela suportar              |
| Jest + jest-expo + React Native Testing Library                 | 30.5 / 58.0 / 14.1 | Testes de comportamento; JUnit em `reports/junit.xml` (jest-junit) para a guarda do CI                              |
| expo-auth-session + expo-web-browser + expo-crypto              | 58.0 / 58.1 / 58.0 | Login no navegador do sistema, com Authorization Code + PKCE                                                        |
| expo-secure-store                                               | 58.0               | Refresh token no cofre do sistema (Keychain / Keystore)                                                             |
| expo-font + @expo-google-fonts/plus-jakarta-sans                | 58.0 / 0.4         | A fonte do guia, carregada antes da primeira tela (DEV-0195)                                                        |
| react-native-safe-area-context                                  | 5.11               | Área segura do aparelho (entalhe, ilha e barra de início)                                                           |
| lucide-react-native + react-native-svg                          | 1.72 / 15.16       | Ícones de traço do guia, escolhidos pelo Tito (DEV-0195)                                                            |
| expo-haptics                                                    | 58.0               | Vibração leve no fim do descanso da sessão, aprovada pelo Tito (DEV-0198)                                           |
| expo-image                                                      | 58.0               | GIF animado do exercício no iPhone e no Android, aprovado pelo Tito (DEV-0208)                                      |
| expo-dev-client                                                 | 58.0               | Development build, que carrega os módulos de saúde (DEV-0321)                                                       |
| @kingstinct/react-native-healthkit + react-native-nitro-modules | 16.2 / 0.37        | Leitura do Apple Saúde (HealthKit), aprovada pelo Tito em 08/12/2026 (DEV-0321)                                     |
| react-native-health-connect                                     | 5.2                | Leitura do Health Connect, com o plugin que põe a tela de justificativa; a 6.0 exige o React Native 0.89 (DEV-0321) |

## Comandos

Na raiz do monorepo (Node 24, pnpm do `packageManager`):

```sh
pnpm install
pnpm --filter mobile start       # Expo: abra no Expo Go pelo QR code
pnpm --filter mobile lint        # ESLint (sem avisos)
pnpm --filter mobile typecheck
pnpm --filter mobile test        # Jest; JUnit em reports/junit.xml
```

O CI (job `Apps`) roda lint, typecheck, testes e a guarda de teste pulado. Teste pulado precisa da issue
no nome: `it.skip('motivo DEV-xxxx', ...)`.

## Estrutura

```
index.ts                  registerRootComponent
App.tsx                   tela de entrada sem sessão e área do cliente com sessão
src/features/auth/        sessão, login PKCE, cofre do refresh token e tela de entrada
src/lib/apiFetch.ts       fetch autenticado (Bearer, nova tentativa no 401)
src/features/<area>/      telas e chamadas de API por área, com os testes ao lado
src/ui/                   tema e componentes base no visual do guia (DEV-0195)
```

`features/status` é o exemplo do padrão de tela com dado remoto. Ele consulta o health público do
client-service (`EXPO_PUBLIC_CLIENT_API_URL`, padrão `http://localhost:8082`) e mostra verificando,
disponível ou indisponível, com a ação de tentar de novo. No emulador Android, `localhost` é o próprio
aparelho: aponte a variável para o IP da máquina. A segurança é do backend: o app só exibe o que a API
autoriza.

O workspace nega o script de instalação do `@parcel/watcher`, que vem do Expo e já tem binário
pré-compilado (`allowBuilds` no `pnpm-workspace.yaml`).

## Tema e componentes base (DEV-0195)

O visual segue o [guia de identidade visual](../../docs/00-oficial/identidade-visual.md). Toda cor, espaço, canto e
tamanho vem do pacote `@fithub/design-tokens` pelo papel (`colors.accent`, `space[4]`, `radius.lg`), nunca por
valor solto: o teste `src/ui/tokensOnly.test.ts` reprova cor em hexadecimal ou `rgb` em todo o código do app
(DEV-0210). Para texto em
laranja, use `accentText` (o `accent` dá 4,0:1 sobre a areia).

- **Fonte:** `FontGate` carrega as quatro faces da escala (400, 500, 600 e 700) pelo `expo-font` e segura o app no
  fundo areia até elas chegarem; se falharem, o app abre com a fonte do sistema. O `Text` escolhe a face pelo peso
  da variante, porque o React Native não escolhe a face pelo `fontWeight` numa fonte própria.
- **Componentes** (`src/ui`, importe de `../../ui`; o `BackButton`, de `../../ui/Button`):
    - `Screen`: fundo areia, área segura, título e rolagem. Dentro de uma pilha das abas, o título vai para o
      cabeçalho do navegador. O rodapé de `ScreenFooter` aparece no fim da tela (o "Sair" antes das abas). A tela só
      rola quando o conteúdo passa da altura (DEV-0339): `alwaysBounceVertical={false}` tira o quique da tela curta no
      iPhone, e na pilha o conteúdo não estica até a altura, porque o recuo automático do cabeçalho grande faria a
      tela da altura exata rolar. Lista nova (`FlatList`) segue a mesma regra;
    - `BackButton`: o "Voltar" do fim da tela, que some dentro das abas, onde valem a seta e o gesto do sistema;
    - `Text`, com as variantes da escala (`display`, `title`, `subtitle`, `body`, `bodyStrong`, `secondary`,
      `caption`), a cor pelo papel e `tabular` para número que muda, e `Alert` para erro anunciado;
    - `Button`: `primary` (a ação da tela, uma por tela), `secondary` (o padrão), `destructive` e `quiet` (voltar e
      cancelar), com 44 de altura mínima;
    - `Card`, `ListItem` (linha com seta que abre outra tela), `Badge`, `EmptyState` (convite com ação e
      ilustração opcional, fora do leitor de tela) e `Skeleton` (bloco de carregamento, fora do leitor de tela);
    - `Field` (rótulo, erro ligado ao campo e anel de foco no destaque), `Choices` e `Choice` (pílula de caixa de
      seleção ou de rádio, com a marca além da cor).
- **Ícones:** Lucide, importado ícone por ícone (`lucide-react-native/icons/check`), para o build não levar o
  conjunto inteiro. No Jest, o `moduleNameMapper` aponta para o build CommonJS do pacote.
- **Testes:** o `jest.setup.ts` usa o mock da área segura da própria biblioteca e já carrega o `ScrollView` e o
  `react-native-svg`: sem cache (como no CI), a transformação deles caía no tempo do primeiro teste de cada arquivo.

## Login e sessão (DEV-0028)

O app usa o client `fithub-mobile` do realm `fithub` (`EXPO_PUBLIC_KEYCLOAK_URL`, padrão
`http://localhost:8080`; suba o Keycloak pelo compose de `infra/`). A decisão dos papéis e dos clients
está no ADR-007.

- **Login:** "Entrar" abre o login do Keycloak no navegador do sistema, com Authorization Code + PKCE
  (S256), e volta para o app pelo esquema `fithub://auth` (`scheme` no `app.json`).
- **Criar conta (DEV-0248):** a tela de entrada tem "Entrar" e "Criar conta". "Criar conta" abre o mesmo fluxo
  com `prompt=create`, que leva direto ao cadastro do Keycloak; quem conclui volta ao app já com a sessão. O
  formulário fica no Keycloak, com o tema `fithub` no visual da tela de entrada.
- **Convite que cadastra (DEV-0229):** o link `fithub://convite/<token>` é lido também sem sessão, inclusive com o
  app já aberto na tela de entrada. A tela consulta o convite sem login (`POST /invitations/public-lookup`, só com
  o token) e mostra quem convida e o e-mail do convite; "Criar conta" abre o cadastro com `login_hint`, que
  preenche esse e-mail, e "Já tenho conta · Entrar" abre o login. Convite vencido, usado ou cancelado vira o aviso
  "Este convite não vale mais", e convite não encontrado deixa a tela como sempre. Depois do login ou do cadastro,
  o token vai para a área do cliente, que abre o aceite depois do perfil, e sai da raiz do app, para não voltar
  depois de sair da conta.
- **O que fica guardado:** só o refresh token, no cofre do sistema (`expo-secure-store`). No iOS, ele
  fica no Keychain, restrito a este aparelho e acessível só com ele desbloqueado. No Android, é cifrado
  com uma chave do Keystore do aparelho; a opção de acesso do iOS não tem efeito ali. O access token fica só em memória. Nada de token em
  `AsyncStorage`, log ou mensagem de erro.
- **Reabrir o app:** a sessão é retomada pelo refresh token (escopo `offline_access`). Refresh token
  recusado pelo Keycloak apaga o cofre e leva à tela de entrada. Sem conexão, a sessão guardada é
  mantida e a tela oferece "Tentar de novo".
- **Sair:** apaga o cofre e revoga a sessão no Keycloak pelo refresh token, sem abrir o navegador. Sem token em
  memória (retomando a sessão ou com o Keycloak fora do ar), revoga o que estava no cofre (DEV-0148).
- **Entrar durante a retomada:** o login novo vale; a renovação pendente da sessão anterior é descartada e o refresh
  token que ela gerar é revogado (DEV-0148).
- **Chamar uma API:** use `apiFetch` de `useSession()`. Ele manda o Bearer token, renova num 401 e só
  aceita os endereços de `apiBases()` (`features/auth/authConfig.ts`), com o caminho: em produção, as APIs dividem a
  origem com o Keycloak e os buckets, e o token não vai para eles (DEV-0178).
- **Testes:** `createSession` recebe um `AuthGateway` e um `TokenStore`; os testes usam os falsos de
  `features/auth/fakes.ts`. Nenhum teste fala com o Keycloak nem com o cofre real.
- **Rodar no aparelho:** o esquema `fithub://` e o cofre exigem um build de desenvolvimento
  (`expo run:android` ou `expo run:ios`; roteiro em "Development build e app de saúde"); o Expo Go não registra o
  esquema do app.

## Navegação por abas (DEV-0196)

`features/profile/ClientTabs.tsx` monta as abas embaixo (React Navigation 7: `bottom-tabs` e `native-stack`, com o
`react-native-screens`). Cada aba tem a própria pilha, com o cabeçalho nativo: no iPhone, o título grande que encolhe
ao rolar, e o voltar pela seta e pelo gesto do sistema.

No Treino (DEV-0249), as seções ficam em abas no topo (`ui/SectionTabs.tsx`), no lugar do menu. Cada seção é a mesma
tela de antes; as abas entram no topo dela pelo contexto `ScreenTop` do `Screen`, na mesma rolagem, e o cabeçalho fica
"Treino". Abre em Hoje e lembra a última seção enquanto a sessão estiver aberta. Os atalhos de outras abas (Hoje,
Evolução) abrem a seção pedida. O leitor de tela anuncia cada seção como aba, com o estado de selecionada.

| Aba      | Pilha                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Hoje     | Saudação, resumo do treino (DEV-0251), aviso de serviço, atalhos de treino e refeições e "Seu dia" (DEV-0323)                               |
| Treino   | Abas no topo (DEV-0249): Hoje (e a sessão), Minha ficha, Histórico (e o treino aberto) e Recordes                                           |
| Dieta    | Refeições de hoje e o registro da refeição                                                                                                  |
| Evolução | Abas no topo (DEV-0250): Treino, Dieta e Corpo, cada uma com o seu período; avaliação e fotos no Corpo; Saúde (DEV-0324), atrás da variável |
| Perfil   | Menu: editar perfil, perfil de saúde, vínculos, aceitar convite, baixar meus dados, excluir conta e "Sair"                                  |

- O link de convite abre o aceite na aba Perfil. Se chegar antes do cadastro do perfil, abre depois dele.
- O treino de hoje e as refeições de hoje remontam quando voltam a ficar visíveis, para reler a API depois da sessão,
  da ficha nova ou do registro.
- Nos testes, o título das telas fica no cabeçalho nativo (a propriedade `title`), e a aba se aperta pelo nome que o
  leitor de tela anuncia: "Perfil, aba 5 de 5".

## Perfil, saúde, convite e vínculos (DEV-0041, DEV-0042)

- **Depois do login:** sem perfil, o app abre o cadastro, antes das abas, com o "Sair" no fim; com perfil, abre nas
  abas (DEV-0196), em Hoje, que mostra o nome e a idade calculada pela API. Editar o perfil, o perfil de saúde, aceitar
  convite e os vínculos ficam no Perfil.
- **Formulários:** a validação espelha a do client-service (`features/profile/profileForm.ts`). Erro da API vai
  para o campo; campo que a tela não mostra vai para o aviso geral. Um envio por vez. Sem conexão
  (`OfflineError`), o app avisa e mantém o que foi digitado.
- **Saúde:** fica só no estado da tela aberta; nunca vai para o cofre, `AsyncStorage` ou log.
- **Termo do perfil de saúde (DEV-0179):** enquanto a conta não aceitou a versão vigente
  (`GET /clients/me/health/terms`), a tela mostra o texto e uma caixa desmarcada, e só envia com ela marcada,
  mandando `consent` e `termsVersion` junto com a saúde.
- **Convite:** o link `fithub://convite/<token>` abre a tela de aceite (React Native `Linking`); também dá para
  digitar o código do convite ou o código pessoal do profissional. A tela mostra o que será compartilhado e a
  versão do termo, e só aceita com a confirmação marcada. Recusar não chama a API.
- **Vínculos:** lista ativos e encerrados; encerrar pede confirmação na própria tela.
- **Selo "Registro conferido" (DEV-0268):** quando o FitHub conferiu o registro do profissional no conselho
  (`professionalRegistrationVerified`), a tela de aceite mostra o selo com "O FitHub conferiu o registro no
  conselho." e a lista de vínculos mostra o selo ao lado do profissional. Sem conferência, ou com o registro
  recusado, nada aparece.
- **Histórico de treinos no aceite (DEV-0228):** no convite de personal, a tela pergunta se ele vê os treinos e os
  recordes de antes do vínculo ("Compartilhar meu histórico" ou "Só a partir de hoje"). Nenhuma opção vem marcada,
  e o Aceitar só libera com a escolha e a confirmação. No convite de nutricionista, a pergunta não aparece.

## Plano do cliente (DEV-0237)

- O `PlanProvider` lê `GET /clients/me/entitlement` uma vez ao abrir as abas. O Perfil mostra o cartão "Seu plano"
  com o plano em texto (grátis, Plus pelo acompanhamento, nos 30 dias depois dele ou pela assinatura), até quando e
  o que o Plus libera (PRD 9.2). O último dia do Plus fora do vínculo é o anterior ao instante em que ele acaba, no
  calendário de São Paulo.
- No grátis, cada recurso travado que o app tem mostra "Disponível no Plus" no lugar da ação: a avaliação online
  registra só o peso, sem medidas nem fotos, e os recordes não têm o "Lançar recorde". Enquanto o plano não chega,
  ou se a leitura falha, nada é travado pela tela: a API continua recusando o que é do Plus, com a explicação dela.
- **Sem preço nem link de pagamento em lugar nenhum do app:** o Plus é vendido só pela web, pelas regras das lojas.

## Ícone alternativo do Plus (DEV-0349)

- **No Perfil, logo depois do tema:** quem tem o Plus escolhe o ícone do app entre "Principal", "Escuro" e "Preto e
  branco" (as variantes da pasta `docs/00-oficial/marca/`), e a troca vale sem reinstalar. No grátis, o cartão
  "Disponível no Plus" diz o que a opção faz, sem preço nem link. Sem a leitura do plano, a escolha não aparece: o ícone
  não passa pela API, então só o Plus confirmado libera.
- **Ao perder o Plus:** o `AppIconReset`, dentro do `PlanProvider`, volta o ícone para a principal assim que o plano
  grátis chega, na abertura seguinte do app, sem precisar abrir o Perfil. Com a principal em uso, não pede nada (o
  iPhone mostraria o aviso do sistema a cada abertura), e sem a leitura do plano o ícone fica.
- **Módulo nativo:** o [`expo-alternate-app-icons`](https://github.com/pchalupa/expo-alternate-app-icons)
  ([ADR-020](../../docs/00-oficial/adr/ADR-020-icone-alternativo-do-app.md)), com o config plugin no `app.json` (ícones
  `Dark` e `Mono`: PNG de 1024 do iPhone e, no Android, a frente do ícone adaptativo, a cor de fundo e a versão
  monocromática). A tela fala só com a `AppIconPlatform` (`features/plan/appIcon.ts`), que carrega o módulo por
  `require` no uso: no Expo Go, no Jest, num build anterior ao da DEV-0349 e no aparelho sem suporte, a escolha some.
- **iPhone:** o sistema mostra o próprio aviso de que o ícone mudou; o app não consegue escondê-lo.
- **Android:** cada ícone é um `activity-alias` da `MainActivity`, e a troca liga um e desliga os outros. Alguns
  launchers fecham o app na troca, e o atalho fixado na tela inicial pode sumir e precisar ser adicionado de novo pela
  lista de apps; o Perfil avisa isso no Android. O link `fithub://` continua na `MainActivity`, que nunca é desligada.
- **Para ver no aparelho:** gere um build novo (`eas build --profile development`, roteiro abaixo); o ícone novo não
  chega por atualização do JavaScript.

## Avaliação online e fotos (DEV-0050)

- **Passo a passo:** peso e sexo para as fórmulas, depois uma tela por circunferência com a instrução de como medir
  (`features/assessments/onlineSteps.ts`). Pescoço, cintura e quadril vêm antes porque alimentam a estimativa da
  Marinha. Qualquer medida pode ser pulada; se faltar uma que a fórmula usa, a revisão avisa que o % estimado não
  será calculado. A validação espelha a do client-service (10 a 300 cm, peso de 20 a 400 kg).
- **Resultado:** o % estimado aparece marcado como online (fórmula da Marinha), ou o motivo de não ter saído.
- **Fotos:** frente, lado e costas, pela câmera (`expo-image-picker`). Cada foto vai direto para a URL pré-assinada
  do client-service, sem o token da sessão, e é confirmada na API. O arquivo é apagado do aparelho
  (`expo-file-system`) logo depois da tentativa, com ou sem sucesso.
- **Sem conexão:** o envio da avaliação avisa e mantém tudo o que foi preenchido; a foto é descartada e a tela pede
  para tirar de novo. Medidas ficam só no estado da tela, nunca no cofre, `AsyncStorage` ou log.

## Comparativo de fotos (DEV-0051)

- "Comparar fotos", na aba Evolução: o cliente escolhe duas datas e a pose e vê as próprias fotos lado a lado. A URL de
  cada foto é pedida na hora de mostrar e pedida de novo uma vez se a imagem não carregar (URL vencida).

## Treino de hoje (DEV-0070)

- "Treino de hoje", na aba Treino (e no atalho da aba Hoje): cada ficha ativa (a do personal e, se houver, a própria) com o próximo treino da
  sequência e cada exercício com séries e repetições (ou a faixa), carga sugerida, descanso, técnica, observação e
  alternativas. O exercício importado mostra o crédito (fonte, licença e autor).
- **Mídia do exercício** (DEV-0208, ADR-018): o GIF do catálogo aparece ao lado do nome na lista e no tamanho dele
  (180×180, nunca esticado) na sessão, com "© Gym visual" junto. O endereço é a origem do training-service mais o
  caminho `/fithub-exercise-media/<uuid>.gif`; sem a borda (só o serviço em `localhost:8083`), o GIF não carrega.
  Sem GIF, o lugar fica com o ícone do grupo muscular no destaque suave. O link de vídeo do personal continua como
  "ver vídeo", abrindo fora do app.
- Ficha vencida mostra o aviso e continua disponível; sem ficha, a tela convida a pedir ao personal.
- "Começar treino" inicia a sessão com um id gerado no aparelho (`expo-crypto`), então o toque duplo não abre duas;
  com sessão aberta, a ficha mostra "Continuar treino". O registro das séries é a DEV-0071.
- O app fala com o training-service em `EXPO_PUBLIC_TRAINING_API_URL` (padrão `http://localhost:8083`), que passa a
  receber o token junto com o client-service.
- Sem conexão, a tela avisa e mantém o que já estava carregado.

## Registro por série (DEV-0071)

- No topo, a lista dos exercícios com o estado de cada um (DEV-0252): "Feito" (check e nome riscado), "Agora" (cartão
  com borda no destaque) e "A fazer" (círculo vazio), sempre com a etiqueta escrita e o rótulo para o leitor de tela
  ("Remada curvada, agora, série 2 de 4"). Tocar num exercício leva até ele.
- "Começar" ou "Continuar treino" abre o registro: cada série vem preenchida com o último treino do exercício (a mesma
  série, ou a última feita) ou, sem ele, com o prescrito (na faixa 8–12, o mínimo; sem carga sugerida, 0). "Confirmar"
  grava com um toque; os campos permitem ajustar antes.
- O id da série nasce no aparelho no primeiro toque e vale para o toque duplo e os reenvios: nunca duplica.
- "Trocar por" uma alternativa prevista muda o exercício das próximas séries do item, preenchidas com o último treino
  da alternativa; a série grava o exercício feito.
- Comentário (até 500 caracteres) e sensação de 1 a 5 antes de "Finalizar treino", que avança a sequência e volta ao
  treino de hoje já com o próximo.
- No mesmo dia, a série registrada pode ser corrigida ou apagada; no dia seguinte, a tela avisa e não deixa registrar.
- Sem conexão, avisa e mantém o que foi digitado (sem modo offline no MVP, PRD §14).

## Histórico e recordes (DEV-0072, DEV-0253)

- "Histórico de treinos": os treinos finalizados, do mais novo para o mais antigo, agrupados por mês, com treino,
  data, ficha, séries e sensação, e "Carregar mais" de 20 em 20. O detalhe mostra cada exercício com as séries (e a
  alternativa usada), o comentário e a sensação.
    - "Buscar exercício" (a partir de 2 letras) e as pílulas de divisão filtram na API (`exercise` e `division`,
      DEV-0282), que pagina o resultado. As divisões já vistas viram pílulas; trocado o filtro, a lista anterior some
      até a nova chegar.
- "Recordes": um cartão por exercício, com a maior carga e o 1RM estimado em destaque e as duas marcas anteriores
  resumidas (`previousMaxLoads`). Tocar no cartão abre o histórico do exercício: cada marca com a data e a origem
  (registrada no treino ou lançada à mão). "Buscar exercício" filtra os cartões no aparelho, sem acento nem
  maiúscula, porque a resposta já vem com um item por exercício.
    - "Lançar recorde" busca o exercício no catálogo e pede carga, repetições e data (dd/mm/aaaa, hoje por padrão); o
      erro de campo da API aparece no campo, e o digitado fica.

## Minha ficha (DEV-0073)

- "Minha ficha", nas abas do Treino, ou "Montar minha ficha" no treino de hoje sem ficha: o aluno monta a ficha própria (DEV-0069)
  com nome, início, validade e até 7 treinos, cada um com exercícios do catálogo (busca pelo nome), séries, repetições
  ou faixa, carga e descanso. Sem técnica nem alternativas no app (a API aceita).
- A validação espelha a da API e o erro aparece no campo do item, inclusive o que a API devolver.
- "Salvar ficha" grava o rascunho; "Publicar" exige exercício em cada treino, pede confirmação e a ficha passa a
  aparecer no treino de hoje. Na ficha publicada, a tela avisa que salvar gera a versão seguinte.
- Com personal ativo e o acompanhamento em dia (pelos vínculos do client-service), "Minha ficha" fica só para consulta
  (DEV-0256): o aviso diz que a ficha do personal é a que vale e que a edição volta quando o vínculo terminar, e os
  treinos aparecem com a prescrição, sem campos nem botões de salvar e publicar.

## Refeições de hoje (DEV-0089)

- "Refeições de hoje", na aba Dieta (e no atalho da aba Hoje), mostra o plano alimentar publicado (`GET /me/meal-plan/today`, DEV-0087):
    - cada refeição na ordem, com o horário e a observação;
    - os alimentos com a quantidade ou a medida caseira (ex.: "2 Concha (50 g)");
    - as alternativas, com a diferença de macros para o principal;
    - os macros da refeição e do dia;
    - o registro de hoje de cada refeição (comi tudo, parcial, não comi ou ainda não registrada).
- Sem plano publicado, a tela avisa. Sem conexão, avisa e deixa tentar de novo.
- O app fala com o nutrition-service em `EXPO_PUBLIC_NUTRITION_API_URL` (padrão `http://localhost:8084`), que passa a
  receber o token junto com o client-service e o training-service.

## Registrar refeição (DEV-0090)

- Em "Refeições de hoje", cada refeição tem "Registrar refeição" (ou "Corrigir registro", quando já tem registro hoje):
    - como foi: comi tudo, parcial ou não comi (DEV-0255); sem marcar nada, a refeição fica "sem registro" e não conta
      na aderência;
    - em cada alimento com alternativa, o que foi comido (o principal ou uma alternativa); a refeição não comida vai sem
      alternativa;
    - na parcial (DEV-0255), cada alimento vem com a quantidade prescrita (do principal ou da alternativa escolhida) e a
      pessoa ajusta só o que mudou, digitando ou pelos atalhos ¼, ½, ¾ e Tudo. Vão para a API só os alimentos que
      mudaram, de 0 até a prescrita; a tela mostra quanto da refeição foi comido, que é o que conta na aderência e no
      consumido estimado;
    - o desvio em texto (até 500 caracteres) e a foto do prato pela câmera ou pela galeria.
- O id do registro vem do aparelho (`expo-crypto`) e é reaproveitado: o reenvio sem conexão e a correção do mesmo dia
  não duplicam. Depois do dia, o 409 da API aparece como aviso.
- A foto vai direto à URL pré-assinada, sem o token. A foto tirada pela câmera é apagada do aparelho depois do envio; a
  da galeria é da pessoa e fica.

## Minha evolução (DEV-0096)

- "Minha evolução", na aba Evolução, mostra no período de 4, 8 ou 12 semanas até hoje:
    - **treino:** a aderência (feitos contra esperados) e, do exercício escolhido entre os que têm treino no período,
      a maior carga e o volume de cada treino, com o atalho "Ver recordes". O exercício se escolhe numa folha com busca pelo nome (sem acento nem maiúscula),
      com os mais treinados primeiro (DEV-0254); o mais treinado vem escolhido;
    - **dieta:** a aderência (refeições feitas contra prescritas; a parcial vale a proporção comida, ou meia quando foi
      registrada sem as quantidades);
    - **corpo**, de todo o histórico: o primeiro valor, o último e a variação do peso, de cada circunferência e do
      % de gordura de cada método, sem comparar métodos entre si (BR-12).
- Sem ficha, sem plano ou sem avaliação, o bloco diz o que falta. O erro de um bloco não derruba os outros, e
  "Tentar de novo" recarrega.

## Excluir minha conta (DEV-0164)

- No fim do Perfil, **Excluir minha conta** abre a explicação do [ADR-012](../../docs/00-oficial/adr/ADR-012-retencao-e-exclusao.md):
  o que é apagado de vez, que não há volta e que as fichas e os planos dos profissionais ficam sem identificar o
  cliente. Avisa também que, na conta que também é de profissional, o login fica, e que o registro de leituras da
  saúde fica 6 meses.
- O botão só habilita depois que o cliente digita **EXCLUIR** (sem diferenciar maiúsculas nem espaços nas pontas).
- Chama `DELETE /clients/me` (DEV-0105). Com sucesso, encerra a sessão (`signOut`: apaga a local e tenta revogar
  no Keycloak, sem falhar se o login já saiu). Com erro, mostra a mensagem e deixa tentar de novo.

## Baixar meus dados (DEV-0168)

- No fim do Perfil, **Baixar meus dados** chama, ao mesmo tempo, a exportação do client-service (`/clients/me/export`),
  do training, do nutrition e do health (`/me/export`; o health desde a DEV-0337) e a do Plus no account-service
  (`/clients/me/plus/export`, desde a DEV-0306: período pago, checkouts, assinaturas e cobranças, com os estornos) e
  junta as cinco num JSON legível, com a data em que foi gerado. O account-service fica em `EXPO_PUBLIC_ACCOUNT_API_URL`
  (padrão `http://localhost:8081`, ou `/api/account` na borda) e entra entre os endereços que recebem o token.
- O arquivo sai pelo compartilhamento do sistema (`Share` do React Native, sem dependência nova).
- Se uma parte falhar, a tela diz qual faltou e não entrega nada: nunca um arquivo incompleto como se estivesse
  completo.
- A tela avisa que as fotos vêm por link de 5 minutos.
- A confirmação "Pronto" só aparece quando a pessoa de fato compartilha; fechar a folha sem escolher nada (iOS) não
  conta como entrega.

## Áreas em construção (DEV-0339)

Área que ainda não está pronta só aparece no desenvolvimento e no beta, atrás de
`EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES` (`src/lib/previewFeatures.ts`):

| Valor          | Resultado                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------ |
| sem a variável | segue o modo: ligada no `pnpm --filter mobile start` (desenvolvimento), desligada no build |
| `true`         | ligada: use no build do beta                                                               |
| `false`        | desligada: para ver no desenvolvimento o app como ele vai para a loja                      |

- **Nunca vai para a revisão das lojas.** O build enviado à App Store ou à Google Play (e ao TestFlight externo, que
  também passa pela revisão da Apple) é feito sem a variável ou com `false`. A Apple recusa app com função incompleta
  ou "em construção" (regra 2.1 das diretrizes da App Store).
- **Painel "Saúde"** (DEV-0324): a quarta seção da Evolução, depois de Corpo, só com a variável ligada (detalhes em
  "Painel Saúde na Evolução"). O aviso "Saúde, Em construção" que ficava no Perfil (DEV-0339) saiu com ele.
- **Quem vê seus dados de saúde** (DEV-0337), no Perfil e no "Escolher quem vê" do bloco "Quem vê" do painel, pela rota
  `HealthConsents` da pilha do Perfil. Fica atrás da variável enquanto o termo é o rascunho v1, ainda sem a revisão
  jurídica.
- **Conectar app de saúde** (DEV-0321), também no Perfil: pede a leitura ao Apple Saúde ou ao Health Connect, e a
  sincronização (DEV-0322). Fica atrás da variável até o painel de saúde (DEV-0324) e o termo revisado; com ela
  desligada, o app também não sincroniza.
- **Cartão "Seu dia"** (DEV-0323), no Hoje, também atrás da variável: com ela desligada, o cartão nem consulta o app de
  saúde.

## Quem vê seus dados de saúde (DEV-0337)

- Um cartão por profissional com vínculo ativo, com o estado do aceite do health-service
  (`GET /me/health/consents`, em `EXPO_PUBLIC_HEALTH_API_URL`, padrão `http://localhost:8085`, ou `/api/health` na
  borda) e o nome e o tipo do `GET /links` do client-service, juntados pelo `linkId`. Sem a lista de vínculos, a tela
  abre assim mesmo, com o tipo no lugar do nome.
- **Compartilhar** abre o termo vigente (texto e versão, do próprio GET) com a caixa "Li e aceito o termo de
  compartilhamento dos dados de saúde com X" desmarcada, e só envia `granted: true` com a versão mostrada pelo
  "Aceitar e compartilhar", que fica desabilitado sem a caixa marcada. **Parar de compartilhar** envia `granted: false` direto, sem termo, e
  não encerra o vínculo.
- O 409 de termo desatualizado mostra o aviso da API e relê a tela, com o texto novo no lugar do antigo e a caixa
  desmarcada de novo.
- O health-service passa a receber o token junto com os outros serviços.

## Development build e app de saúde (DEV-0321)

O Expo Go não carrega os módulos nativos de saúde. Para ler o Apple Saúde ou o Health Connect, o app roda num
development build (`expo-dev-client`), que é o próprio FitHub com o menu de desenvolvimento e o Metro. O resto do app
continua abrindo no Expo Go: ali, a tela "Conectar app de saúde" mostra "Indisponível no aparelho".

### O que foi configurado

- **`eas.json`**, com três perfis. `development` é o build com o `expo-dev-client` (APK no Android). `preview` é o beta
  interno, e `production` é o das lojas. Os dois primeiros ligam as áreas em construção, e `production` as desliga.
  O identificador do app (`bundleIdentifier` e `package`), a URL de produção e o número de build são da DEV-0112.
- **iOS, distância:** o HealthKit separa a distância a pé (`DistanceWalkingRunning`) da de bicicleta
  (`DistanceCycling`), e o app pede as duas (DEV-0322) e as soma, porque a `Distance` do Health Connect já traz as duas.
  Sem a de bicicleta, quem pedala teria a distância só no Android. O `app.json` não lista os tipos do HealthKit (o
  pedido vai em `HEALTHKIT_READ_TYPES`), e o texto da permissão já diz "distância". Quem conectou antes da DEV-0322
  aparece como "Não conectado" até tocar em "Conectar" de novo, que pede só o tipo novo.
- **iOS:** o plugin do `@kingstinct/react-native-healthkit` põe a permissão do HealthKit e o
  `NSHealthShareUsageDescription` em português. Ele não põe o texto de escrita (`NSHealthUpdateUsageDescription: false`),
  porque o FitHub só lê, nem a entrega em segundo plano (`background: false`), que o ADR-019 recusou.
- **Android:** `android.permissions` traz só as leituras do Health Connect (`READ_STEPS`, `READ_DISTANCE`,
  `READ_ACTIVE_CALORIES_BURNED`, `READ_SLEEP`, `READ_EXERCISE`, `READ_HEART_RATE` e `READ_RESTING_HEART_RATE`). A
  justificativa que o Health Connect exige (o filtro `ACTION_SHOW_PERMISSIONS_RATIONALE` até o Android 13 e o
  `ViewPermissionUsageActivity` a partir do 14) abre a tela "Seus dados de saúde no FitHub" (DEV-0351, seção abaixo).
- **Android 8.0:** o Health Connect exige a API 26, e o React Native parte da 24. O plugin próprio
  `plugins/withHealthConnectMinSdk.js` sobe o `android.minSdkVersion` para 26, sem descer um valor maior.
- **`expo-health-connect` fora:** o pacote foi incorporado ao `react-native-health-connect` desde a v4. Os dois juntos
  quebram o build Android com a mesma classe nativa duas vezes.

Para conferir a configuração nativa sem gerar `ios/` nem `android/`:

```sh
cd apps/mobile
npx expo config --type introspect
```

### Justificativa do Health Connect (DEV-0351)

O Google Play exige que o link "Política de privacidade" do pedido de permissão do Health Connect, e as permissões do
app nos ajustes dele, mostrem a política de privacidade. O plugin do `react-native-health-connect` liga essas entradas
à MainActivity, que sozinha só abriria a tela principal: o React Native não repassa ao JavaScript uma entrada sem link.

- **`plugins/withHealthConnectRationale.js`** aplica o plugin do pacote por dentro (por isso o `app.json` não lista o
  `react-native-health-connect`) e move as duas entradas para a `HealthConnectRationaleActivity`, gerada no prebuild,
  que só reabre o app no link `fithub://health-connect/rationale` e se fecha. O alias do Android 14 continua protegido
  pela permissão `START_VIEW_PERMISSION_USAGE`, que só o sistema tem.
- **A tela** (`features/health/HealthRationaleScreen.tsx`) abre por cima do app, com ou sem login, sem ler a API: o que
  é lido, que é só leitura com o app aberto, quem vê, a guarda de 13 meses, a exclusão com a conta, o que nunca é feito
  com os dados e o "Ler a política de privacidade". "Voltar ao FitHub" (ou o voltar do Android) fecha e deixa a pessoa
  onde estava.
- **A URL da política** vem de `EXPO_PUBLIC_FITHUB_PRIVACY_POLICY_URL` (`src/lib/privacyPolicy.ts`, só `https://`), a
  página `/privacidade/` da landing. Sem ela, a tela mostra só o resumo. Antes do envio às lojas, ela entra no `env`
  dos perfis do `eas.json` (pré-requisito 2 do [roteiro](../../docs/00-oficial/lojas/dados-de-saude.md)).

Para conferir no development build Android (`<pacote>` é o `package` do app):

```sh
# até o Android 13 (e também no 14+): a ação da justificativa
adb shell am start -a androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE -p <pacote>
# a activity gerada, direto
adb shell am start -n <pacote>/.HealthConnectRationaleActivity
# o link que ela abre
adb shell am start -a android.intent.action.VIEW -d fithub://health-connect/rationale <pacote>
# o manifesto instalado: a ação na HealthConnectRationaleActivity e o alias apontando para ela
adb shell dumpsys package <pacote> | grep -i -A3 "RATIONALE\|VIEW_PERMISSION_USAGE"
```

O alias do Android 14 exige a permissão do sistema e não abre pelo `adb`: no aparelho, abra Ajustes > Health Connect >
Permissões de apps > FitHub e toque no link da política, e, no app, Perfil > Conectar app de saúde > Conectar, e toque
em "Política de privacidade" no pedido.

### Gerar e instalar no emulador Android

Pré-requisitos: Android Studio com um emulador da API 34 ou mais nova e o Health Connect instalado nele. Ele já vem no
Android 14; no 13 ou antes, instale pela Play Store do emulador.

```sh
cd apps/mobile
npx expo run:android      # gera android/ (fora do git), compila, instala no emulador e abre o Metro
```

Sem o Android Studio na máquina, use o build na nuvem, pelo plano grátis do EAS. O primeiro `eas build` liga o app
a um projeto do EAS (grava o `extra.eas.projectId` no `app.json`) e, enquanto a DEV-0112 não fixar o identificador do
app, pergunta o `package` e o `bundleIdentifier`:

```sh
npx eas-cli login
npx eas-cli build --profile development --platform android
# instale o APK pelo link ou pelo QR code do fim do build, e depois:
pnpm --filter mobile start --dev-client
```

No app, abra Perfil > Conectar app de saúde > Conectar ao Health Connect, escolha o que liberar e volte. Para testar o
estado negado, recuse duas vezes: o Android para de mostrar o pedido, e a tela leva aos ajustes do Health Connect.

### Gerar e instalar no iPhone (quando houver a conta Apple)

O build instalado no iPhone precisa da conta Apple Developer (DEV-0112). Com a conta:

```sh
cd apps/mobile
npx eas-cli login
npx eas-cli device:create        # registra o iPhone pelo link aberto nele
npx eas-cli build --profile development --platform ios
# instale pelo link do fim do build, e depois:
pnpm --filter mobile start --dev-client
```

Num Mac com o Xcode, `npx expo run:ios --device` gera `ios/` (fora do git) e instala direto no iPhone ligado por cabo.

### A tela "Conectar app de saúde"

- Explica o que é lido (passos, distância, calorias ativas, sono, atividades e frequência cardíaca, com a de repouso),
  que é só leitura, e quem vê, com o "Escolher quem vê" para os aceites da DEV-0337.
- Mostra o estado: conectado, não conectado (com o pedido), permissão negada (com "Abrir ajustes") ou indisponível no
  aparelho. Ao voltar dos ajustes, relê o estado. Um pedido por vez.
- **iPhone:** o HealthKit não conta se a leitura foi negada (privacidade da Apple). Depois do pedido, a tela mostra
  conectado, sem afirmar permissão ("O FitHub já pediu a leitura do Apple Saúde…"), e oferece os ajustes para conferir.
  A plataforma diz isso em `reportsDenial`. O estado "negado" só aparece no Android.
- O acesso ao módulo nativo fica em `features/health/healthPlatform.ts`, numa interface pequena (`HealthPlatform`): o
  módulo é carregado só na hora do uso, e qualquer falha vira "indisponível". Os testes injetam uma plataforma falsa
  (`healthPlatform` da `ClientArea`).
- **Conectado**, a tela mostra a sincronização: "Sincronizado há N min" (ou "Ainda não sincronizado."), o erro em
  linguagem simples e o "Atualizar", desabilitado com uma sincronização em andamento.

## Sincronização dos dados de saúde (DEV-0322)

O app lê o Apple Saúde ou o Health Connect, soma por dia e envia ao health-service em `PUT /me/health/days`
(`syncMyHealthDays`, lotes de até 31 dias). Nunca em segundo plano (ADR-019, item 4).

- **Quando:** ao abrir a área do cliente (com o perfil) e a cada volta ao app, no máximo uma vez a cada 15 minutos
  (`HealthSyncProvider`); pelo "Atualizar" e logo depois de conectar, na hora. Só com a conexão feita; sem ela, nada é
  lido e não conta como tentativa. Uma sincronização por vez.
- **Quanto:** a primeira (sem marco) lê os últimos 30 dias; as seguintes, os últimos 7, para refletir exclusões feitas
  no app de saúde. Sem envio há mais de 7 dias, a leitura volta até o dia do último envio, até 30. A leitura começa
  na véspera do primeiro dia, para a noite que termina nele, e só os dias da janela vão.
- **Falha não perde nada:** o marco do último envio bem-sucedido só anda com todos os lotes aceitos, e a próxima
  leitura volta até ele. O intervalo de 15 minutos vale também depois de uma falha (contado da tentativa).
- **Leitura vazia não anda o marco:** se a leitura não traz nenhum dia, nada é enviado e o marco fica onde estava. No
  iPhone, o HealthKit não conta a recusa e a leitura sem permissão vem vazia, sem erro: assim, a próxima leitura ainda
  volta aos 30 dias (ou ao último envio) quando a pessoa liberar o acesso.
- **Marco:** só o instante do último envio, no `expo-secure-store`, numa chave por conta
  (`fithub.health.synced-at.<sub do token>`): outra conta no mesmo aparelho começa pelos 30 dias. Nenhum dado de
  saúde fica no aparelho fora do app de saúde.
- **Estado:** `useHealthSync()` dá o último envio, o erro e o "Atualizar" para a tela "Conectar app de saúde" e para o
  cartão "Seu dia" (DEV-0323).

### Cartão "Seu dia" no Hoje (DEV-0323)

`features/health/HealthDayCard.tsx`, no esboço aprovado pelo Tito em 08/12/2026: logo depois do treino e antes das
refeições. Lê `GET /me/health/summary?period=week` (`fetchMyHealthWeek`) e mostra o último dia, que a API garante ser
hoje em São Paulo.

- **Cabeçalho numa linha:** "Seu dia" à esquerda; à direita, há quanto tempo foi o último envio ("há 5 min", "agora",
  "atualizando…", "não sincronizado") e o "Atualizar" como ícone (Lucide `refresh-cw`, nome "Atualizar" para o leitor
  de tela), desabilitado e esmaecido durante a sincronização. O erro da sincronização aparece logo abaixo, em
  `role="alert"`.
- **Com relógio:** grade 2×2 com passos, sono, calorias ativas e "FC repouso", cada número com o nome por extenso para o
  leitor de tela ("Frequência cardíaca de repouso, 58 batimentos por minuto"). A distância fica fora.
- **Só o celular** (sem sono e sem FC de repouso no dia): a grade vira passos e distância, com "Sem relógio? Passos e
  distância vêm só do celular; sono e coração aparecem quando houver dados.". A métrica sem dado sai do cartão, sem zero
  nem traço; sem nenhum dado hoje, "Ainda sem dados de hoje.".
- **Avisos** (DEV-0320): logo abaixo da grade, cada um em texto simples no destaque suave, para o próprio cliente ("Você
  dormiu menos que o normal…"). Só vêm no Plus; no grátis, `alerts` vem vazio. Tipo desconhecido fica de fora, e o
  valor ausente vira traço.
- **Sincronização:** o resumo não é lido durante uma sincronização e é relido quando ela termina; a leitura que começou
  antes dela e chega depois é descartada.
- **Sem conexão** (não conectado ou permissão negada): só um convite discreto, "Conectar app de saúde", que abre a tela
  de conexão no Perfil. No aparelho sem app de saúde (e no Expo Go), o cartão não aparece.
- **Erro** do resumo: a mensagem em `role="alert"` e o "Tentar de novo".

### Regras da soma por dia (`features/health/healthDays.ts`)

O dia é o do calendário do aparelho (o fuso dele). Cada valor sai dentro das regras do `HealthDayRules`, porque um dia
inválido recusa o lote inteiro.

| Métrica                            | De onde vem                                                                                                                                                                                        | Regra                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passos, distância, calorias ativas | o total por dia que o próprio app de saúde agrega (`queryStatisticsCollectionForQuantity` no HealthKit, `aggregateGroupByPeriod` no Health Connect), sem a duplicidade entre o celular e o relógio | arredondados; passos até 200 mil; no iPhone, a distância a pé e a de bicicleta se somam; valor negativo fica de fora                                                                                                                                                                                                                                                                     |
| Frequência cardíaca                | média, mínima e máxima do dia, e a média da de repouso, também agregadas pelo app de saúde                                                                                                         | arredondadas; valor fora de 20 a 250 fica de fora, e o resto do dia vai                                                                                                                                                                                                                                                                                                                  |
| Sono                               | os trechos de sono (estágios do HealthKit; sessões e estágios do Health Connect)                                                                                                                   | trechos com até 1 h de intervalo são a mesma sessão; **a sessão inteira vai para o dia em que a pessoa acorda** (o fim dela), mesmo começando antes da meia-noite; o total é a união dos trechos dormindo (o relógio e o celular na mesma noite não contam duas vezes); cada estágio (leve, profundo, REM, acordado) só aparece se veio; "na cama" e "fora da cama" não contam; até 24 h |
| Atividades                         | as sessões de exercício                                                                                                                                                                            | no dia em que começaram; por tipo, a duração somada (a ativa, quando o HealthKit a informa) e quantas sessões; até 24 h                                                                                                                                                                                                                                                                  |

- **Dia sem dado não vai**, e métrica que não veio fica fora do JSON (nunca zero): no health-service, a métrica ausente
  não muda a guardada. Pela mesma razão, o dia sem atividade não leva `activities: []`: o HealthKit não diz se a
  leitura das atividades foi negada, e a lista vazia afirmaria "nenhuma atividade".
- **Tipos de atividade** (`normalizeActivityType`): o nome do HealthKit (`traditionalStrengthTraining`) e o do Health
  Connect (`STRENGTH_TRAINING`) viram minúsculas com sublinhado, os nomes da tabela da web (`healthFormat.ts`,
  `ACTIVITY_NAMES`). `dance`, `cardioDance` e `socialDance` viram `dancing`; `stairs`, `stair_climbing`;
  `OTHER_WORKOUT`, `other`. O que não vira `^[a-z][a-z0-9_]{0,63}$` é `other`.
- **Métrica sem permissão:** vem vazia e não derruba as outras (o Health Connect recusa com erro; o HealthKit devolve
  vazio). Se nenhuma pôde ser lida, a sincronização mostra o erro de leitura.
- **O que só o aparelho confirma:** as chamadas aos módulos nativos estão cobertas com os módulos simulados; a resposta
  de verdade do HealthKit e do Health Connect (unidades, os baldes por dia na virada do horário de verão, a paginação)
  só aparece no development build, pelo roteiro acima.

## Painel Saúde na Evolução (DEV-0324)

A seção **Saúde** da Evolução (`features/health/HealthPanelScreen.tsx`, regras em `features/health/healthPanel.ts`), no
esboço aprovado pelo Tito em 08/12/2026, atrás de `EXPO_PUBLIC_FITHUB_SHOW_PREVIEW_FEATURES`. O período (Semana, Mês e
12 semanas) fica na aba, como o das outras seções, e começa na semana.

- **Composto no app** (ADR-019, item 7), cada leitura pelo endpoint do próprio serviço, sem um chamar o outro:

    | Bloco                         | Endpoint                                                     |
    | ----------------------------- | ------------------------------------------------------------ |
    | Passos, sono, FC e atividades | health: `GET /me/health/summary?period=`                     |
    | Dieta seguida e proteína      | nutrition: `GET /me/progress/nutrition/daily?period=`        |
    | Treinos feitos                | training: `GET /me/progress/training?from=` (o da Evolução)  |
    | Peso                          | client: `GET /clients/me/assessments/series` (o da Evolução) |
    | Quem vê                       | health: `GET /me/health/consents` e client: `GET /links`     |

    Cada leitura é um bloco: carregando, ele diz que carrega; com erro, diz que não foi possível, sem derrubar os outros,
    e o "Tentar de novo" relê todos. A resposta de um período trocado antes de chegar é descartada (`useBlock`).

- **Passos e sono** em gráficos de barras de `View`, sem biblioteca: uma barra por dia (semana e mês) ou por bloco de 7
  dias (12 semanas, "Passos por semana"), no destaque (passos) e no texto do destaque suave (sono), dos tokens do tema
  claro ou escuro. A média do período, que a API calcula, vai no título ("média de 8.210 por dia"); o dia sem dado é um
  traço no divisor, nunca uma barra de zero. Cada gráfico é uma imagem com nome para o leitor de tela ("Gráfico de
  passos por dia") e tem embaixo o resumo em texto: a média, o maior dia (ou semana) e quantos dias tiveram dados.
- **Distância** (média por dia) embaixo dos passos, e **frequência cardíaca** num cartão próprio: repouso, média,
  mínima e máxima do período, só as que vieram (decisão do Tito em 13/12/2026).
- **Atividades do período** por tipo, somadas: sessões e duração, em português pela mesma tabela da web
  (`activityName`), da que teve mais minutos para a que teve menos; tipo sem tradução é "Outra atividade", nunca o
  código.
- **Só o celular** (nenhum dia com sono nem coração): sem o gráfico de sono e sem o cartão do coração, com o texto
  "Sem relógio? Passos e distância vêm só do celular; sono e coração aparecem quando houver dados.".
- **Sem dados** no período: "Ainda sem dados de saúde" com o "Conectar app de saúde" (que abre a tela de conexão no
  Perfil) quando o app nunca sincronizou; "Sem dados de saúde no período", sem o botão, quando já sincronizou.
- **Cruzando com o FitHub:** treinos feitos sobre os esperados ("3 de 4"; "Sem ficha no período"; com a ficha
  publicada há pouco, só os feitos); dieta seguida, a média da adesão dos dias com plano; proteína (estimada), a média
  dos dias com refeição marcada, em g/dia; e o peso, a variação entre a primeira e a última pesagem do período, pela
  data ("−1,2 kg"), ou a única pesagem. Dia sem o valor não entra como zero.
- **Quem vê:** cada profissional vinculado com "ligado" ou "desligado" (o nome do `GET /links`; sem ele, o tipo) e o
  "Escolher quem vê", que abre os aceites no Perfil. A falha dos nomes não derruba o bloco.
- **Grátis** (o plano do `PlanProvider`): Mês e 12 semanas mostram só o cartão "Disponível no Plus" ("Mês e 12
  semanas: veja a tendência do seu sono e da sua atividade ao longo do tempo."), sem preço nem link (DEV-0237), e não
  leem nada. Com o plano ainda desconhecido, o painel lê, e o 403 "Limite do plano grátis" aparece com o `detail` da
  API. Os avisos por regra ficam no cartão "Seu dia" do Hoje, não no painel.
- **Atualização:** o painel lê ao abrir a seção e ao trocar o período; ele não acompanha a sincronização em andamento
  (o cartão "Seu dia" acompanha).

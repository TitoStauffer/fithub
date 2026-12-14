# ADR-020 — Ícone alternativo do app pelo `expo-alternate-app-icons`, só no Plus

- **Status:** aceita (decisão do Tito em 13/12/2026: dependência nativa e build novo aprovados; a escolha da biblioteca
  é do Agent)
- **Data:** 14/12/2026
- **Tarefa:** DEV-0349 (#670), épico E13

## Contexto

Na DEV-0348 (#669), o Tito escolheu a maçã com halter como ícone do app, na variante principal, e decidiu que a
**escura** e a **mono** ficam como ícone alternativo para quem tem o **Plus**. Em 13/12/2026 (22h42, comentário na
#670), ele aprovou a dependência nativa de produção para trocar o ícone e o build novo do app.

O Expo não troca ícone sozinho: o iOS pede os ícones alternativos declarados no `Info.plist` e no catálogo de
imagens, e o Android pede um `activity-alias` por ícone no `AndroidManifest.xml`, com um só ligado por vez. O app
já usa development build desde a DEV-0321, sem Expo Go, com o `expo prebuild` gerando `ios/` e `android/` a partir do
`app.json`, que não são versionados.

Critérios: compatível com o Expo SDK 58 e o React Native 0.88 do app, sem Expo Go, com config plugin (nada de editar
`ios/` e `android/` à mão), manutenção recente, licença permissiva e um comportamento conhecido no Android.

## Decisão

1. **Biblioteca: `expo-alternate-app-icons` 11.0.0** (MIT, Petr Chalupa), versão fixa no `package.json`.
   - Módulo Expo (`expo-modules-core`) com config plugin, sem dependência de produção própria; `peerDependencies`
     `expo >= 53`.
   - Última versão em 29/10/2026, com o histórico de correções no Android (deep link e intent da `MainActivity`).
   - O plugin gera os ícones a partir de um PNG de 1024 (iOS) e da frente do ícone adaptativo com cor de fundo e
     versão monocromática (Android), como o `icon` e o `adaptiveIcon` do `app.json`.
2. **Ícones:** `Dark` (frente pêssego `#E08A4F` sobre o espresso `#1C1714`) e `Mono` (preto sobre branco
   `#FFFFFF`), tirados do pacote de marca da DEV-0348 (`apps/mobile/assets/icon-dark.png`, `icon-mono.png`,
   `adaptive-icon-foreground-dark.png`, `adaptive-icon-foreground-mono.png`). A versão monocromática do Android
   (ícone temático) é a mesma da principal, porque a geometria é a mesma.
3. **Uma porta só para o módulo nativo**, `AppIconPlatform` (`features/plan/appIcon.ts`), como a `HealthPlatform`
   da DEV-0321. O módulo é carregado por `require` só no uso: no Expo Go, no Jest e num build anterior a este, ele
   não existe, e a escolha some do Perfil em vez de quebrar o app. Fora do iPhone e do Android, e no aparelho sem
   suporte (`supportsAlternateIcons`), também some.
4. **Plus:** só o Plus confirmado (`plan === 'PLUS'` do `GET /clients/me/entitlement`) mostra a escolha no Perfil. O
   grátis vê "Disponível no Plus" com o que a opção faz, sem preço nem link (PRD 9.2, regra das lojas). Sem a leitura
   do plano, nada aparece: o ícone não passa pela API, então a tela é a única barreira (é um enfeite, sem dado
   nenhum).
5. **Ao perder o Plus, volta para a principal na abertura seguinte.** O `PlanProvider` lê o plano ao abrir as abas;
   com o plano grátis confirmado e um ícone alternativo em uso, o app pede a principal. Sem a leitura do plano (rede),
   o ícone fica, e com a principal já em uso, o app não pede nada (o iPhone mostraria o aviso do sistema a cada
   abertura).

## Comportamento por plataforma

- **iOS:** a troca é do sistema (`setAlternateIconName`) e mostra um aviso nativo ("Você alterou o ícone…"), que o
  app não pode esconder pela API pública. O sistema recusa a troca com o app em segundo plano; a porta engole o erro e
  relê o ícone em uso. Vale também para a volta à principal na abertura.
- **Android:** o plugin tira o `MAIN`/`LAUNCHER` da `MainActivity` e cria um `activity-alias` por ícone
  (`MainActivityDefault`, ligado, e `MainActivityDark` e `MainActivityMono`, desligados), todos apontando para a
  `MainActivity`. As outras intenções da `MainActivity` (o esquema `fithub://` do convite e do login, o dev client)
  ficam nela, que nunca é desligada. A troca liga um alias e desliga os outros com `DONT_KILL_APP`, então a biblioteca
  não fecha o app de propósito. Mesmo assim:
  - alguns launchers fecham o app ao perceber a mudança, e o ícone pode levar alguns segundos para mudar;
  - o atalho fixado na tela inicial aponta para o alias antigo, que fica desligado: em alguns launchers ele some e
    precisa ser adicionado de novo pela lista de apps; em outros, é trocado;
  - não há atalho duplicado, porque só um alias com `LAUNCHER` fica ligado.
  - O módulo do Android não rejeita a promessa na falha (só registra no log), então a porta relê o ícone em uso
    depois de cada troca e a tela mostra o que o sistema tem.

  O Perfil avisa no Android: "o app pode fechar na troca, e o atalho da tela inicial pode precisar ser adicionado de
  novo".

## Alternativas consideradas

- **`@howincodes/expo-dynamic-app-icon` 4.0.3** (MIT, dezembro de 2026): também tem config plugin, mas traz
  dependências de produção (`pngjs`, `@expo/image-utils`) e uma linha de versões mais curta e instável (quatro
  versões maiores em poucas semanas).
- **`expo-dynamic-app-icon` 1.2.0** e **`react-native-change-icon` 5.0.0**: sem versão desde 2023; o segundo não tem
  config plugin e exigiria editar `ios/` e `android/` à mão.
- **Escrever um módulo próprio**: mais código nativo para manter, sem ganho sobre a biblioteca.

## Consequências

- O ícone alternativo só existe a partir do build novo (`eas build`); quem está num build anterior não vê a escolha.
- O plugin grava um arquivo de tipos dentro do próprio pacote (`node_modules/expo-alternate-app-icons/src`) a cada
  `expo prebuild`; nada no repositório muda.
- O teste do `app.json` (`src/appIcon.test.ts`) confere os nomes `Dark` e `Mono` contra os que o app pede ao sistema,
  os PNGs e as cores de fundo; o mutante de cada guarda está em `mutations/DEV-0349.json`.
- O que só o aparelho confirma: o aviso do iPhone, o comportamento do launcher de cada fabricante no Android e o
  ícone temático do Android 13 nas variantes alternativas.

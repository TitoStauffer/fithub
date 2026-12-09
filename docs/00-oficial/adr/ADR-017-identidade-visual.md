# ADR-017 — Identidade visual acolhedora e tokens de design compartilhados entre a web e o app

- **Status:** aceita (decisão do Tito em 29/11/2026)
- **Data:** 29/11/2026
- **Tarefa:** DEV-0193 (#375), épico E14

## Contexto

Depois de rodar o app no iPhone (DEV-0187), o Tito achou a interface feia e pouco prática. O código confirma:

- o app não tem tema: cada tela tem os próprios estilos, todo botão é um retângulo com borda `#ccc` e não existe cor
  de destaque, escala de tipografia nem ícones;
- a tela inicial do app é uma lista de 14 botões do mesmo peso, e a navegação é um `if` com "Voltar" no fim da tela;
- a web usa a base neutra do shadcn/ui, sem identidade própria;
- os dois apps não compartilham nenhum valor visual.

## Decisão

1. **Identidade acolhedora e humana**, escolhida pelo Tito em três rodadas de perguntas e descrita no
   [guia de identidade visual](../identidade-visual.md):
   - laranja pêssego `#B85A1E` como cor única de destaque, sobre fundo areia `#F4EEE6`;
   - fonte Plus Jakarta Sans;
   - tom de voz próximo e encorajador;
   - ilustração só nos estados vazios;
   - o Apple Saúde como referência de inspiração.
2. **Contraste WCAG 2.2 AA em todo par de cor usado**: o guia lista os pares, e o pacote de tokens os confere em
   teste. Por isso o laranja tem um tom mais escuro (`#A04E17`) para texto.
3. **Um pacote técnico de tokens** (`packages/design-tokens`, DEV-0194), em TypeScript e sem dependência, é a única
   fonte dos valores. A web lê os tokens no tema do Tailwind, e o app no `StyleSheet`. É biblioteca técnica, sem
   domínio, como pede o AGENTS.md.
4. **Cores por papel** (fundo, cartão, texto, destaque, perigo…), nunca por valor no componente, para o modo escuro
   (DEV-0203) trocar só os valores.
5. **App do cliente com abas** (Hoje, Treino, Dieta, Evolução e Perfil), com o React Navigation (DEV-0196).
6. **Ordem:** identidade e tokens, depois o app, que vai para o beta e para as lojas, e por fim a web.

## Alternativas consideradas

- **Manter o shadcn/ui neutro na web e só estilizar o app.** Descartada: o profissional e o cliente veriam dois
  produtos diferentes, e os valores iam divergir.
- **Uma biblioteca de componentes compartilhada entre web e app** (por exemplo, Tamagui ou React Native Web).
  Descartada por ora: troca a base dos dois apps e acrescenta dependência pesada. Compartilhar só os tokens resolve a
  consistência com pouco código.
- **Fonte do sistema** (SF Pro e Roboto), sem dependência. Descartada pelo Tito: menos personalidade própria.
- **Outras cores de destaque** (verde-petróleo, azul-índigo, terracota e coral rosado). O Tito escolheu o laranja
  pêssego, que combina com a areia e se diferencia dos apps de academia.

## Consequências

- Toda tela nova ou alterada segue o guia, e o Code Review confere. O `context-map.json` liga o guia aos dois apps e
  ao pacote de tokens.
- Dependências novas no app, aprovadas pelo Tito em 29/11:
  - `expo-font` e `@expo-google-fonts/plus-jakarta-sans`;
  - `react-native-safe-area-context`;
  - `@react-navigation/native`, `@react-navigation/bottom-tabs`, `@react-navigation/native-stack` e
    `react-native-screens`.

  O `expo-haptics` (vibração leve no fim do descanso) foi aprovado pelo Tito na DEV-0198.
- **Ícones** (DEV-0195): o Tito escolheu o Lucide, entre o Lucide, o Ionicons e o Feather. No app, entram o
  `lucide-react-native` e o `react-native-svg` (que também desenha as ilustrações dos estados vazios); na web, o
  `lucide-react`, que a DEV-0201 acabou não usando e entrou na DEV-0209 (ícone do grupo muscular).
- **Abas do app** (DEV-0196): o Tito escolheu os ícones clássicos do Lucide (casa, haltere, talheres, linha subindo e
  pessoa) e o cabeçalho de título grande que encolhe ao rolar. Entram o React Navigation 7 (`native`, `bottom-tabs` e
  `native-stack`) e o `react-native-screens`, nas versões do Expo SDK 58.
- A web carrega a fonte pelo pacote `@fontsource-variable/plus-jakarta-sans` (licença OFL), escolhido pelo Tito na
  DEV-0201: a fonte vai no build, em woff2, sem chamar o Google Fonts a cada acesso.
- O logo, o ícone do app e a tela de abertura ficam fora deste ADR.

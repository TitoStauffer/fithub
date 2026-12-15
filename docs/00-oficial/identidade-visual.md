# Identidade visual

**Status:** ativo
**Última revisão:** 02/12/2026
**Decisão:** do Tito, em 29/11/2026 ([ADR-017](adr/ADR-017-identidade-visual.md), DEV-0193)

Guia da aparência e da voz do FitHub, válido para o app do cliente (`apps/mobile`), para a web do profissional
(`apps/web`) e para a landing page (`apps/landing`, DEV-0355). Os valores daqui viram código só pelo pacote de tokens compartilhado (DEV-0194). Tela nova ou
alterada segue este guia, e a revisão confere.

## Sensação

**Acolhedor e humano.** O FitHub cuida da saúde de alguém, e a tela precisa parecer cuidado, não cobrança. A
referência de inspiração é a limpeza do Apple Saúde: muito espaço, cartões claros, números legíveis, uma coisa
importante por vez. Referência não é cópia: nenhum elemento, ícone ou tela de outro app é reproduzido.

Na prática:

- **Uma ação principal por tela.** O resto é secundário ou discreto.
- **Espaço em branco é parte do desenho.** Na dúvida, menos coisas na tela.
- **Calor vem da cor, da forma e do texto**, não de enfeite: nada de gradiente, sombra pesada ou brilho.

## Paleta

Uma cor de destaque só: o **laranja pêssego**, sobre um fundo **areia**. As cores são definidas por papel; o nome do
papel é o que o código usa.

| Papel | Valor | Uso |
|---|---|---|
| Fundo | `#F4EEE6` | Fundo das telas (areia) |
| Cartão | `#FFFCF8` | Cartões, folhas e barra de abas |
| Texto | `#2B2420` | Texto principal (marrom quase preto, nunca preto puro) |
| Apoio | `#6E625A` | Texto secundário, legendas, datas |
| Destaque | `#B85A1E` | Botão principal, marca de concluído, aba ativa, anel de foco |
| Sobre o destaque | `#FFFFFF` | Texto e ícone em cima do destaque |
| Destaque sob o ponteiro | `#9A4A17` | Botão principal com o ponteiro em cima, na web (DEV-0339) |
| Destaque como texto | `#A04E17` | Link e texto em laranja sobre fundo ou cartão |
| Destaque suave | `#F9E4D2` | Fundo de etiqueta e de item selecionado |
| Sobre o destaque suave | `#7C3A10` | Texto em cima do destaque suave |
| Borda de controle | `#8F7F72` | Contorno de campo, caixa de seleção vazia, ícone inativo |
| Divisor | `#E8DED2` | Linha entre itens de lista (decorativo) |
| Perigo | `#B3261E` | Erro, ação destrutiva |
| Sobre o perigo | `#FFFFFF` | Texto e ícone em cima do perigo (botão destrutivo) |
| Perigo sob o ponteiro | `#962019` | Botão destrutivo com o ponteiro em cima, na web (DEV-0339) |
| Sucesso | `#2A7148` | Confirmação, meta batida |

O laranja pêssego `#B85A1E` não é usado como cor de texto sobre a areia: lá ele dá 4,0:1, abaixo do mínimo. Para
texto em laranja, use o **destaque como texto** `#A04E17`.

### Contraste (WCAG 2.2 AA)

Texto precisa de 4,5:1 sobre o fundo dele; borda de controle, ícone e anel de foco, de 3:1. O pacote de tokens
confere estes pares em teste.

| Par | Contraste |
|---|---|
| Texto sobre fundo / cartão | 13,2:1 / 14,9:1 |
| Apoio sobre fundo / cartão | 5,1:1 / 5,8:1 |
| Branco sobre destaque | 4,7:1 |
| Destaque como texto sobre fundo / cartão | 5,1:1 / 5,7:1 |
| Sobre o destaque suave, no destaque suave | 6,9:1 |
| Perigo sobre fundo / cartão | 5,7:1 / 6,4:1 |
| Branco sobre perigo | 6,5:1 |
| Sucesso sobre fundo / cartão | 5,1:1 / 5,8:1 |
| Borda de controle sobre fundo / cartão (3:1) | 3,3:1 / 3,8:1 |
| Anel de foco (destaque) sobre fundo / cartão (3:1) | 4,0:1 / 4,5:1 |
| Cartão e destaque suave sobre o texto (barra do descanso) | 14,9:1 / 12,4:1 |
| Ícone branco sobre o sucesso (✓ da série feita, 3:1) | 5,9:1 |
| Destaque sobre o divisor (barra de macro, 3:1) | 3,5:1 |
| Sobre o destaque, no destaque sob o ponteiro (hover da web) | 6,2:1 |
| Sobre o perigo, no perigo sob o ponteiro (hover da web) | 8,3:1 |

### Modo escuro

Escolhido pelo Tito na DEV-0203, em telas completas lado a lado com o contraste medido: o **fundo espresso quente**,
que mantém o calor da areia, e o **pêssego mais claro** como destaque, porque o laranja do modo claro dá 3,8:1 como
texto no escuro. Os papéis são os mesmos, e todo par da tabela de contraste também passa no escuro (o pacote de tokens
confere os dois). O tema é uma escolha da pessoa, no Perfil do app e no menu lateral da web: claro, escuro ou de acordo
com o aparelho, que é o padrão (DEV-0219 no app e DEV-0220 na web). No app, a escolha fica num cartão "Tema do app" logo abaixo do topo do Perfil.

| Papel | Valor |
|---|---|
| Fundo | `#1C1714` |
| Cartão | `#2A231F` |
| Texto | `#F4EEE6` |
| Apoio | `#B8AA9E` |
| Destaque | `#E08A4F` |
| Sobre o destaque | `#1C1714` |
| Destaque sob o ponteiro | `#C7733D` |
| Destaque como texto | `#F0A97A` |
| Destaque suave | `#4A2E1C` |
| Sobre o destaque suave | `#F9E4D2` |
| Borda de controle | `#8C7B6E` |
| Divisor | `#3A312B` |
| Perigo | `#F2857B` |
| Sobre o perigo | `#1C1714` |
| Perigo sob o ponteiro | `#D96F66` |
| Sucesso | `#6CC08F` |

No escuro, o texto sobre o destaque é o próprio fundo (6,7:1), e não o branco: sobre o pêssego claro, o branco dá
2,7:1.

## Tipografia

**Plus Jakarta Sans**, geométrica e suave, nos dois apps. Hierarquia por tamanho e peso, nunca por cor.

| Estilo | Tamanho / altura da linha | Peso | Uso |
|---|---|---|---|
| Destaque | 28 / 34 | 700 | Número grande, saudação da tela Hoje |
| Título | 22 / 28 | 700 | Título da tela |
| Subtítulo | 18 / 24 | 600 | Título de cartão e de seção |
| Corpo | 16 / 24 | 400 | Texto corrido, itens de lista |
| Corpo forte | 16 / 24 | 600 | Rótulo de botão, valor em destaque na lista |
| Apoio | 14 / 20 | 400 | Texto secundário |
| Legenda | 12 / 16 | 500 | Etiqueta, data, rótulo da aba |

- Números que mudam (cronômetro, carga, contagem) usam algarismos de largura fixa (`tabular-nums`).
- Nada abaixo de 12. Campo de digitação usa o corpo (16).
- Títulos em frase normal ("Refeições de hoje"), nunca Tudo Em Maiúscula nem CAIXA ALTA.

## Espaço, forma e toque

- **Espaçamento** em múltiplos de 4: 4, 8, 12, 16, 20, 24, 32, 40. Margem lateral da tela: 16 no app, 24 na web.
- **Cantos arredondados**, o que deixa a tela macia: 8 em etiqueta pequena e campo, 14 em botão, 18 em cartão, e
  pílula (raio cheio) em etiqueta de estado e filtro.
- **Profundidade**: cartão claro sobre o fundo areia, sem sombra ou com uma sombra muito leve. Nunca duas camadas
  flutuando ao mesmo tempo.
- **Área de toque** de pelo menos 44 × 44 no app, inclusive para ícone sozinho.

## Ícones e ilustração

- **Ícones de traço** (contorno, não preenchidos), de um conjunto só nos dois apps: o [Lucide](https://lucide.dev),
  escolhido pelo Tito na DEV-0195 entre o Lucide, o Ionicons e o Feather, pelo traço uniforme, por ter os ícones do
  domínio (haltere, talheres) e por ter o mesmo conjunto na web (`lucide-react`). No app, `lucide-react-native` com
  `react-native-svg`, importando ícone por ícone. O tamanho acompanha a linha do texto ao lado (24 com o corpo, 20
  com o apoio), e a cor é um papel da paleta. O ícone acompanha um rótulo; ícone sozinho tem rótulo de
  acessibilidade.
- **Ilustração só nos estados vazios** (sem ficha, sem plano, sem histórico, sem avaliação, sem vínculo): desenho
  simples em SVG próprio, nas cores da paleta. No resto, ícones. O estilo, escolhido pelo Tito na DEV-0200, é o traço
  no destaque sobre um círculo no destaque suave, com um brilho no alto, combinando com os ícones de traço
  (`apps/mobile/src/ui/Illustration.tsx`).
- Foto só a do próprio cliente (evolução, refeição), nunca foto de banco de imagens para enfeitar.

## Ícone do app

Escolhido pelo Tito em 13/12/2026 (DEV-0348): uma maçã com um halter vazado no meio, que junta a nutrição e o
treino. Os arquivos ficam na pasta `marca/` (por exemplo, `marca/icone-principal.svg`), na mesma geometria em quatro variantes:

| Variante | Arquivo | Cores | Uso |
|---|---|---|---|
| Principal | [icone-principal.svg](marca/icone-principal.svg) | símbolo areia `#F4EEE6` sobre o destaque `#B85A1E` | ícone do app, das lojas e favicon da web |
| Clara | [icone-light.svg](marca/icone-light.svg) | símbolo no destaque sobre a areia | reserva, sem uso hoje |
| Escura | [icone-dark.svg](marca/icone-dark.svg) | pêssego `#E08A4F` sobre o espresso `#1C1714` | ícone alternativo do Plus ("Escuro" no Perfil) |
| Mono | [icone-mono.svg](marca/icone-mono.svg) | preto sobre branco | ícone alternativo do Plus ("Preto e branco" no Perfil) |

- O [símbolo sem fundo](marca/simbolo.svg) serve para quando o fundo vem de outro lugar.
- No app, o `app.json` usa a principal: `icon` de 1024 e o ícone adaptativo do Android, com frente, fundo
  `#B85A1E` e versão monocromática (ícone temático do Android 13 em diante). Na web, `favicon.svg`, `favicon.ico`
  e `apple-touch-icon.png` em `apps/web/public`.
- Quem tem o Plus troca o ícone do app no Perfil entre o principal, o escuro e o preto e branco (DEV-0349,
  [ADR-020](adr/ADR-020-icone-alternativo-do-app.md)); no grátis, a opção aparece como vantagem do Plus, e quem perde o
  Plus volta para a principal na abertura seguinte do app. No Android, o ícone adaptativo das duas usa a frente do
  pacote de marca, o fundo da variante (`#1C1714` e `#FFFFFF`) e a mesma versão monocromática da principal.
- Os PNGs de loja vão sem cantos arredondados: o sistema aplica a máscara.
- A busca de anterioridade da marca ainda não foi feita (aviso do próprio pacote); fica antes do lançamento.

## Tom de voz

**Próximo e encorajador.** O FitHub fala como um bom profissional falaria: pelo nome, com calor, sem exagero e sem
culpa. Trata por "você" e escreve em português do Brasil.

| Faça | Evite |
|---|---|
| "Bom dia, Ana. Hoje é dia de costas." | "Bem-vindo(a) ao FitHub!" |
| "Mandou bem: 3 treinos na semana." | "PARABÉNS!!! Você é incrível!!!" |
| "Seu almoço está te esperando." | "Você ainda não registrou o almoço." |
| "Sem ficha ainda. Quando seu personal publicar, ela aparece aqui." | "Nenhum dado encontrado." |
| "Não deu para salvar. Confira a conexão e tente de novo." | "Erro 500: falha na requisição." |

- **Botão** começa por verbo, de 1 a 3 palavras: "Começar treino", "Registrar refeição", "Aceitar convite".
- **Erro** diz o que aconteceu e o que fazer, sem código técnico e sem culpar a pessoa.
- **Estado vazio** é um convite: diz o que vai aparecer ali e, quando existe, o caminho para chegar lá.
- **Conquista** é celebrada uma vez, sem confete em cada toque.
- Nada de "por favor", "simplesmente", "fácil" ou ponto de exclamação no texto do sistema.
- Dado de saúde nunca aparece em notificação nem em texto que outra pessoa possa ver por cima do ombro.

### Quem o profissional acompanha

"Cliente" é o nome interno; ele não aparece no texto (decisão do Tito em 14/12/2026, DEV-0356). Rota, API e eventos
continuam `client` e `/app/clientes`: só o texto exibido muda.

| Quem lê | Termo |
|---|---|
| Personal | "aluno", "alunos" |
| Nutricionista | "paciente", "pacientes" |
| Personal e nutricionista | "aluno ou paciente" no singular, "alunos e pacientes" no plural, no texto comum às duas |
| Página pública e planos, sem profissão conhecida | "alunos e pacientes"; nos planos, "alunos ou pacientes ativos" |
| A própria pessoa, no app | "você" |

- **Concordância:** "paciente" é comum de dois; o texto usa o masculino genérico, que serve às duas palavras e às
  duas profissões: "o aluno", "o paciente", "nenhum paciente", "alunos ativos". Evite "ele" ou "ela" para quem é
  acompanhado: repita o termo ou reescreva ("quem aceitar aparece aqui", "quando o compartilhamento for ligado").
- **Na web**, o termo vem de `useProfessionalTerms()` (`apps/web/src/features/auth/professionalTerms.ts`), pelos papéis
  do token: `one`, `many` e as formas com maiúscula (`One`, `Many`). Nenhum texto escreve o termo à mão; a varredura do
  `professionalTerms.test.ts` reprova "cliente" no código da web, fora das rotas e das exceções listadas nele.
- **Nas mensagens da API e nos e-mails** (DEV-0360), o serviço usa o termo do tipo do vínculo quando o tem (o aviso
  do fim do acompanhamento, os bloqueios do resumo de saúde); sem ele, "aluno ou paciente" ou uma frase sem o termo
  ("Os dados de saúde ainda não foram informados."). O training e o nutrition atendem uma profissão cada um e dizem
  "aluno" e "paciente" (DEV-0365). A tela nunca reconhece um erro pelo texto: decide pelo `status`
  e pelo `reason`. A varredura `ClientWording` (`libs/java-testing`) reprova "cliente" nos textos de cada serviço.
- **A área do admin** continua dizendo "cliente": lá é o papel da conta na plataforma, não quem o profissional
  acompanha.

## App do cliente: estrutura

Abas embaixo, nesta ordem, cada uma com a própria pilha de telas e o gesto de voltar do sistema:

| Aba | O que tem |
|---|---|
| **Hoje** | Saudação, o próximo treino com "Começar treino", as refeições do dia e o resumo da semana |
| **Treino** | Treino de hoje e a sessão, minha ficha, histórico e recordes |
| **Dieta** | Refeições de hoje, o plano alimentar e o registro da refeição |
| **Evolução** | Minha evolução, avaliação online e comparação de fotos |
| **Perfil** | Editar perfil, perfil de saúde, vínculos, aceitar convite, baixar meus dados, excluir conta e sair |

O que é raro ou perigoso (excluir conta, baixar dados) fica no fim do Perfil, nunca na tela inicial. Estado técnico
(serviço fora do ar) só aparece quando atrapalha a pessoa.

Decisões do Tito na DEV-0196, vistas em desenho lado a lado:

- **Ícones das abas** (Lucide, conjunto clássico): casa (Hoje), haltere (Treino), talheres (Dieta), linha subindo
  (Evolução) e pessoa (Perfil). Sempre com o rótulo embaixo. Na aba ativa, o ícone fica no destaque e o rótulo no
  destaque como texto; nas outras, o ícone na borda de controle e o rótulo no apoio.
- **Cabeçalho das telas:** no iPhone, o título grande no topo da tela, que vira a barra compacta ao rolar, como no
  Apple Saúde. A seta e o gesto de voltar são os do sistema, sem botão "Voltar" no fim da tela. A barra de abas usa a
  cor do cartão, e o cabeçalho, a do fundo.

Decisões do Tito na DEV-0197, para a tela Hoje, também vistas em desenho lado a lado:

- **Cartão do próximo treino** cheio no destaque, com o texto em "sobre o destaque" e a ação principal no botão
  invertido (fundo do cartão, rótulo no destaque como texto). É o único cartão no destaque da tela.
- **Refeições de hoje** em linha do tempo, na ordem do plano (a da nutricionista, com o horário de cada uma): bolinha cheia em sucesso para a feita, contorno em sucesso
  para a parcial, cheia na borda de controle para a não feita, contorno no destaque para a próxima (com o horário no
  destaque como texto) e contorno na borda de controle para as que vêm depois. O estado também vai escrito ao lado.
- **Resumo da semana** em bolinhas de segunda a domingo: cheia no destaque no dia com treino, só o contorno em hoje e
  o divisor nos outros dias, com a contagem e a aderência à dieta escritas embaixo.

Decisões do Tito na DEV-0198, para a sessão de treino, que é usada na academia, com uma mão e entre séries:

- **Um exercício por vez**, com o progresso ("Exercício 2 de 6"), o prescrito e o vídeo, e "Próximo exercício" e
  "Exercício anterior" para andar. O comentário, a sensação e "Finalizar treino" ficam no último.
- **Séries em lista**, cada uma com a carga e as repetições preenchidas e um ✓ redondo para concluir com um toque:
  cheio em sucesso na feita, cheio no destaque na da vez e só o contorno na borda de controle nas próximas. Tocar na
  série abre o ajuste rápido: os campos com "−" e "+" (2,5 kg na carga, 1 nas repetições).
- **Descanso em barra embaixo da tela**, no texto como fundo, com o tempo no cartão e "+15 s" e "Pular" no destaque
  suave, deixando o treino visível para conferir a próxima série. Vibra de leve no fim. A sessão usa o título
  compacto no cabeçalho, porque a barra fica fora da rolagem.

Decisões do Tito na DEV-0199, para a dieta, vistas em telas completas lado a lado:

- **Consumido do dia em destaque** nas refeições de hoje: as calorias grandes no destaque como texto ("1.240 de 2.100
  kcal"), com o aviso de que é estimado pelo que a pessoa marcou, e uma barra por macro (proteína, carboidrato e
  gordura) no destaque sobre o divisor, contra o plano. Feita conta a refeição inteira, parcial conta metade, não
  feita não conta, e o alimento trocado conta pelos macros da alternativa. Os números vão escritos ao lado da barra.
- **Registro da refeição numa tela só**: "Como foi?" num seletor em uma linha (Feita, Parcial e Não feita, cheio no
  destaque quando escolhido), a lista dos alimentos com "Trocar" em cada um que tem alternativa (a linha passa a
  dizer o que foi comido no lugar), o desvio, a foto do prato e "Salvar registro".

Decisões do Tito na DEV-0200, para a evolução e o perfil, vistas em desenho lado a lado:

- **Gráficos da evolução** em linha no destaque, com a área suave no destaque suave embaixo e o último ponto marcado.
  Em cima, o valor atual e a variação no período, escritos. Com menos de dois valores, não há gráfico.
- **Topo do Perfil** num cartão com as iniciais num círculo no destaque suave, o nome e a linha "idade · objetivo".
  "Excluir minha conta" fica no fim, com o título na cor de perigo.

## Web do profissional

Segue a mesma paleta, a mesma fonte e o mesmo tom, com mais densidade: tabelas e listas em linhas com divisor, em vez
de cartões soltos.

Na DEV-0201, o tema da web passou a seguir o guia (`apps/web/src/index.css`, com os nomes do shadcn/ui e o papel do
guia ao lado de cada cor; o `theme.test.ts` confere cada cor contra o pacote de tokens e o contraste de cada par). A
fonte carrega pelo pacote `@fontsource-variable/plus-jakarta-sans`, que entra no build em woff2, sem chamar servidor de
fora (decisão do Tito). Os componentes base ficam em `apps/web/src/components/ui`: botão (principal no destaque,
contorno no cartão com o rótulo no destaque como texto, discreto e destrutivo no perigo), campo, rótulo, cartão,
tabela (cabeçalho no apoio, linhas com divisor) e aviso (erro no perigo, atenção no destaque suave). Nenhuma tela usa
cor fixa do Tailwind. As telas passam para os componentes nas DEV-0213 a DEV-0217.

Na DEV-0260, a camada base ganhou o **campo numérico** (`NumberInput`) e o **campo de horário** (`TimeInput`). O
numérico abre o teclado numérico no celular (`inputMode` decimal ou numérico), descarta a letra digitada ou colada,
aceita um separador só (vírgula ou ponto) quando a medida tem fração e escreve a unidade (g, kg, reps, s, cm) dentro do
campo, à direita, no texto secundário. A unidade vem da regra `[data-unit]::after` do `index.css`, com o texto
alternativo vazio (`content: attr(data-unit) / ''`), para o leitor de tela não repetir a unidade que o rótulo já diz; o
navegador sem essa forma fica com a declaração anterior e só mostra a unidade. O horário usa o campo de hora do
navegador, só com horas e minutos. Todo campo de número ou de horário da web usa um dos dois.

Na DEV-0339, todo botão e todo link da web mostram que são clicáveis, a partir da camada base e não tela por tela:

- **Ponteiro:** botão e link habilitados têm o cursor de mão (regra da camada base do `index.css`; o Tailwind 4 deixa
  o botão com o cursor padrão). Desabilitado não reage ao ponteiro.
- **Hover:** o botão principal escurece para o **destaque sob o ponteiro** e o destrutivo para o **perigo sob o
  ponteiro**; o contorno e o discreto ganham o fundo no destaque suave. O link já vem sublinhado (a cor sozinha não
  basta para dizer que é link) e, sob o ponteiro, o sublinhado engrossa. Nada de gradiente nem sombra.
- **Foco pelo teclado:** anel de 2 no destaque, afastado 2 do elemento (`:focus-visible`), igual no claro e no escuro.
- Texto que age como link mas é botão (abre o Keycloak, como "Criar conta de profissional") usa o `Button` na
  variante `link`, com o tamanho `inline`.

Na DEV-0213, a área do profissional ganhou o **menu lateral**, escolhido pelo Tito em desenho lado a lado: o nome do
FitHub no alto, os itens conforme o papel (o ativo no destaque suave, os outros no apoio) e, no fim, o nome do
profissional e "Sair". Em tela estreita, o menu vai para o topo. Fora da área (início, onboarding e página não
encontrada), fica o cabeçalho no topo, com o conteúdo em cartão. O aviso de serviço fora do ar só aparece quando a
web não alcança o FitHub, como no app.

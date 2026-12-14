# Aprendizados — Interface (web e app)

## criterio-de-tela-por-item

**Regra:** critério de aceitação de tela que lista itens ("nome, idade, objetivo e o vínculo"; "sem cliente, sem
convite") é conferido item por item contra a tela entregue antes de marcar o checkbox, e cada item tem uma asserção no
teste. Achado LOW do Code Review que toca um critério explícito não espera o próximo PR: ele reprova o critério no QA.

### Ocorrências

- **Revisão:** QA do PR #414 (CHANGES_REQUESTED no HEAD `b4edb30`) · **PR:** #414
  - **Impacto:** o PR marcava como atendidos o cabeçalho do detalhe "com o vínculo" e os estados vazios "sem cliente,
    sem convite", mas o cabeçalho não mostrava o vínculo e o estado sem convite continuava só "Nenhum convite
    pendente.". O Code Review apontou os dois como LOW; o QA reprovou os critérios 3 e 4.
  - **Correção:** o cabeçalho mostra "Vinculado desde DD/MM/AAAA" a partir do `startedAt` da lista de clientes, e o
    estado sem convite diz como convidar e o que vai aparecer ali; os dois com asserção no `clients.test.tsx`.
    Na rodada seguinte, o QA não achou evidência de "as seções em cartões": cada seção do detalhe (fichas,
    restrições, plano alimentar, avaliações, fotos e evolução) ganhou a raiz em cartão, conferida no teste de cada seção,
    porque o `clients.test.tsx` simula parte delas.
  - **Prevenção:** antes do PR, reler cada critério de tela e apontar no teste a asserção de cada item listado; LOW
    que contradiz um critério é corrigido na rodada, não levado adiante.
- **Revisão:** QA do PR #418 (CHANGES_REQUESTED no HEAD `dd1803f`) · **PR:** #418
  - **Impacto:** o código entregava o critério 2 inteiro, mas o teste só provava parte dele. O destaque do total do dia
    tinha asserção só do texto, a refeição em cartão não tinha nenhuma, e o alerta de atenção do alimento principal
    não era exercitado, porque a fixture só tinha alerta na alternativa. O QA reprovou o critério.
  - **Correção:** a fixture do `mealPlans.test.tsx` ganhou um alerta no principal, e o teste confere os dois avisos
    como nota, a classe de destaque do total do dia e o cartão da refeição. Cada um tem o seu mutante (M5 a M7).
  - **Prevenção:** para item visual (destaque, cartão, tom do aviso), a asserção confere a classe ou o papel, não só o
    texto. Se o mesmo item aparece em mais de um lugar (alimento principal e alternativa), a fixture exercita cada
    lugar, e cada um tem o seu mutante.
- **Revisão:** QA do PR #419 (CHANGES_REQUESTED no HEAD `4b5f1f9`) · **PR:** #419
  - **Impacto:** o critério 3 dizia que a assinatura usa os componentes base, e o plano e o estado já estavam num
    `Card`. O teste conferia a etiqueta e os avisos, mas não o cartão, e nenhum mutante tirava o `Card`. O QA reprovou o
    critério pela mesma falta do #418.
  - **Correção:** o `SubscriptionPage.test.tsx` confere que o estado, o plano e o botão de assinar ficam dentro do
    cartão (`rounded-lg border-border bg-card`). O mutante M12 troca o `Card` por um `div`.
  - **Prevenção:** quando o critério diz "usa os componentes base", cada componente que a tela passou a usar conta como
    um item (campo, tabela, cartão, aviso, etiqueta), com a sua asserção e o seu mutante. Antes do PR, cruzar os imports
    de `@/components/ui` que o diff acrescentou com as asserções do teste.

- **Revisão:** Code Review do PR #454, no SHA `715ff80` (MEDIUM) — DEV-0225 (#427) · **PR:** #454
  - **Impacto:** três guardas da tela tinham teste, mas nenhum mutante: a confirmação antes de encerrar o vínculo, o
    atalho de renovação desabilitado na tela (só a função pura tinha mutante) e a duração no convite por e-mail (o
    mutante cobria só o ramo do link). Pela regra, o manifesto é a prova do critério.
  - **Correção:** mutantes M8 a M11 de `mutations/DEV-0225.json`, com o teste novo do atalho desabilitado e da data
    sugerida que não encurta o acompanhamento.
  - **Prevenção:** cada guarda da tela tem mutante na própria tela, não só na função que ela chama; com dois ramos
    (e-mail e link), um mutante por ramo.
- **Validação:** QA do PR #499, no SHA `b0dc35a` (INCONCLUSIVE no critério 3) — DEV-0260 (#474) · **PR:** #499
  - **Impacto:** o critério pedia "todos os campos numéricos e de horário da web". O PR trocava e testava cada campo
    que achou, mas o QA só vê o diff e não tinha como provar que não sobrou campo nos arquivos que o PR não alterou.
  - **Correção:** o `fieldInventory.test.ts` lê todas as telas da web, recusa campo de número ou de hora do navegador
    fora da camada base e compara cada campo comum que sobrou com um inventário escrito (mutantes M38 a M40 de
    `mutations/DEV-0260.json`).
  - **Prevenção:** critério com "todos", "nenhum" ou "toda tela" leva um teste que varre o código inteiro da área, e o
    PR traz o inventário. A prova precisa estar dentro do diff, não na busca que o autor fez.
- **Validação:** QA do PR #525, no SHA `215e71e` (critério 1 reprovado) — DEV-0252 (#466) · **PR:** #525
  - **Impacto:** o critério listava, para cada estado do exercício, a forma e o texto. A marca de cada estado tinha
    asserção e mutante, mas o nome riscado e esmaecido do feito e a borda em destaque do cartão do atual, também
    citados no critério, só existiam no código.
  - **Correção:** asserções do riscado, da cor apagada e da borda do cartão atual (e da ausência dela no feito) e
    mutantes M10 a M12 de `mutations/DEV-0252.json`.
  - **Prevenção:** cada efeito visual citado no critério (riscado, esmaecido, borda, destaque) tem a própria asserção
    de estilo e o próprio mutante, além da marca principal do estado.
- **Validação:** QA do PR #539, no SHA `6e3040e` (critério 2 reprovado) — DEV-0253 (#467) · **PR:** #539
  - **Impacto:** o critério pedia "um cartão por exercício com o melhor atual em destaque". O teste conferia o valor da
    maior carga, que apareceria igual sem o destaque e sem o cartão.
  - **Correção:** asserções do fundo de destaque da maior carga (e da ausência dele no 1RM) e do fundo e dos cantos do
    cartão, com os mutantes M14 e M15 de `mutations/DEV-0253.json`.
  - **Prevenção:** a terceira ocorrência da mesma falha: antes de abrir o PR de tela, reler o critério procurando
    palavras visuais ("cartão", "destaque", "em evidência") e conferir que cada uma tem asserção de estilo.
- **Revisão:** Code Review do PR #587, no SHA `bd9762d` (MEDIUM) — DEV-0301 (#580) · **PR:** #587
  - **Impacto:** a tela de plano trouxe guardas novas (quando a troca vale, aviso de clientes acima do limite, contagem
    sem os vencidos, checkout só sem assinatura, troca sem o plano já cobrado, folga de relógio) com testes, mas o
    manifesto só tinha os mutantes Java do backend. O mesmo padrão do PR #454.
  - **Correção:** mutantes M3 a M19 da área `apps` em `mutations/DEV-0301.json`, um por termo das guardas compostas,
    com os testes novos da folga de relógio e do período pago vencido.
  - **Prevenção:** PR com backend e tela tem mutantes nas duas áreas; antes do PR, listar os `if`, `filter` e `&&`
    novos do componente e conferir que cada um tem o seu mutante `apps`.
- **Validação:** QA do PR #587, no SHA `a8662b4` (critério 4 reprovado) — DEV-0301 (#580) · **PR:** #587
  - **Impacto:** o critério citava "erros com `role="alert"`". O código punha o papel nas mensagens de erro do checkout e
    da troca, mas os testes desses erros só procuravam o texto, e nenhum mutante tirava o papel.
  - **Correção:** os dois testes de erro passam a achar a mensagem pelo papel (`findByRole('alert')`), com os
    mutantes M20 e M21 de `mutations/DEV-0301.json`.
  - **Prevenção:** item de acessibilidade citado no critério (papel, nome acessível, foco) é um item como os visuais:
    a asserção busca pelo papel, não pelo texto, e cada lugar onde ele aparece tem o seu mutante.
- **Validação:** QA do PR #591, no SHA `dbb94eb` (critério 4 reprovado) — DEV-0303 (#582) · **PR:** #591
  - **Impacto:** o critério dizia "avisos em `role="status"` com foco". A página tem dois avisos de volta do checkout
    (sucesso e cancelado), e só o de sucesso tinha asserção do papel e mutante; o cancelado conferia só o foco. No tom
    `info` o `Alert` usa `note` por padrão, então o `status` explícito era comportamento sem prova.
  - **Correção:** o `PlusPage.test.tsx` confere o `role="status"` do aviso cancelado, e o mutante M31 de
    `mutations/DEV-0303.json` tira o papel dali.
  - **Prevenção:** item de acessibilidade do critério vale para cada elemento que o tem: ao escrever os mutantes,
    procurar no arquivo cada ocorrência do atributo (`role=`, `aria-`, foco) e dar um mutante a cada uma, não só à
    primeira.
- **Revisão:** Code Review do PR #602, no SHA `4e7f15b` (MEDIUM) — DEV-0308 (#596) · **PR:** #602
  - **Impacto:** o critério 3 citava o aviso em `role="note"`, e o teste já achava o aviso pelo papel, mas nenhum
    mutante tirava o papel: o M1 desligava o aviso inteiro. No app, o desvio da renderização para o aviso também não
    tinha mutante isolado (LOW), porque o M5 cobria só o efeito.
  - **Correção:** mutantes M6 (tira o `role="note"` da web) e M7 (desliga o desvio da renderização do app) em
    `mutations/DEV-0308.json`.
  - **Prevenção:** um mutante que desliga o elemento inteiro não prova o papel dele; o papel citado no critério tem um
    mutante próprio que só tira o atributo. Guarda repetida em dois lugares do mesmo componente (efeito e
    renderização) tem um mutante em cada lugar.
- **Revisão:** QA do PR #636, no SHA `67f1328` (CHANGES_REQUESTED no critério 2; o Code Review tinha dado LOW) —
  DEV-0208 (#392) · **PR:** #636
  - **Impacto:** o critério pedia o ícone do grupo muscular "nas cores da identidade". O teste provava que o lugar não
    ficava vazio, com um `testID` único para os três ícones. Mas trocar o ícone de cada família (pés, corpo, braço)
    ou tirar as cores não derrubava nenhum teste. A condição que mostra o nome do grupo a partir de 96 também não tinha
    mutante.
  - **Correção:** cada família tem o seu `testID`, conferido por grupo com `it.each`. O teste confere o fundo
    `accentSoft` do quadro e o traço `accent` do ícone, e há um caso no limite de 96. Os mutantes M14 a M18 de
    `mutations/DEV-0208.json` cobrem cada um.
  - **Prevenção:** quando a tela escolhe entre variantes (ícone por categoria, cor por estado), o teste confere uma
    entrada de cada variante e cada condição da escolha tem o seu mutante. Item visual do critério ("nas cores da
    identidade") vira asserção de estilo, e o limite numérico ganha um caso exatamente no valor.
- **Revisão:** QA do PR #637, no SHA `cafacbd` (CHANGES_REQUESTED no critério 1) — DEV-0209 (#393) · **PR:** #637
  - **Impacto:** o PR declarava miniatura de 48 na busca e nos itens da ficha, e o código passava 48. Mas o teste só
    conferia que a mídia aparecia, e nenhum mutante mexia nas constantes de tamanho. O QA reprovou o critério.
  - **Correção:** o `plans.test.tsx` confere `width`/`height` 48 do GIF no item salvo e o estilo 48×48 do quadro na
    busca e no item adicionado. Os mutantes M20 e M21 de `mutations/DEV-0209.json` trocam as duas constantes.
  - **Prevenção:** todo número que o PR afirma sobre a tela (tamanho, limite, quantidade) é conferido em cada lugar
    onde é usado, e cada constante tem o seu mutante, não só a regra geral que a limita.
- **Revisão:** Code Review do PR #649, no commit `c81c05e5` (MEDIUM) — DEV-0340 · **PR:** #649
  - **Impacto:** cinco guardas novas das telas do registro e da entrada tinham teste, mas nenhum mutante: o registro
    que falhou sem "Desfazer" nem descanso, o cartão "Feito" escondido no treino de outro dia, o destaque do
    "Finalizar treino", o "Concluir todas" só com mais de uma série e os dois botões do ramo com convite da entrada (o
    M13 cobria só o ramo sem convite). Pela regra, sem mutante a guarda fica sem prova.
  - **Correção:** mutantes M14 a M19 de `mutations/DEV-0340.json`, um por guarda e um por variante do ramo com convite.
    Para cada `find` caber numa linha e ser único, os botões da entrada passaram a usar `disabled={opening}`. Na mesma
    rodada, o "Desfazer" que falha no meio do lote e o que fica desabilitado durante outro registro ganharam teste e os
    mutantes M20 a M24, e o 404 das instruções, o aviso de indisponível, com os mutantes M25 a M27.
  - **Prevenção:** antes do PR, listar toda condição que o diff acrescentou na tela (`if`, ternário de `variant`, `&&`
    de exibição, comparação de tamanho) e conferir que cada uma tem um mutante. Com dois ramos que repetem o mesmo
    botão, um mutante por variante em cada ramo.
- **Revisão:** Code Review e QA do PR #672 (CHANGES_REQUESTED no HEAD `23d9a26`) · **PR:** #672
  - **Impacto:** o "só celular" do cartão "Seu dia" valia sempre que faltavam sono e FC de repouso. O dia vazio mostrava
    "Ainda sem dados de hoje." junto com o texto do relógio, e o relógio que manda só a FC média caía na grade do
    celular dizendo que faltava relógio. O Code Review apontou como LOW; o QA reprovou o critério 2.
  - **Correção:** "só celular" passou a exigir passos ou distância e nenhum dado de sono ou de coração. Ganharam teste o
    dia vazio, só passos, só distância e só a FC média, e cada termo tem o seu mutante (M41 a M44). A limpeza do erro
    depois de um resumo lido ganhou o mutante M45.
  - **Prevenção:** condição de tela escrita pela ausência ("não há X nem Y") também precisa do lado positivo ("há Z").
    Antes do PR, testar o estado vazio e o dado parcial (só um campo de um objeto) contra cada texto condicional.
- **Revisão:** Code Review do PR #674 (CHANGES_REQUESTED no HEAD `bf4db36`, MEDIUM e LOW) — DEV-0324 · **PR:** #674
  - **Impacto:** o painel "Saúde" tinha teste para o leitor de tela e o modo escuro do gráfico (critério 4) e para as
    regras de exibição, mas nenhum mutante tirava o `accessibilityRole="image"` nem o `accessibilityLabel`, trocava a
    cor do tom, o filtro das FCs que não vieram, a ordem das atividades, o maior dia do resumo, o "ligado/desligado" do
    "Quem vê" ou o desvio da seção Saúde. O teste do aceite procurava "ligado" e "desligado" soltos, e trocá-los não
    derrubava nada. A falha dos aceites deixava o "Quem vê" mudo, sem erro nem "Tentar de novo" (LOW).
  - **Correção:** mutantes M38 a M48 de `mutations/DEV-0324.json`. O teste do "Quem vê" confere cada aceite ao lado do
    seu profissional, o da FC confere a ausência das métricas que não vieram, e o bloco ganhou o carregando e o erro,
    com o `who.error` no "Tentar de novo".
  - **Prevenção:** antes do PR, procurar no componente cada `accessibility*`, cada cor escolhida por ternário, cada
    `sort`/`filter`/`reduce` de exibição e cada desvio de renderização, e dar a cada um o seu mutante. Estado que
    alterna entre dois textos é conferido junto do item a que pertence, não solto na tela. Toda leitura assíncrona da
    tela tem os três estados (carregando, erro, dado) e entra no "Tentar de novo".
- **Revisão:** QA do PR #671 (CHANGES_REQUESTED no HEAD `55afd08`) · **PR:** #671
  - **Impacto:** o critério dizia que o `icon` do app tem 1024 px, e o PR citava o `appIcon.test.ts` como prova. O teste
    conferia só o caminho e a existência do arquivo, então um PNG de outro tamanho passaria. O Code Review apontou como
    LOW; o QA reprovou o critério 1.
  - **Correção:** o teste lê largura e altura do cabeçalho IHDR do PNG apontado pelo `app.json` (1024 no ícone, 432 no
    adaptativo), e o mutante M8 aponta o ícone para um PNG de 432.
  - **Prevenção:** número afirmado no critério sobre um arquivo (tamanho, dimensão, formato) tem asserção sobre o
    conteúdo do arquivo, não só sobre o nome.
- **Revisão:** Code Review e QA do PR #699, no SHA `09b927d4` (LOW no Code Review; o QA reprovou o critério 1 e deu
  INCONCLUSIVE no 3) — DEV-0356 · **PR:** #699
  - **Impacto:** a troca de "cliente" pelo termo da profissão quebrou a frase da duração do convite (ver
    `texto-com-expressao-no-jsx-guarda-o-espaco`), e nenhum teste conferia a frase. O critério 3 ("o app não diz
    cliente") tinha como prova só o inventário declarado no PR, sem nada que o QA pudesse reproduzir.
  - **Correção:** asserção da frase inteira por profissão no `clients.test.tsx` (mutante M12) e a varredura
    `apps/mobile/src/noClientWording.test.ts`, que reprova "cliente" nos textos do app fora dos comentários (mutante
    M13), em `mutations/DEV-0356.json`.
  - **Prevenção:** critério escrito como ausência ("nenhum texto diz X") tem um teste que varre o código e um mutante
    que reintroduz o X; um inventário feito à mão não é evidência.

## texto-com-expressao-no-jsx-guarda-o-espaco

**Regra:** no JSX, a quebra de linha entre texto e expressão (`{x}`) some junto com o espaço: `do{' '}` / `{termo}` /
`até` vira "do termoaté". Quando a expressão entra no meio da frase, a frase fica na mesma linha (`{termo} até`) ou o
espaço é explícito (`{' '}`), e o teste confere a frase inteira, não só o termo.

### Ocorrências

- **Revisão:** Code Review e QA do PR #699, no SHA `09b927d4` (LOW no Code Review; o QA reprovou o critério 1) —
  DEV-0356 · **PR:** #699
  - **Impacto:** a tela de convites mostrava "você deixa de ver os dados do alunoaté renovar." (ou "pacienteaté"). A
    varredura do PR procurava só "cliente" e não via a palavra colada.
  - **Correção:** `{terms.one} até renovar.` na mesma linha em `InvitationsPage.tsx`; o `clients.test.tsx` confere a
    frase inteira para o personal e a nutricionista, e o mutante M12 de `mutations/DEV-0356.json` devolve a quebra de
    linha. Os outros arquivos do PR foram conferidos pela árvore do TypeScript (texto e expressão vizinhos com quebra
    no meio): só sobraram rótulos ao lado de campo em `flex` com `gap`, que não formam frase.
  - **Prevenção:** ao trocar uma palavra fixa por uma expressão no meio de uma frase de JSX, conferir o texto
    renderizado com a frase inteira no teste; o Prettier pode quebrar a linha depois da expressão, então a frase vai
    na mesma linha da expressão ou o espaço é explícito.

## leitura-assincrona-nao-vence-a-escolha

**Regra:** valor lido de forma assíncrona na abertura (armazenamento do aparelho, API) só preenche o estado se a pessoa
ainda não mudou aquele valor na tela. Uma escolha feita antes de a leitura terminar vence; a leitura que chega depois é
descartada. O teste segura a leitura com uma promessa resolvida à mão, faz a escolha e só então resolve.

### Ocorrências

- **Revisão:** Code Review do PR #442, no SHA `1b86d72` (LOW, resolvido na rodada) — DEV-0219 (#415) · **PR:** #442
  - **Impacto:** no app, quem escolhesse o tema no Perfil antes de terminar a leitura do tema guardado via a escolha
    ser trocada pelo valor antigo. A escolha nova continuava gravada e só aparecia ao reabrir o app.
  - **Correção:** o `ThemeProvider` marca a escolha feita na tela (`useRef`) e ignora a leitura que chega depois. O teste
    da corrida e o mutante M11 provam a guarda.
  - **Prevenção:** todo `useEffect` que preenche estado com uma leitura assíncrona confere se o estado já foi mudado
    pela pessoa desde que a leitura começou.
- **Revisão:** Code Review do PR #539, no SHA `e894de3` (LOW, resolvido na rodada) — DEV-0253 (#467) · **PR:** #539
  - **Impacto:** no histórico do app, a página de "Carregar mais" pedida com um filtro e entregue depois da troca de
    filtro entrava na lista do filtro novo, com treinos que não batiam com ele e o contador de página errado.
  - **Correção:** a lista, o total e a página ficam num estado só, com a chave do filtro; a página que chega com outra
    chave é descartada. O teste segura a página com uma promessa, troca o filtro e só então a entrega (mutante M8 de
    `mutations/DEV-0253.json`).
  - **Prevenção:** a guarda vale também para as leituras seguintes ("Carregar mais", paginação), não só para a primeira.

## configuracao-nativa-confere-o-que-o-teste-simula

**Regra:** quando o teste simula um valor que o sistema do aparelho entrega (esquema claro ou escuro, permissões,
orientação), um teste à parte confere a configuração do app (`app.json`) que decide se o sistema entrega esse valor de
verdade. A simulação prova o código; só a configuração prova o comportamento no aparelho.

### Ocorrências

- **Validação:** QA do PR #442, no SHA `413a9a9` (INCONCLUSIVE no critério 3) — DEV-0219 (#415) · **PR:** #442
  - **Impacto:** o `app.json` fixava `"userInterfaceStyle": "light"`. Num aparelho real, o `useColorScheme` devolveria
    sempre o claro, e o padrão "de acordo com o aparelho" nunca ficaria escuro. Os testes passavam porque simulavam o
    `useColorScheme`.
  - **Correção:** `"automatic"` no `app.json` e o teste "configuração do app", que lê o arquivo e recusa chave por
    plataforma que vença a geral, com o mutante M14.
  - **Prevenção:** ao simular um gancho do sistema (`useColorScheme`, permissões), procurar no `app.json` a chave que o
    controla e cobri-la com teste no mesmo PR.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #663, no SHA `7df0349e` (MEDIUM e LOW) — DEV-0321 (#615) · **PR:** #663
  - **Impacto:** a configuração de "só leitura" dos dados de saúde no `app.json` (`NSHealthUpdateUsageDescription:
    false`, `background: false`, só permissões `READ_*` e o `expo-health-connect` fora dos plugins) tinha asserção, mas
    nenhum mutante: o PR não provava que o teste pega uma escrita ou a leitura em segundo plano (ADR-019, itens 4 e 10).
    Na mesma rodada, a tela afirmava "tem permissão" no iPhone, onde o HealthKit não revela a recusa.
  - **Correção:** mutantes M23 a M26 de `mutations/DEV-0321.json`, um por linha do `app.json` (o texto de escrita, o
    segundo plano, um `WRITE_STEPS` e o `expo-health-connect` acrescentados). O texto de conectado passou a depender de
    `reportsDenial` da `HealthPlatform`, com um teste por texto e os mutantes M30 e M31.
  - **Prevenção:** a configuração nativa que o teste confere é guarda como o código: cada chave do `app.json` com
    asserção ganha o seu mutante no mesmo PR, com âncora única de uma linha. O texto de um estado simulado só afirma o
    que a plataforma de fato informa.

## acao-que-envia-consentimento-depende-da-caixa

**Regra:** todo botão que envia `consent: true` fica desabilitado com a caixa de consentimento desmarcada, inclusive
os que aparecem depois do primeiro envio (uma confirmação, uma segunda oferta). O estado da caixa pode mudar entre o
primeiro toque e o segundo; o aceite explícito (FR-11, LGPD) é o que está na tela no momento do envio.

### Ocorrências

- **Revisão:** Code Review do PR #456, no SHA `766124c` (MEDIUM) — DEV-0227 (#429) · **PR:** #456
  - **Impacto:** depois do 409, a pessoa podia desmarcar o consentimento e tocar em "Trocar de personal": o app
    mandava `consent: true` sem a confirmação visível.
  - **Correção:** o botão de troca usa `disabled={!agreed || busy}`, como o "Aceitar"; o teste desmarca a caixa e
    confere que a troca não sai. Mutante M9 de `mutations/DEV-0227.json`.
  - **Prevenção:** ao acrescentar um botão que reenvia um pedido com consentimento, copiar a condição do botão
    original e testar com a caixa desmarcada.

## dado-auxiliar-nao-impede-a-tela

**Regra:** quando a tela lê de outro serviço só um dado auxiliar (um aviso, uma trava de interface) e a regra de verdade
está na API do serviço principal, a falha da leitura auxiliar não impede a tela de abrir. Ela assume o padrão que deixa a
API decidir, e a API explica a recusa.

### Ocorrências

- **Revisão:** Code Review do PR #495, no SHA `b1f0233` (LOW) — DEV-0256 (#470) · **PR:** #495
  - **Impacto:** "Minha ficha" passou a ler os vínculos do client-service num `Promise.all` com as fichas do training;
    com o client-service fora do ar, a tela não mostrava nem a ficha.
  - **Correção:** a leitura dos vínculos cai em "sem personal" na falha, e o teste confere a tela editável; mutante M12
    de `mutations/DEV-0256.json`.
  - **Prevenção:** ao juntar leituras de serviços diferentes numa tela, decidir para cada uma o que acontece quando ela
    falha, e testar a falha da que não é essencial.
- **Revisão:** Code Review do PR #496, no SHA `441ac52` (LOW) — DEV-0244 (#451) · **PR:** #496
  - **Impacto:** o mesmo vale no backend. A gravação do e-mail para o aviso rodava depois do aceite, do perfil e do
    convite, fora da transação deles. Uma falha dela respondia 500 com a operação principal já gravada, e repetir o aceite
    daria 409.
  - **Correção:** `AccountContacts.remember` registra a falha sem dado pessoal e não a propaga; teste
    `aFailureToStoreTheEmailDoesNotFailTheRequest` e mutante M49 de `mutations/DEV-0244.json`.
  - **Prevenção:** um complemento gravado depois do caso de uso (um e-mail, um contador, uma métrica) não transforma em
    erro um pedido que já foi atendido.

## conteudo-gerado-por-css-entra-no-nome-acessivel

**Regra:** texto desenhado por `::before` ou `::after` (`content`) entra no nome acessível do campo quando o nome vem
do conteúdo de um `<label>` que envolve o campo (especificação accname). Texto só visual, como a unidade dentro de um
campo que o rótulo já diz, usa o texto alternativo vazio (`content: attr(x) / ''`), com a declaração sem ele antes,
como reserva para o navegador que não entende a forma nova. O jsdom não calcula pseudo-elemento: o teste confere a
regra de CSS, não o nome acessível.

### Ocorrências

- **Revisão:** Code Review do PR #499, no SHA `abe1252` (LOW, resolvido na rodada) — DEV-0260 (#474) · **PR:** #499
  - **Impacto:** a unidade do `NumberInput` vinha de `after:content-[attr(data-unit)]`. Nos campos envolvidos por
    `<label>` (avaliação, alimento, filtro de inatividade), um leitor de tela num navegador real podia anunciar
    "Peso (kg) kg". O PR dizia que a unidade ficava fora do nome acessível, e o teste no jsdom não pegava o erro.
  - **Correção:** a regra `[data-unit]::after` do `index.css`, fora de camada, com `content: attr(data-unit)` e depois
    `content: attr(data-unit) / ''`; o `ui.test.tsx` confere as duas declarações e a ordem, com os mutantes M36 e M37
    de `mutations/DEV-0260.json`.
  - **Prevenção:** antes de afirmar algo sobre o nome acessível, conferir se o campo recebe o nome de um `aria-label`
    ou do conteúdo do `<label>`, e se há conteúdo gerado por CSS dentro dele.

## campo-filtrado-devolve-o-cursor

**Regra:** campo controlado que descarta parte do que a pessoa digita (letra num campo numérico, máscara) devolve o
cursor para a posição equivalente no texto limpo. Sem isso, o React grava o valor de volta e o cursor pula para o fim.
O teste digita no meio do texto (`initialSelectionStart`) e confere `selectionStart` e o próximo caractere.

### Ocorrências

- **Revisão:** Code Review do PR #499, no SHA `1d80c4c` (LOW, resolvido na rodada) — DEV-0260 (#474) · **PR:** #499
  - **Impacto:** no `NumberInput`, a letra digitada no meio de "1250" sumia, mas o cursor ia para o fim. O próximo
    dígito entrava no lugar errado.
  - **Correção:** o `onChange` calcula a posição no texto limpo (o que sobra do trecho antes do cursor) e a restaura
    depois de o React gravar o valor; teste no `ui.test.tsx` e mutante M41 de `mutations/DEV-0260.json`.
  - **Prevenção:** ao filtrar texto num campo controlado, testar a digitação no meio do texto, não só no fim.

## foco-automatico-vale-uma-vez

**Regra:** foco automático num elemento recém-criado (`autoFocus`, foco por estado) vale uma vez só. O estado que pede o
foco é limpo na primeira mudança seguinte e em toda troca de contexto (aba, rota, painel), porque o `autoFocus` do React
dispara a cada montagem: a linha que monta de novo rouba o foco de onde a pessoa estava. O teste repete o caminho de
teclado (adicionar, trocar de aba pelas setas e voltar) e confere onde o foco ficou.

### Ocorrências

- **Revisão:** Code Review (LOW) e QA (CHANGES_REQUESTED no critério 1) do PR #506, no SHA `f42bdca` — DEV-0264 (#478) ·
  **PR:** #506
  - **Impacto:** depois de adicionar um exercício pela busca, voltar para a aba montava a linha de novo e as séries dele
    tomavam o foco da aba, quebrando a navegação por setas; mover o exercício podia dar o foco a outro.
  - **Correção:** o `added` do `PlanEditorPage` é limpo em toda mudança da ficha e em toda troca de aba; testes do
    caminho de teclado e de mover, mutantes M31 e M32 de `mutations/DEV-0264.json`.
  - **Prevenção:** ao usar `autoFocus` por estado, escrever junto o ponto em que o estado é esquecido e testar a volta
    ao mesmo lugar pelo teclado.

## referencia-aria-aponta-para-o-que-existe

**Regra:** atributo ARIA que aponta para outro elemento por id (`aria-controls`, `aria-labelledby`, `aria-describedby`) só
leva o id quando o elemento está no DOM. Quando só um painel é renderizado, só a aba aberta aponta para ele. O teste
confere o atributo na aba aberta e a ausência dele nas outras.

### Ocorrências

- **Revisão:** Code Review do PR #506, no SHA `8fa0551` (LOW, resolvido na rodada) — DEV-0264 (#478) · **PR:** #506
  - **Impacto:** todas as abas da ficha tinham `aria-controls` para o painel da sua divisão, mas só o da aba aberta
    existia; o leitor de tela anunciava um controle para um elemento ausente. Na mesma revisão: o `showErrors` estava
    declarado depois do retorno antecipado do `accessEnded`, e o `onError` de uma mutação daquela renderização
    lançaria `ReferenceError`; e o nome da aba usava 15 px, fora da escala do guia.
  - **Correção:** `aria-controls` só na aba aberta, `showErrors` antes do retorno antecipado e `text-base`; asserções no
    `plans.test.tsx` e mutantes M33 e M34 de `mutations/DEV-0264.json`.
  - **Prevenção:** ao renderizar só o conteúdo selecionado, conferir cada id referenciado; função usada por callback
    assíncrono fica antes de qualquer `return` antecipado do componente.

## erro-por-posicao-acompanha-a-estrutura

**Regra:** erros guardados pela posição na lista (`divisions[1].items[0].sets`) são esquecidos ou reindexados em toda
mudança de estrutura: mover, duplicar e remover. Senão a mensagem e a marca de erro passam a apontar outro item. O teste
provoca o erro, faz cada operação e confere que a marca saiu.

### Ocorrências

- **Revisão:** Code Review do PR #506, no SHA `71e7d9a` (LOW, resolvido na rodada) — DEV-0264 (#478) · **PR:** #506
  - **Impacto:** depois de uma validação com erro, mover ou remover uma divisão deixava "(com erro)" e as mensagens na
    divisão errada até o próximo salvar; o que ia para a API não mudava.
  - **Correção:** `restructure` e `restructureDivision` no `PlanEditorPage` esquecem os erros em toda mudança de
    estrutura de divisão e de exercício; teste "mover, duplicar ou remover esquece os erros…" e mutantes M35 a M41 de
    `mutations/DEV-0264.json`.
  - **Prevenção:** ao acrescentar uma operação que muda a ordem ou a quantidade de itens de um formulário com erros por
    posição, passar por um único ponto que trata os erros.

## sem-o-dado-a-tela-nao-afirma-ausencia

**Regra:** enquanto uma leitura não voltou, ou quando ela falhou, a tela diz "carregando" ou "não foi possível carregar" e
nunca o texto de vazio ("nenhuma avaliação", "nenhuma ficha"). O vazio só aparece com a resposta em mãos. Número com
regra de exibição (o esperado fracionado da DEV-0188) segue a mesma regra em todo lugar da tela que o mostra. O teste
segura a resposta (pendente) e simula o erro, e confere o texto de cada cartão.

### Ocorrências

- **Revisão:** Code Review do PR #516, no SHA `dbaa3f0` (dois LOWs, resolvidos na rodada) — DEV-0265 (#479) · **PR:** #516
  - **Impacto:** os cartões de resumo da evolução diziam "Nenhuma avaliação com peso." e "Nenhuma ficha publicada no
    mês." enquanto carregavam e com o vínculo encerrado; e "Treinos no mês" mostrava "0 de 0,4 esperados" no começo do
    mês, quando o cartão de aderência ao lado já escondia a fração.
  - **Correção:** o `Summary` recebe o estado da leitura; o cartão do mês só mostra o número com 1 treino esperado ou mais;
    testes de carregamento, de erro e do começo do mês e mutantes M25 a M29 de `mutations/DEV-0265.json`.
  - **Prevenção:** todo bloco de "vazio" é condicionado a `data` presente, não à falta de `data`.
- **Revisão:** Code Review do PR #522, no SHA `3230a3e` (LOW, resolvido na rodada) — DEV-0262 (#476) · **PR:** #522
  - **Impacto:** se a leitura de um alimento falhasse, o painel do total do dia dizia "Carregando…" para sempre e mostrava
    o "faltam N" calculado com o total parcial.
  - **Correção:** o painel recebe a falha (`foods.some(isError)`), diz que o total está incompleto e só mostra o quanto
    falta com o total completo; teste com o alimento respondendo 500 e mutantes M22 a M24 de `mutations/DEV-0262.json`.
  - **Prevenção:** "carregando" só enquanto a leitura está pendente; falhou, a tela diz que falhou.

## a-tela-garante-o-que-escreve

**Regra:** texto da tela que promete uma ordem ou uma condição ("mais antigo primeiro") vem garantido pela própria tela
(ordenar) ou pelo teste de contrato da API citado no PR. Id que entra num caminho de URL vai codificado
(`encodeURIComponent`), e ação que precisa do id não aparece sem ele.

### Ocorrências

- **Revisão:** Code Review do PR #518, no SHA `87d4ccf` (LOWs, resolvidos na rodada) — DEV-0269 (#486) · **PR:** #518
  - **Impacto:** a fila do admin dizia "mais antigo primeiro" usando a ordem da resposta sem conferir; o id do profissional
    ia cru no caminho do POST e virava `//registration` sem id; e o erro do POST não tinha teste.
  - **Correção:** a fila ordena por `createdAt`, o id vai com `encodeURIComponent`, os botões somem sem id, e há teste do
    POST com erro; mutantes M15 a M17 de `mutations/DEV-0269.json`.
  - **Prevenção:** ao escrever na tela uma promessa sobre os dados, apontar no código ou no teste quem a cumpre.

## tecla-tratada-cancela-o-padrao-do-navegador

**Regra:** a tecla que a tela trata (Esc, Enter, setas) num campo cancela o comportamento nativo do navegador
(`preventDefault`) quando os dois conflitam. Exemplos: o Esc num `type="search"` apaga o texto, e o Enter dentro de um
`<form>` envia o formulário. O jsdom não reproduz esses padrões, então o teste confere que o evento saiu cancelado
(`fireEvent` devolve `false`), e não só o efeito da tela.

### Ocorrências

- **Revisão:** Code Review do PR #524, no SHA `306c976` (LOW, resolvido na rodada) — DEV-0261 (#475) · **PR:** #524
  - **Impacto:** no combobox de alimento do plano alimentar, o primeiro Esc com a lista aberta fecharia a lista e, no
    Chrome, também apagaria o que a nutricionista digitou. O padrão do WAI-ARIA prevê só fechar.
  - **Correção:** o Esc cancela o padrão quando a lista está aberta. O `foodPicker.test.tsx` confere o evento cancelado
    com a lista aberta e não cancelado com ela fechada, com os mutantes M15 e M16 de `mutations/DEV-0261.json`.
  - **Prevenção:** ao tratar uma tecla num campo, conferir o que o navegador faz com ela naquele tipo de campo.

## nome-acessivel-comeca-pelo-rotulo-visivel

**Regra:** campo com rótulo visível tem o nome acessível começando por esse texto (WCAG 2.5.3, "Label in Name"). Um
`aria-label` vence o `<label>` no nome acessível: quando ele é preciso para distinguir campos repetidos, começa pelo
texto visível e acrescenta o contexto. Quem usa controle por voz chama o campo pelo que vê.

### Ocorrências

- **Revisão:** Code Review do PR #524, no SHA `1d9b02e` (LOW, resolvido na rodada) — DEV-0261 (#475) · **PR:** #524
  - **Impacto:** o combobox ganhou o rótulo visível "Alimento", mas o `aria-label` ("Buscar alternativa para…") vencia o
    rótulo, e dizer "Alimento" no controle por voz não achava o campo.
  - **Correção:** o nome passou a ser "Alimento: " seguido do contexto (a refeição ou o alimento da alternativa). Os
    testes buscam o campo pelo nome novo, com o mutante M17 de `mutations/DEV-0261.json`.
  - **Prevenção:** ao pôr um rótulo visível num campo que já tinha `aria-label`, conferir o nome acessível que sobra.

## rotulo-do-botao-engole-o-conteudo

**Regra:** no React Native, `Pressable` é acessível por padrão, e o `accessibilityLabel` substitui todo o texto de
dentro dele no leitor de tela. Um cartão inteiro tocável com o rótulo só do título esconde os valores e o que abre
dentro dele. O rótulo leva o que o cartão mostra de essencial, e o conteúdo que abre fica fora do botão, como irmão.

### Ocorrências

- **Revisão:** Code Review do PR #539, no SHA `e894de3` (MEDIUM) — DEV-0253 (#467) · **PR:** #539
  - **Impacto:** o cartão de recorde virou botão com o rótulo do nome do exercício. O leitor de tela dizia só
    "Agachamento livre, botão, recolhido", sem a maior carga, o 1RM nem o histórico aberto. Antes, o cartão era uma
    `View` e o texto era lido.
  - **Correção:** o rótulo leva o nome, a maior carga, o 1RM e, fechado, o resumo das marcas anteriores
    (`recordLabel`); o histórico aberto saiu do botão. Os testes buscam o botão pelo nome completo e conferem que as
    marcas não estão dentro dele (mutantes M12 e M13 de `mutations/DEV-0253.json`).
  - **Prevenção:** ao trocar uma `View` por `Pressable`, conferir o nome acessível que sobra; teste com
    `getByText` não pega isso, porque olha a árvore de texto, não o nome acessível.

## papel-acumulado-le-o-servico-do-vinculo

**Regra:** a mesma conta pode ser personal e nutricionista, e a lista de clientes junta os vínculos dos dois tipos sem
dizer de qual é cada um. Tela que lê um dado de cliente num serviço (treino ou dieta) trata o 404 de "sem vínculo neste
serviço" como ausência do dado, e não como serviço indisponível. O teste cobre um usuário com os dois papéis e um
cliente vinculado por um papel só.

### Ocorrências

- **Revisão:** QA do PR #538, no SHA `a63940c` (CHANGES_REQUESTED no critério 3; o Code Review tinha dado LOW) —
  DEV-0259 (#473) · **PR:** #538
  - **Impacto:** na home, quem é personal e nutricionista tinha a adesão de todos os clientes lida no training-service.
    O cliente só paciente voltava 404, e o indicador mostrava "Indisponível agora" com os serviços no ar.
  - **Correção:** `linkedPercent` (`features/home/homeRules.ts`) devolve "sem percentual" no 404 de acesso, e a home lê o
    treino e, sem percentual lá, a dieta. O teste com os dois papéis tem os mutantes M20 a M22 de
    `mutations/DEV-0259.json`.
  - **Prevenção:** ao ler dado de cliente por papel, perguntar o que acontece com quem tem os dois papéis.
- **Revisão:** Code Review do PR #538, no SHA `def984f` (LOW, resolvido na rodada) — DEV-0259 (#473) · **PR:** #538
  - **Impacto:** quem é personal e nutricionista do mesmo cliente tem dois vínculos com ele. "Clientes ativos" contava
    vínculos, não pessoas, e as listas e as queries da adesão repetiam a chave.
  - **Correção:** `uniqueClients` (`features/home/homeRules.ts`) deixa um item por cliente nos números, na adesão e nos
    parados; os acompanhamentos que vencem seguem por vínculo, com o `linkId` como chave. Mutantes M24 a M27 de
    `mutations/DEV-0259.json`.
  - **Prevenção:** contagem de "clientes" sobre a lista de vínculos junta por `clientId` antes de contar.

# ADR-019 — Dados de saúde no health-service, em totais diários por métrica, com aceite por profissional

- **Status:** aceita (decisões do Tito em 29/11/2026 e 08/12/2026; o prazo de guarda do item 9 é decisão do Agent,
  para revisão do Tito)
- **Data:** 09/12/2026
- **Tarefa:** DEV-0314 (#608), épico E15; decisões da DEV-0204 (#388)

## Contexto

O cliente registra no FitHub o treino, as refeições e o peso, mas a atividade do dia, o sono e o coração ficam no app
de saúde do aparelho: o Apple Saúde (HealthKit) no iPhone e o Health Connect no Android. Qualquer relógio ou pulseira
escreve nesses apps. O Tito decidiu ler esses dados para cruzar com o que só o FitHub tem (adesão ao treino e à dieta,
proteína e peso), sem integrar relógio nenhum direto (PRD, `NON-GOAL-04` revisto e seção 9.15).

Três fatos técnicos moldam a decisão:

- **Não há API de servidor.** O HealthKit e o Health Connect só são lidos de dentro do app, no aparelho, com a
  permissão do usuário. O backend nunca busca o dado na Apple ou no Google.
- **O Expo Go não carrega os módulos de saúde.** O app passa a ter um development build (DEV-0321).
- **As lojas revisam o uso.** A Apple revisa o HealthKit, e o Google Play pede a declaração das permissões do Health
  Connect. As duas proíbem usar o dado para publicidade, vendê-lo ou compartilhá-lo fora do que o usuário aceitou.

Pela LGPD, dado de saúde é sensível (art. 5º, II, e art. 11): o tratamento precisa de consentimento específico e
destacado, para finalidade determinada, e só do necessário para ela (art. 6º, III).

## Decisão

1. **Serviço novo, `health-service`, com banco próprio** (DEV-0315), no padrão dos outros (ADR-001, ADR-002): domínio
   sem Spring nem JPA, Flyway, resource server do Keycloak, outbox e consumo idempotente (ADR-003), atrás da borda em
   `/api/health/**`.

2. **Projeções por eventos** (DEV-0316). O serviço consome os eventos que já existem e não publica nada novo nesta
   fase:
   - os vínculos ativos (cliente, profissional e o tipo dele: personal ou nutricionista);
   - o Plus do cliente, com a data até quando vale;
   - as contas excluídas, como lista de bloqueio.

   Cada consumidor tem a fila própria, e evento antigo não sobrescreve o mais novo.

3. **Só totais por dia, nunca amostra** (DEV-0318). Uma linha por (cliente, dia, métrica), com o dia no fuso do
   aparelho, como o app o soma. As métricas são:

   | Métrica | Valor do dia |
   |---|---|
   | Passos | total |
   | Distância | total, em metros |
   | Calorias ativas | total, em kcal |
   | Sono | duração total e a duração de cada estágio (leve, profundo, REM, acordado) |
   | Frequência cardíaca | média, mínima, máxima e a de repouso |
   | Atividades | por tipo de atividade, a duração somada e quantas sessões |

   O app soma as amostras no aparelho. O servidor valida as faixas: nenhum valor negativo, passos até 200 mil, sono
   até 24 h, frequência cardíaca entre 20 e 250, nenhum dia futuro.

4. **Sincronização só pelo app** (DEV-0318, DEV-0322):
   - o app manda um lote de até 31 dias em `PUT /me/health/days`;
   - o lote regrava cada métrica presente no dia, então o reenvio não duplica e uma exclusão feita no app de saúde
     aparece no FitHub;
   - métrica ausente no lote não apaga a que já estava;
   - a primeira conexão lê 30 dias, e cada sincronização seguinte relê os últimos 7;
   - ela acontece ao abrir o app, no máximo a cada 15 minutos, e pelo botão de atualizar, sem segundo plano;
   - nada é escrito no app de saúde.

   Se o cliente sincroniza de dois aparelhos, o último envio do dia vale.

5. **Aceite por profissional** (DEV-0317), separado do consentimento do vínculo (FR-11):
   - o serviço guarda um aceite por vínculo (`link_id`), com o estado, a versão do termo dos dados de saúde e quando
     mudou. Entre os vínculos ativos, cada par (cliente, profissional) tem um vínculo só, então é um aceite por
     profissional; e um vínculo novo, mesmo com o mesmo profissional, tem id novo e começa desligado sem depender da
     ordem dos eventos (DEV-0317);
   - o vínculo novo começa com o aceite desligado, e o cliente liga ou desliga cada um em `/me/health/consents`, sem
     encerrar o vínculo;
   - o encerramento do vínculo desliga o aceite pela projeção, e um vínculo novo, por convite, começa desligado;
   - o vencimento não gera evento: a leitura confere a data do vínculo na projeção (como o training e o nutrition
     desde a DEV-0240) e nega o acesso depois dela. A renovação dentro dos 30 dias (FR-64) é o mesmo vínculo, então o
     acesso volta com o aceite como o cliente o deixou;
   - ligado, o aceite cobre todos os totais guardados, inclusive os de antes dele; desligado, o profissional não vê
     nenhum;
   - toda mudança fica auditada.

6. **Leitura do profissional** (DEV-0319) em `/clients/{id}/health/summary`. Ela exige o vínculo ativo na projeção e o
   aceite ligado, e cada leitura entra na auditoria de acesso (NFR-03). O serviço corta os campos pelo tipo de
   profissional, e o corte não fica para a tela:
   - **personal:** todos os dados de saúde. Nada de nutrição existe no health-service (BR-03);
   - **nutricionista:** só os totais do dia (passos, calorias ativas e sono). Ela não recebe as atividades, a
     frequência cardíaca nem o aviso de coração.

   Como ficou na DEV-0319:
   - **tipo:** vem do vínculo na projeção (`professional_type`), não do token. Só o `PERSONAL_TRAINER` recebe tudo;
     qualquer outro tipo recebe o corte da nutricionista, que também tira a distância. O token só precisa do papel
     `personal` ou `nutritionist`;
   - **ordem das respostas:** sem vínculo ativo dentro da data, 404, igual para o cliente que não existe; com o
     vínculo e o aceite desligado (ou nunca ligado), 403 "Dados de saúde não liberados", porque o profissional já sabe
     do vínculo; depois, o limite do grátis (403 "Limite do plano grátis");
   - **auditoria:** só a leitura que devolve o resumo grava uma linha em `professional_access_log` (V8), no padrão do
     training e do nutrition: profissional, cliente, recurso (`HEALTH_SUMMARY`), período e quando, nunca o valor. A
     leitura negada e a do próprio cliente não entram. O registro vai para o `/me/export` (`accessLog`), fica 6 meses
     e continua depois da exclusão da conta até o prazo (ADR-012, item 6), por isso fica fora da lista de exclusão do
     titular.

7. **Painéis compostos por quem mostra.** O app e a web montam o bloco "Cruzando com o FitHub" chamando cada serviço
   pelo próprio endpoint:
   - os treinos feitos vêm do training-service;
   - a adesão à dieta e a proteína estimada vêm do nutrition-service (DEV-0325);
   - o peso vem do client-service;
   - os dados de saúde vêm do health-service.

   Nenhum serviço chama outro de forma síncrona (ADR-001), e a falha de um não derruba o painel dos outros (NFR-06).

   Como ficou a parte do nutrition na DEV-0325:
   - **rotas:** `GET /me/progress/nutrition/daily?period=` (cliente, todos os planos dele) e
     `GET /clients/{clientId}/progress/nutrition/daily?period=` (nutricionista com vínculo ativo, só os planos dela),
     com as janelas e o limite do grátis do item 8. Basta o vínculo ativo: a adesão e o plano já são da nutricionista
     vinculada no nutrition (BR-02), e o aceite dos dados de saúde fica no health-service, que o nutrition não
     consulta;
   - **personal:** 403, porque as rotas são do papel `nutritionist`, como as outras da evolução da dieta (BR-03);
   - **proteína estimada:** pelas refeições marcadas e pela quantidade da versão do plano em que foram registradas. A
     parcial conta meia porção, ou a quantidade informada (DEV-0255); a alternativa escolhida vale a quantidade e a
     proteína dela; a não feita conta zero; a sem marcação e a refeição livre (só o desvio, sem alimento) não entram.
     Dia sem refeição marcada fica sem o número. Como a proteína do alimento é obrigatória (na TACO, "Tr" e "NA" valem
     0), não há estimativa parcial por alimento sem valor;
   - **adesão:** a mesma da evolução da dieta (DEV-0092), feitas sobre prescritas no dia; dia sem plano em vigor fica
     sem ela. Nas 12 semanas, a proteína do bloco é a média dos dias com refeição marcada e a adesão soma o bloco;
   - **auditoria:** cada leitura da nutricionista grava `DAILY_NUTRITION` em `professional_access_log` (V24), sem os
     valores.

8. **Plano e avisos calculados na leitura** (DEV-0319, DEV-0320):
   - no grátis, o resumo libera só a última semana. O mês e as 12 semanas respondem com o motivo do bloqueio, no
     padrão do E17 (403, título "Limite do plano grátis" e a explicação no `detail`), também para o profissional que
     lê um cliente do grátis. O plano é o da projeção do direito: Plus até o último dia do vínculo ou antes do fim do
     Plus, como no training e no nutrition. Os avisos também são do Plus (DEV-0344, decisão do Tito em 13/12/2026):
     no grátis, `alerts` vem vazio, para o cliente e para o profissional, e eles nem são calculados;
   - **janelas** (DEV-0319), terminando hoje no calendário de São Paulo, o mesmo "hoje" da sincronização: `week` são
     os últimos 7 dias e `month` os últimos 30, um total por dia; `12w` são 12 blocos de 7 dias corridos, o último
     terminando hoje. Não é a semana ISO: assim todo bloco tem 7 dias e o da semana atual não fica pela metade. O dia
     do aparelho que já é amanhã em São Paulo (fusos a leste) só entra no dia seguinte;
   - **agregação** (DEV-0319): no bloco, passos, distância, calorias ativas e atividades (minutos e sessões por tipo)
     são somados; o sono é a média por dia com sono, cada estágio contando só os dias em que veio; a frequência
     cardíaca é a média das médias e das de repouso, com a menor mínima e a maior máxima. As médias do período são
     por dia e contam só os dias com a métrica; nas atividades, os minutos de cada tipo divididos pelos dias com as
     atividades sincronizadas (o dia sincronizado sem atividade conta como zero). As médias são arredondadas para o
     inteiro mais próximo. Dia sem dado fica sem a métrica, nunca com zero. A resposta traz também o último envio do
     app (`lastSyncedAt`), de qualquer dia;
   - os quatro avisos são regras fixas, sem IA (`NON-GOAL-03`). Eles comparam o cliente com a média das 4 semanas
     anteriores dele mesmo, e os limiares ficam no README do serviço. Como ficou na DEV-0320:
     - **limiares:** sono (`SLEEP_BELOW_NORMAL`), média dos últimos 3 dias 15% abaixo da base; atividade
       (`ACTIVITY_BELOW_NORMAL`), média diária de passos da semana 30% abaixo da base; frequência cardíaca de repouso
       (`RESTING_HEART_RATE_HIGH`), média dos últimos 3 dias 10% acima da base; dados parados (`DATA_STALE`), nenhuma
       sincronização há 3 dias, pelo `lastSyncedAt`. O limiar exato já dá o aviso (limite inclusivo);
     - **janelas:** terminam ontem em São Paulo, porque hoje ainda está em andamento e distorceria os passos. Os 3
       dias e a semana (7 dias) terminam ontem, e a base são os 28 dias antes da semana. A leitura alcança, por isso,
       os 35 dias antes de hoje, em qualquer período, só no Plus; no grátis, só a semana;
     - **médias e base:** por dia, só dos dias com a métrica. Com menos de 14 dias com a métrica na base, o aviso
       dela não sai, e sem dia com a métrica na janela também não; base com média zero não dá aviso de queda. Os
       dados parados não dependem da base, e o cliente que nunca sincronizou não os recebe;
     - **contrato:** `alerts` sempre presente, vazio sem aviso, com `type`, `current` e `baseline` (médias por dia,
       arredondadas; ausentes nos dados parados). A nutricionista recebe os de sono, passos e dados parados, com os
       valores, e nunca o de frequência cardíaca. A auditoria da leitura continua com uma linha, sem os valores;
   - nada disso é gravado: muda a regra, muda a resposta.

9. **Guarda por 13 meses** (decisão do Agent, para revisão do Tito):
   - cada total diário é apagado 13 meses depois do dia a que se refere, por uma tarefa diária do serviço;
   - as telas usam no máximo 12 semanas, e a base dos avisos mais 4 semanas. Os 13 meses cobrem isso com folga e
     deixam espaço para uma comparação com o mesmo mês do ano anterior sem novo aceite;
   - guardar mais, sem nenhuma tela que use, fere a necessidade (LGPD, art. 6º, III), e a fonte continua no aparelho;
   - a exclusão da conta apaga tudo na hora, totais e aceites, e o serviço guarda a lista de ids para reaplicar a
     exclusão depois de uma restauração (ADR-012, itens 1 e 4, que apontam para cá);
   - a auditoria de leitura segue os 6 meses do ADR-012, item 6;
   - a exportação (FR-62) leva o que estiver guardado.

10. **Sem uso fora da finalidade.** Os dados de saúde não vão para publicidade, não são vendidos nem compartilhados
    fora dos profissionais aceitos e não entram em métricas de produto, como exigem as lojas. A política de privacidade
    e o termo dizem isso (DEV-0328).

## Alternativas consideradas

- **Guardar no client-service, junto do perfil de saúde:** rejeitada. O volume e o ritmo (lotes diários) são outros, o
  aceite por profissional é uma regra que o client-service não tem, e uma falha na sincronização não pode afetar
  perfil, vínculo e convite (NFR-06).
- **Guardar cada amostra:** rejeitada pelo Tito em 29/11/2026. Multiplica o volume e a exposição do dado sensível, e
  nenhuma tela usa a amostra.
- **Sincronizar em segundo plano:** rejeitada pelo Tito. Pede permissão extra, gasta bateria e complica a revisão das
  lojas, e o cliente abre o app todo dia para treinar ou comer.
- **Um aceite só para todos os profissionais:** rejeitada pelo Tito. O cliente pode querer mostrar ao personal e não
  à nutricionista, e o aceite único some quando o vínculo troca.
- **Compor o painel no servidor (um serviço chamando os outros):** rejeitada. Fere o ADR-001 e junta numa resposta
  dados que a BR-03 separa.
- **Guardar enquanto a conta existir:** rejeitada. Guarda por anos um dado sensível que nenhuma tela usa.
- **Guardar só 16 semanas (o que as telas usam):** rejeitada por ora. Uma visão anual pediria um novo aceite e a
  reimportação de um histórico que o aparelho já pode não ter.

## Consequências

- Um serviço a mais no compose, na borda, no CI, no OpenAPI e no `@fithub/api-types` (DEV-0315). A ENGENHARIA passa a
  listar cinco serviços quando ele existir.
- O app ganha o development build e quatro dependências de produção aprovadas pelo Tito em 08/12/2026
  (`expo-dev-client`, `@kingstinct/react-native-healthkit` com `react-native-nitro-modules`, `react-native-health-connect`
  e `expo-health-connect`). O teste no iPhone espera a conta Apple Developer (DEV-0112).
  **Nota (DEV-0321):** o `expo-health-connect` foi incorporado ao `react-native-health-connect` (v4 em diante) e ficou
  obsoleto; os dois juntos quebram o build Android com a mesma classe nativa. O plugin do próprio
  `react-native-health-connect` o substitui, e o app usa três das quatro dependências aprovadas.
- Um termo novo, com versão própria, em `docs/00-oficial/legal/` (DEV-0317), e a política de privacidade revista
  (DEV-0328).
- A DEV-0318 ganha a tarefa diária que apaga os totais com mais de 13 meses.
- O lançamento nas lojas passa pela revisão do HealthKit e pela declaração do Health Connect, com o
  [roteiro da DEV-0328](../lojas/dados-de-saude.md).
- **O que se perde:** sem amostra, não há gráfico de hora em hora nem a frequência cardíaca de um treino específico.
  Isso pediria um novo ADR.

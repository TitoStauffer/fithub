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

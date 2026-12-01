# Aprendizados — documentação legal

Política de privacidade, termos de uso e termo de consentimento (`docs/00-oficial/legal/`).

## versao-do-termo-vem-da-api

**Regra:** quem aceita um termo versionado (tela, seed, script, teste de ponta a ponta) manda a versão que a API
devolveu na consulta, nunca um literal. Ao subir a versão de um termo, procure o literal da versão anterior em todo o
repositório (`git grep '"v2"'`), não só nos testes do serviço: `infra/`, `tools/` e os apps também aceitam termos.

### Ocorrências

- **Revisão:** Code Review do PR #450, no SHA `d689f74` (ponto não verificável, confirmado pelo autor) — DEV-0242 (#447)
  · **PR:** #450 (correção do seed) e o PR da DEV-0240 (registro do aprendizado, pedido no Code Review do SHA `dc5be1b`)
  - **Impacto:** o seed do ambiente local (`infra/dev-seed/seed.mjs`) aceitava o vínculo com `termsVersion: 'v2'`
    fixo. Com o termo na v3, o aceite do seed passaria a receber 409 e o ambiente local subiria sem os vínculos de
    exemplo. O CI não roda o seed, então nenhum teste pegaria.
  - **Correção:** o seed lê `termsVersion` em `POST /invitations/lookup`, como a tela de aceite.
  - **Prevenção:** esta regra; a busca pelo literal da versão anterior faz parte da tarefa que sobe a versão do termo.

## politica-lista-todo-tratamento

**Regra:** a política de privacidade e o termo de consentimento listam **todo** dado pessoal que o produto trata,
inclusive o que o profissional registra sobre o cliente (restrições, observações) e o que é derivado (recordes). Antes de
escrever ou mudar esses textos, percorra o `estado-atual.md` serviço por serviço e confira cada dado guardado contra a
tabela "Que dados tratamos". Funcionalidade nova que guarda dado pessoal atualiza a política na mesma entrega.

### Ocorrências

- **Revisão:** relatório INCONCLUSIVE do Code Review no PR #287 (SHA `237b51e`) — DEV-0103 (#95) · **PR:** #287
  - **Impacto:** a política e o termo omitiam as restrições alimentares (DEV-0080) e de mobilidade (DEV-0058), dados de
    saúde registrados pelo profissional, e os recordes (DEV-0068). O texto seria publicado sem informar um tratamento
    de dado sensível que já existe.
  - **Correção:** as três linhas entram na tabela da política e no "Além do escopo do termo", com quem registra e quem
    vê cada uma (BR-03).
  - **Prevenção:** esta regra; a varredura pelo `estado-atual.md` faz parte da escrita do texto legal.

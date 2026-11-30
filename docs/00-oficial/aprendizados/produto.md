# Aprendizados — produto

PRD, regras de negócio e backlog (`docs/00-oficial/PRD.md` e `docs/00-oficial/BACKLOG.md`).

## regra-nova-conferida-contra-o-documento

**Regra:** ao escrever uma regra nova no PRD (FR, BR ou tabela), confira-a contra as regras, as tabelas e as jornadas
que já existem no documento, inclusive as que o mesmo PR acrescenta. Regra geral ("nunca limita o acesso") e tabela
de detalhe ("últimos 90 dias") que se contradizem deixam a tarefa de implementação escolher uma leitura sozinha. Antes
do PR, procure no PRD as palavras-chave de cada regra nova (acesso, histórico, limite, prazo) e leia cada trecho que
aparecer.

### Ocorrências

- **Revisão:** Code Review do PR #441, no SHA `eea6588` (MEDIUM: CHANGES_REQUESTED) — DEV-0223 (#425) · **PR:** #441
  - **Impacto:** a tabela do grátis x pago limitava o "histórico e gráficos" a 90 dias, mas o FR-62 e a BR-16, do mesmo
    PR, diziam que o plano nunca limita o acesso ao que é do cliente, como a BR-06 e o GOAL-05. A DEV-0234 implementaria
    uma das leituras sem saber qual vale, num tema de acesso do titular aos próprios dados (LGPD).
  - **Correção:** a tabela separa os gráficos e as análises (90 dias no grátis) da lista dos registros (completa em
    qualquer plano), e o FR-62 e a BR-16 dizem o mesmo.
  - **Prevenção:** reler, antes do PR, cada trecho do PRD que trata do mesmo assunto da regra nova. Na primeira rodada
    do mesmo PR, o FR-64 já tinha divergido do BR-05 pelo mesmo motivo.

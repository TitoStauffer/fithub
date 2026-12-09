# Tradução do exercises-dataset

Junta e confere a tradução para o português dos nomes e passos do
[exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (texto MIT; decisões no
[ADR-018](../../docs/00-oficial/adr/ADR-018-midia-dos-exercicios.md)). O resultado são as partes versionadas
`services/training-service/src/main/resources/catalog/exercises-dataset.pt-BR.N.json`, com o aviso de licença no
`NOTICE` ao lado. O serviço não baixa nada, e as partes não trazem mídia nem caminho de mídia.

Cada parte tem até 290 KB, um item por linha, para caber no que o Code Review lê por PR (500 KB de arquivos-fonte e
350 mil caracteres de diff).
Por isso a tradução entrou em três PRs: a parte 1 na DEV-0313, a 2 na DEV-0335 e a 3 na DEV-0336.

Cada item tem o id do conjunto, o nome original (`nameEn`, para conferência), o nome em português e os passos em
português, na ordem do original. A importação (DEV-0207) monta as instruções do catálogo com os passos numerados.

## Como a tradução foi feita (DEV-0313)

1. O [glossário](../../services/training-service/glossario-exercicios.md) fixa uma tradução para cada termo de
   movimento, equipamento, posição e pegada, no jargão de academia do Brasil.
2. O `data/exercises.json` de um clone do conjunto, numa pasta fora do repositório, foi dividido em lotes, traduzidos
   pelo agente seguindo o glossário, sem custo de API.
3. O `merge.cjs` junta os lotes e só grava se tudo passar: todo id do conjunto traduzido uma vez, nenhum campo vazio,
   o mesmo número de passos do original, nomes únicos (os repetidos ganham "(variação N)" na ordem do id) e os
   tamanhos da tabela `exercise` (nome até 120, instruções até 4000).

```bash
node tools/exercises-dataset/merge.cjs <clone>/data/exercises.json <pasta dos lotes> \
  services/training-service/src/main/resources/catalog
```

## Correções de nome

Correção da revisão (do Tito ou de um personal indicado por ele) entra direto na parte versionada, por PR. Rodar o
`merge.cjs` de novo com as partes já existentes mantém o que está nelas e só refaz a conferência e a divisão; sem a pasta
dos lotes, que fica fora do repositório, as partes gravadas são a fonte. O `merge.test.cjs` cobre cada guarda da
conferência e roda no CI. O
`ExerciseDatasetTranslationTest` do training-service confere o formato no CI.

# ADR-018 — Catálogo e mídia dos exercícios pelo exercises-dataset, com os GIFs num bucket público sem listagem

- **Status:** aceita (decisão do Tito em 08/12/2026)
- **Data:** 08/12/2026
- **Tarefa:** DEV-0206 (#390), épico E16

## Contexto

O catálogo de exercícios vem do wger (ADR-010, DEV-0054), que traz pouca mídia: só imagem com licença explícita, aberta
fora do app por link. O personal monta a ficha sem ver o movimento, e o cliente treina sem ele.

O E16 nasceu com a compra do pacote do exercisedb.io (DEV-0205). No refinamento de 08/12/2026, o Tito trocou a fonte
para o [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset): 1.324 exercícios com nome, categoria,
equipamento, músculos, passos em 10 idiomas (nenhum em português) e um GIF de 180×180 por exercício. O conjunto
parece ser o mesmo do ExerciseDB clássico.

O repositório tem duas licenças, lidas em 08/12/2026 (`LICENSE` e `NOTICE.md`):

- **Texto (MIT):** nomes, categorias, equipamento, músculos e instruções. O uso comercial, a modificação, a tradução e a
  redistribuição são livres, desde que o aviso MIT acompanhe.
- **Mídia (© Gym visual):** os GIFs e as miniaturas são da Gym visual (https://gymvisual.com/). O dono do repositório
  tem permissão por escrito para redistribuí-los no repositório dele, em 180×180, com a atribuição
  "© Gym visual — https://gymvisual.com/". O `NOTICE.md` avisa que clonar o repositório não dá licença da mídia. Os
  termos da Gym visual pedem licença própria para quem reusa.

O Tito negocia a licença da mídia (DEV-0205, #389) e escolheu desenvolver texto e GIF juntos.

## Decisão

1. **Fonte do catálogo:** o exercises-dataset. A importação (DEV-0207) é reexecutável pelo par (fonte, id externo). O
   wger fica desligado, para não duplicar exercício: os exercícios dele sem ficha são arquivados, e os que estão em
   ficha continuam.
2. **Texto em português no repositório:** a tradução (DEV-0313) fica versionada no training-service, com o aviso MIT
   do conjunto num `NOTICE` ao lado. O texto em inglês entra só como referência para conferir a tradução.
3. **Os GIFs nunca entram no repositório**, que é público: a importação os lê de um clone do conjunto fora dele e os
   grava no bucket. Nenhum caminho de mídia, URL ou arquivo do conjunto vai para o Git.
4. **GIF em produção só com a licença por escrito** (DEV-0205). Até lá, a importação de produção roda com a mídia
   desligada (DEV-0207), e o texto entra sozinho. O deploy é sempre pedido do Tito, que confere a licença antes.
5. **Um bucket próprio, `fithub-exercise-media`, servido sem credencial e sem listagem.** A mídia não é dado pessoal,
   ao contrário das fotos de evolução e do prato, que ficam em buckets privados com URL pré-assinada de 5 minutos. O
   app e a web carregam muitos GIFs, e a mesma URL serve para todos e fica em cache.
   - O training-service tem uma identidade S3 só para esse bucket (`TRAINING_S3_*`), a única que grava.
   - A identidade `anonymous` do SeaweedFS tem só `Read` no bucket: lê um objeto pelo nome e não lista. Sem a
     listagem, ninguém descobre os nomes nem baixa o conjunto inteiro pelo nosso servidor, como pede a licença.
   - Cada GIF é gravado com um UUID aleatório como nome (`<uuid>.gif`), que não dá para adivinhar. O nome muda quando o
     arquivo muda.
   - A borda (Traefik em produção, nginx no local) só leva ao S3 um `GET` ou `HEAD` de
     `/fithub-exercise-media/<uuid>.gif`, com `Cache-Control: public, max-age=31536000, immutable`. A raiz do bucket e
     qualquer escrita sem credencial não chegam a ele.
   - O cabeçalho de cache do Traefik vale também para as respostas de erro, porque o middleware não distingue o
     status. Por isso a importação (DEV-0207) só grava no exercício o caminho da mídia depois do upload confirmado: o
     app nunca pede um GIF que ainda não existe. No nginx local, o cache vai só nas respostas de sucesso.
6. **Atribuição:** o exercício guarda a licença e o autor da mídia (como no ADR-010), e o app e a web mostram
   "© Gym visual" junto do GIF (DEV-0208 e DEV-0209).
7. **Importação (DEV-0207, decisões do Agent na ausência do Tito, para revisão):**
   - O caminho do GIF vai no mesmo campo `mediaUrl` do exercício, como `/fithub-exercise-media/<uuid>.gif`, relativo
     ao domínio da API, e não como URL completa: o dado não depende do domínio nem do ambiente. Só o item importado
     aceita esse caminho (domínio e `ck_exercise_media_https`, refeita na V25); o exercício próprio continua só com
     link `https`. O contrato da API diz isso na descrição do campo.
   - O texto leva a licença `MIT` e o autor do aviso MIT do conjunto; a mídia, a licença `Gym visual` e o crédito
     "© Gym visual — https://gymvisual.com/".
   - O grupo muscular vem só do músculo alvo do conjunto; os secundários encheriam a busca por grupo. O FitHub não tem
     grupo "outro", então alvo fora da tabela pula o item (hoje os 19 alvos estão na tabela). Equipamento fora da
     tabela ou acessório sem equivalente vira `OTHER`.
   - O GIF sobe uma vez: o exercício que já tem o caminho o mantém nas reexecuções, porque cada envio ganharia um nome
     novo e deixaria o anterior órfão no bucket. Trocar um GIF exige limpar o caminho antes.
   - O wger é aposentado dentro da mesma execução, depois do conjunto inteiro e só se ele foi lido sem falha: os
     exercícios dele que não estão em nenhuma ficha (item ou alternativa, qualquer versão) ganham `archivedAt` e saem
     da busca, como o exercício próprio arquivado; a V25 passa a permitir arquivar o catálogo importado. A importação
     do wger fica desligada também no ambiente local, porque ligada ela desarquivaria esses exercícios.
   - A produção roda a importação uma vez, por um override do compose só na execução (roteiro no `infra/README.md`),
     sem mudar o `docker-compose.prod.yml`.

## Alternativas consideradas

- **URL pré-assinada, como nas fotos:** cada pedido geraria uma URL diferente, sem cache no aparelho nem na borda,
  e o servidor assinaria centenas de URLs por tela. A proteção que ela dá não faz falta para um arquivo que não é
  dado pessoal.
- **Servir os GIFs pelo training-service:** gastaria memória e threads do serviço com arquivo estático, sem ganho de
  segurança sobre a leitura direta do S3 sem listagem.
- **Manter o wger e somar o conjunto:** duplicaria exercícios com nomes parecidos na busca do personal.
- **Comprar o pacote do exercisedb.io:** a fonte de 29/11. O conjunto novo tem o mesmo conteúdo, com o texto já livre,
  e a mídia depende da mesma negociação de licença.

## Consequências

- O app mostra o GIF com o `expo-image`, porque a `Image` do React Native não anima GIF no Android. A dependência
  foi aprovada pelo Tito em 08/12/2026, no refinamento do E16, junto com as do E15 (DEV-0208).
- O `.env` da produção ganha `TRAINING_S3_ACCESS_KEY` e `TRAINING_S3_SECRET_KEY`, obrigatórios no compose: o próximo
  deploy exige criá-los antes.
- `prod.test.mjs` confere a identidade, a leitura anônima só com `Read`, a rota e o cache; `prod-smoke.test.sh` prova
  com o SeaweedFS de verdade a leitura sem credencial, a listagem recusada e o isolamento entre as identidades.
- Se a licença não vier, o catálogo fica com o texto em português e sem GIF, e o bucket vazio não expõe nada.
- A resolução é 180×180, a única do conjunto: boa no app e nas listas da web, pequena para uma tela grande.

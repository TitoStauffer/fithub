# Aprendizados — operação (backup e restauração)

Scripts e procedimentos que mexem nos dados de produção (`infra/backup/`).

## estado-salvo-sobrevive-a-falha

**Regra:** num procedimento que apaga e regrava dados, o que é salvo antes para ser regravado depois fica num lugar
durável e só sai depois do sucesso. Nada de pasta temporária apagada por `trap ... EXIT`. Regrave o mais cedo possível,
logo depois de cada passo, e não só no fim. Toda leitura que decide o que salvar falha de forma explícita: no shell,
dentro de um `if` o `set -e` não vale, e a falha do comando vira "falso" em silêncio.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #314, no SHA `d55c5d3` (HIGH e MEDIUM) — DEV-0108 (#100) · **PR:** #314
  - **Impacto:** a restauração guardava a lista `deleted_account` atual numa pasta temporária apagada na saída, e só a
    regravava depois de restaurar todos os bancos. Qualquer falha no meio apagava a lista, e quem excluiu a conta
    depois do backup sumia dela: o dado sensível voltava sem como reaplicar a exclusão. Uma falha ao ler a lista
    virava "banco sem lista", em silêncio.
  - **Correção:** a cópia fica em `BACKUP_DIR/restore-<backup>-<agora>/` e só sai com tudo restaurado. A lista volta
    logo depois de cada banco, e a leitura aborta de forma explícita.
  - **Prevenção:** esta regra e o caso de dump corrompido no `backup.test.sh`. A prova manual dos mutantes, que
    regravam só no fim e apagam a cópia na falha, está no PR.

## arquivo-com-dado-sensivel-nasce-restrito

**Regra:** script que grava dump, cópia ou exportação com dado pessoal ou de saúde define `umask 077` no início (arquivos
600, pastas 700), e o teste confere as permissões. Container que roda como root com o umask padrão (022) deixa tudo
legível para qualquer usuário do host. Cada guarda do script (validação de entrada, recusa, aborto) tem um caso no teste
que só ela derruba, provado por mutação.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #314, no SHA `0deec40` (MEDIUM e MEDIUM) — DEV-0108 (#100) · **PR:** #314
  - **Impacto:** os dumps, com perfil de saúde, avaliações e restrições, e a cópia da lista de ids excluídos saíam 0644
    e 0755 no volume da VPS (NFR-02). Cinco guardas novas da restauração não tinham teste.
  - **Correção:** `umask 077` nos dois scripts e um caso no `backup.test.sh` para cada guarda.
  - **Prevenção:** esta regra, a checagem de permissões no teste e a prova manual de 17 mutantes no PR.

## reparo-pos-restauracao-roda-so-com-marcador

**Regra:** um passo que reaplica uma exclusão (ou qualquer reparo) depois de restaurar um backup roda só quando a
restauração aconteceu, com um marcador gravado pelo procedimento de restauração e apagado no fim do reparo. Rodar
sempre, por id, apaga também o dado que o titular criou depois da exclusão. O marcador não pode depender de uma
tabela que o backup restaurado talvez não tenha: a restauração cria a tabela se faltar, e a migration dela usa
`if not exists`.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #316, no SHA `de84ecf` (MEDIUM) — DEV-0172 (#313) · **PR:** #316
  - **Impacto:** a reaplicação incondicional a cada 6 h apagaria o perfil de cliente recriado por quem também é
    profissional, e o vínculo aceito de novo, sem `VinculoEncerrado`.
  - **Correção:** a `restore.sh` grava uma linha em `restore_pending`, e os serviços reaplicam só com ela e a
    apagam no fim.
  - **Prevenção:** esta regra, o teste `withoutARestoreTheDataOfAnIdOnTheListStays` nos três serviços e os mutantes do
    marcador.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #316, no SHA `d920891` (MEDIUM) — DEV-0172 (#313) · **PR:** #316
  - **Impacto:** a `restore.sh` só gravava o marcador quando a tabela existia no banco restaurado. Num backup de
    antes da migration do marcador, o dado de saúde de quem excluiu a conta depois do backup voltaria sem
    reaplicação.
  - **Correção:** a `restore.sh` cria `restore_pending` como dono do banco antes de gravar, e as migrations usam
    `create table if not exists`.
  - **Prevenção:** o `backup.test.sh` restaura um backup sem a tabela e confere o marcador e o dono dela.

## credencial-de-producao-isolada-por-servico

**Regra:** em produção, cada serviço recebe só as credenciais do que é dele (banco, broker, storage): uma senha por usuário de banco, nunca
uma compartilhada, e nenhuma credencial de outro serviço ou do Keycloak no container. O isolamento por banco
(ADR-001) só vale se a senha também for separada. Uma guarda confere quem recebe cada senha no compose resolvido.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #322, no SHA `e4af180` (MEDIUM) — DEV-0110 (#102) · **PR:** #322
  - **Impacto:** com uma senha só para os usuários `account`, `client`, `training`, `nutrition` e `keycloak`, quem
    comprometesse um serviço lia o dado de saúde do client e a base do Keycloak, inclusive o secret que atribui papel.
  - **Correção:** uma variável de senha por usuário, lida pelo `init-databases.sh` e passada só ao serviço dono.
  - **Prevenção:** esta regra, o teste `cada usuário de banco tem senha própria, e só o dono do banco a recebe` e o
    mutante M9 de `mutations/DEV-0110.json`.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #322, no SHA `8fe606b` (2 MEDIUM) — DEV-0110 (#102) · **PR:** #322
  - **Impacto:** a mesma falha, no broker e no storage.
    - Os quatro serviços usavam o administrador do RabbitMQ. Um serviço comprometido publicaria um `VinculoAtivado`
      forjado na exchange do client e ganharia acesso a dados de outro.
    - O client e o nutrition usavam a mesma identidade S3. Cada um leria as fotos do outro, inclusive as corporais,
      sem a verificação de vínculo.
  - **Correção:**
    - um usuário do RabbitMQ por serviço (`rabbitmq/init-users.sh`), que só publica na própria exchange e só lê as
      próprias filas; o administrador fica só para a operação;
    - uma identidade S3 por serviço, só com o próprio bucket (`seaweedfs/start.sh`).
  - **Prevenção:** a regra passa a valer para toda credencial, não só para a de banco. O teste
    `cada credencial chega só ao dono e a quem a cria` cobre todos os segredos do `.env`. A fumaça confere que a
    publicação forjada e o acesso ao bucket alheio são recusados. Mutantes M11 a M14.
- **Revisão:** Code Review CHANGES_REQUESTED do PR #322, no SHA `3221b48` (MEDIUM) — DEV-0110 (#102) · **PR:** #322
  - **Impacto:** as identidades S3 só valiam no gateway. O filer, o master e o volume do SeaweedFS atendiam sem
    credencial na rede interna, e um serviço comprometido leria as fotos do outro direto pelo filer.
  - **Correção:** master, volume e filer só no loopback do container (`-ip.bind=127.0.0.1`), e só o gateway S3 na
    rede.
  - **Prevenção:** a credencial isolada vale para **todas as portas** do componente, não só para a API usada. A
    fumaça testa as portas internas a partir de outro container, e há o mutante M15.

## acesso-administrativo-testado-pelo-caminho-documentado

**Regra:** quando a borda esconde uma interface de administração, o caminho de acesso documentado (túnel SSH, porta
local) é testado de verdade: a interface tem que abrir por ele, sem redirecionar para o endereço público que a borda
bloqueia.

### Ocorrências

- **Revisão:** Code Review CHANGES_REQUESTED do PR #322, no SHA `e4af180` (MEDIUM) — DEV-0110 (#102) · **PR:** #322
  - **Impacto:** sem `KC_HOSTNAME_ADMIN`, o console do Keycloak aberto pelo túnel mandava o login para o domínio
    público, onde a borda responde 404, e o operador ficava sem administração.
  - **Correção:** `KC_HOSTNAME_ADMIN` com o endereço do túnel.
  - **Prevenção:** esta regra, a checagem do console pelo `127.0.0.1` no `prod-smoke.test.sh` e o mutante M10.

## agendador-que-se-reagenda-tem-dono-e-intervalo-positivo

**Regra:** trocar o `scheduleWithFixedDelay` por uma rodada que agenda a seguinte (para o intervalo variar com o
resultado) tira duas garantias que o executor dava sozinho, e elas voltam no código: a rodada só se reagenda no
executor que a criou e enquanto ele é o atual (senão, parar e voltar o serviço com uma rodada em curso abre uma segunda
cadeia), e o intervalo configurado é recusado na subida quando é zero ou negativo (o `schedule` aceita e repete sem
espera).

### Ocorrências

- **Revisão:** Code Review do PR #351, no SHA `4d504aa` (dois LOW) — DEV-0175 (#319) · **PR:** #351
  - **Impacto:** no `DeletedLoginPurgeScheduler` do account-service, um `stop`/`start` durante uma rodada lenta no
    Keycloak deixaria duas cadeias de rodadas; um `retry-interval` zero encheria o log com o Keycloak fora do ar.
  - **Correção:** `cycle(owner)` só agenda se `scheduler == owner`, no próprio `owner`; o construtor recusa intervalos
    que não são positivos.
  - **Prevenção:** esta regra, os testes `stoppingAndRestartingDuringARoundDoesNotOpenASecondChain` e
    `aZeroOrNegativeIntervalIsRejected` e os mutantes M4 a M7 de `mutations/DEV-0175.json`.

## valor-com-cifrao-no-env-do-compose

**Regra:** o Docker Compose interpola o `.env`: um valor sem aspas que contém `$` vira a variável com aquele nome e é
entregue vazio, sem erro (só um aviso no `compose config`). A chave da API do Asaas começa com `$`. Todo segredo que
pode ter `$` fica entre aspas simples no `.env`, o modelo (`.env.prod.example`) já mostra as aspas, e um teste confere
que o valor chega inteiro ao serviço.

### Ocorrências

- **Bug de validação:** subida do ambiente local inteiro na DEV-0181 (#331); o `compose config` avisou que a chave do
  sandbox do Asaas era uma "variável não definida" · **PR:** #361
  - **Impacto:** a chave chegava vazia ao account-service, e o checkout da assinatura falharia. Na produção, a chave é
    obrigatória no compose, que nem subiria; no ambiente local, o checkout só falharia na hora do teste.
  - **Correção:** a chave entre aspas simples no `.env` local; o `.env.prod.example` e o `.env.example` passaram a
    mostrar as aspas.
  - **Prevenção:** esta regra e o teste do `prod.test.mjs` (a chave com `$` chega inteira; sem as aspas, o compose de
    produção não sobe), com o mutante M4 de `mutations/DEV-0181.json`.

## configuracao-desligada-ainda-e-validada-na-subida

**Regra:** desligar um recurso (`enabled=false`) não impede a ferramenta de validar a configuração dele na subida. O
Grafana confere o remetente do SMTP mesmo com o envio desligado e não sobe com um endereço inválido. Um campo que só
importa quando o recurso estiver ligado recebe um padrão válido e próprio, sem ser amarrado a um campo de outro
serviço, para um erro nele nunca derrubar o que já funciona. Valide o compose de produção com os valores do smoke, não
só o de desenvolvimento.

### Ocorrências

- **Revisão:** CI do PR #374, SHA `5dc18ae` (job Local Infrastructure, smoke do compose de produção) — DEV-0192 (#373) · **PR:** #374
  - **Impacto:** com o `GF_SMTP_FROM_ADDRESS` vindo do `KEYCLOAK_MAIL_FROM` (`nao-responda@teste-smoke` no smoke, sem
    domínio de topo), o Grafana saiu na subida. Na produção, um erro de digitação nesse campo derrubaria o `otel-lgtm`
    inteiro, com os logs, as métricas e os alertas, mesmo com o e-mail desligado.
  - **Correção:** remetente próprio, `FITHUB_ALERT_EMAIL_FROM`, com o padrão válido `alertas@fithub.invalid`.
  - **Prevenção:** o `prod.test.mjs` exige o padrão próprio e válido (mutantes M8 e M9 de `mutations/DEV-0192.json`), e
    o smoke de produção roda localmente antes do push quando o compose de produção muda.

## rotina-em-lote-nao-trava-no-que-falha

**Regra:** uma rotina periódica que processa em lotes (`limit`) tira do lote seguinte o que já resolveu, e o que falha
volta depois de um tempo e atrás do que nunca foi tentado. Sem isso, um lote cheio de itens que falham sempre (um
endereço recusado, um registro inválido) volta no topo a cada rodada, e os itens novos nunca entram. Qualquer exceção
no processamento de um item conta como falha daquele item e não interrompe a rodada; a reserva não fica presa sem
desfecho.

### Ocorrências

- **Revisão:** Code Review do PR #496, no SHA `2ba2c8d` (3 LOW) — DEV-0244 (#451) · **PR:** #496
  - **Impacto:**
    - o aviso do acompanhamento liberava a reserva do envio que falhou, e ele voltava no topo da lista ordenada. Com
      100 falhas permanentes na janela, os avisos novos ficariam de fora por até 7 dias;
    - uma exceção fora da `MailException` deixava o aviso reservado sem envio;
    - o `estado-atual.md` mantinha a limitação "sem e-mail de aviso", que a própria entrega resolveu.
  - **Correção:**
    - o envio que falha grava `failed_at` e volta depois de uma hora, atrás dos nunca tentados (`order by failed_at
      nulls first`);
    - a reserva de novo limpa a falha, e qualquer exceção conta como falha;
    - a limitação saiu do vault;
    - testes `aFailedNoticeReturnsAfterTheWaitBehindTheNewOnes` e `anUnexpectedExceptionInTheSendIsAFailureToo`, com os
      mutantes de `mutations/DEV-0244.json`.
  - **Prevenção:** ao escrever uma rotina com `limit`, perguntar o que acontece com o item que falha sempre e testar um
    lote em que ele está na frente. Ao entregar algo que o `estado-atual.md` listava como limitação, procurar a
    limitação e tirá-la na mesma entrega.

## regex-do-nginx-com-chave-vai-entre-aspas

**Regra:** no nginx, a regex de um `location ~` que tem `{` ou `}` (quantificador como `{36}`) vai entre aspas. Sem
elas, o parser lê o `{` como o começo do bloco e recusa a configuração inteira, e a borda local não sobe. O teste de
texto do `prod.test.mjs` não pega isso; só o `nginx -t` do job Local Infrastructure pega. Antes do push, quando o
`nginx.conf` muda, rode o `nginx -t` num contêiner, se o Docker local estiver de pé.

### Ocorrências

- **Revisão:** CI do PR #629, SHA `32c65db` (job Local Infrastructure, `nginx -t` da borda local) — DEV-0206 (#390) · **PR:** #629
  - **Impacto:** a rota nova das mídias de exercício (`[0-9a-f-]{36}\.gif$`) sem aspas derrubou a validação da borda
    local; com o compose de desenvolvimento, nenhuma rota da borda subiria.
  - **Correção:** a regex entre aspas no `nginx.conf`, e o `prod.test.mjs` exige as aspas.
  - **Prevenção:** mutante M11 de `mutations/DEV-0206.json`, que tira as aspas e cai no `prod.test.mjs`.

## smoke-testa-pelo-caminho-que-o-servico-usa

**Regra:** o smoke exercita cada fluxo pelo caminho que o serviço usa de verdade. A gravação do serviço no S3 vai por
dentro da rede (`S3_ENDPOINT`), e a borda só leva até o S3 o que vem de fora, como as URLs pré-assinadas e a leitura das
mídias. Testar a gravação pela borda mede a regra da borda, não a credencial.

### Ocorrências

- **Revisão:** CI do PR #629, SHA `f740206` (job Local Infrastructure, smoke do compose de produção) — DEV-0206 (#390) · **PR:** #629
  - **Impacto:** o smoke criava o bucket das mídias pela borda; como a borda só leva `GET`/`HEAD` de `<uuid>.gif` (de
    propósito), o `PUT` voltou 502 e o job falhou, sem testar a identidade do training.
  - **Correção:** as gravações e o 403 cruzado das mídias rodam com um curl na rede do contêiner do SeaweedFS, e o
    smoke confere à parte que a borda não leva gravação de mídia até o S3.
  - **Prevenção:** ao criar um bucket novo, decida primeiro por onde cada lado (serviço, navegador, anônimo) chega a ele
    e escreva o smoke por esse caminho.

## servico-novo-entra-em-toda-lista

**Regra:** serviço novo entra em toda lista de serviços da infraestrutura (bancos, usuários e exchanges do broker,
rotas, deploy, alertas), e cada lista tem uma guarda que a confere contra os serviços do compose. Troca feita por
`sed` ou script em lote é conferida linha a linha depois: a substituição que não casa não dá erro.

### Ocorrências

- **Revisão:** Code Review do PR #639, no SHA `0675609` (LOW, APPROVED) — DEV-0315 (#609) · **PR:** #639
  - **Impacto:** a regex das exchanges que cada serviço lê no `rabbitmq/init-users.sh` ficou sem o `health`, porque o
    `sed` que a trocaria não casou com o `\.` escapado. Nenhum serviço conseguiria ligar uma fila à `fithub.health`
    em produção, e o erro só apareceria quando o primeiro consumidor dela subisse.
  - **Correção:** o `health` na regex e a guarda no `prod.test.mjs` que confere cada serviço na regex de leitura e
    nos dois laços do script (prova manual na seção de testes do PR).
  - **Prevenção:** esta regra. Depois de uma troca em lote, `grep` do valor novo em cada arquivo tocado antes do
    commit.

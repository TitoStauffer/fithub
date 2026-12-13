# web

App web do profissional (personal e nutricionista), DEV-0020. Esqueleto: as telas chegam com as
histórias do E1 em diante.

| Peça                                   | Versão             | Para quê                                                                         |
| -------------------------------------- | ------------------ | -------------------------------------------------------------------------------- |
| React + Vite + TypeScript              | 19.3 / 8.3 / 6.0   | App e build                                                                      |
| TanStack Query                         | 5.107              | Dados do servidor: cache, estados de carregando e erro, nova tentativa           |
| keycloak-js                            | 26.2               | Login (Authorization Code + PKCE), renovação de token e logout                   |
| React Router                           | 8.5                | Rotas e rota protegida por papel                                                 |
| shadcn/ui (Tailwind 4)                 | —                  | Componentes copiados para `src/components/ui`, configurados em `components.json` |
| @fontsource-variable/plus-jakarta-sans | 5.3                | A fonte do guia no build, sem servidor de fora (DEV-0201)                        |
| lucide-react                           | 1.72               | Ícones de traço do guia (ADR-017), os mesmos do app; entrou na DEV-0209          |
| ESLint + typescript-eslint + Prettier  | 10.14 / 8.72 / 3.9 | Lint com tipos, hooks do React e formatação                                      |
| Vitest + React Testing Library         | 5.1 / 16.3         | Testes de comportamento, em jsdom                                                |

O TypeScript fica na linha 6.0 porque o typescript-eslint 8.72 aceita até `<6.1`.

## Comandos

Na raiz do monorepo (Node 24, pnpm do `packageManager`):

```sh
pnpm install
pnpm --filter web dev         # http://localhost:5173
pnpm --filter web lint        # ESLint (sem avisos) e Prettier
pnpm --filter web typecheck
pnpm --filter web test        # Vitest; JUnit em reports/junit.xml para a guarda do CI
pnpm --filter web build       # typecheck e build em dist/
```

**APIs no `pnpm dev` (DEV-0156):** o servidor do Vite repassa `/api/<serviço>` ao serviço local sem o prefixo
(`src/devProxy.ts`), como o Traefik em produção: `/api/account` vai à porta 8081, `/api/client` à 8082,
`/api/training` à 8083, `/api/nutrition` à 8084 e `/api/health` à 8085. O `.env.development` aponta as APIs para esses caminhos. Com a web e
as APIs na mesma origem, nenhum serviço precisa de CORS. O Keycloak continua em `http://localhost:8080`, que aceita a
origem da web pelo client `fithub-web`.

O CI (job `Apps`) roda lint, typecheck, testes, build e a guarda de teste pulado. Teste pulado precisa
da issue no nome: `it.skip('motivo DEV-xxxx', ...)`.

## Produção (DEV-0176)

A imagem `apps/web/Dockerfile` gera os estáticos e serve num nginx sem privilégio, na porta 8080, atrás do Traefik
(ADR-014). Contexto de build: a raiz do repositório.

```sh
docker build -f apps/web/Dockerfile -t fithub-web .
sh apps/web/image.test.sh   # constrói, confere o usuário sem root e o que o nginx serve
```

- **Endereços:** o build usa caminhos, `VITE_KEYCLOAK_URL=/auth` e `VITE_*_API_URL=/api/<serviço>`.
  `src/lib/config.ts` resolve cada caminho na origem da página, e a mesma imagem serve qualquer domínio. No
  `pnpm dev`, as APIs vão pelo proxy do Vite (seção Comandos).
- **Rotas do app:** caminho sem arquivo volta para o `index.html`, que vai sem cache. Os assets com hash no nome
  vão com cache longo.
- **Caminhos de outros serviços:** `/api`, `/auth` e os buckets que chegarem à web dão 404, não o index.
- O CI constrói e testa a imagem no PR e publica no GHCR a cada merge, junto com as dos serviços.

## Estrutura

```
src/
├── main.tsx              QueryClientProvider, AuthProvider, roteador e montagem
├── App.tsx               rotas: início público e /app protegida por papel
├── components/ui/        componentes do shadcn/ui (button)
├── features/<area>/      telas e chamadas de API por área, com os testes ao lado
├── features/auth/        sessão com o Keycloak, rota protegida e useApiFetch
├── lib/config.ts         URLs do Keycloak e das APIs (variáveis VITE_*)
├── lib/http.ts           fetch autenticado (Bearer, nova tentativa no 401)
├── lib/utils.ts          cn() para classes do Tailwind
└── test/setup.ts         matchers do jest-dom e limpeza entre testes
```

`features/status` é o exemplo do padrão de dados. Ele consulta o health público do account-service
(`VITE_ACCOUNT_API_URL`, padrão `http://localhost:8081`) e mostra carregando, disponível ou indisponível,
com a ação de tentar de novo. A segurança é do backend: o front só exibe o que a API autoriza.

## Login e sessão (DEV-0027)

O app usa o client `fithub-web` do realm `fithub` (`VITE_KEYCLOAK_URL`, padrão `http://localhost:8080`;
suba o Keycloak pelo compose de `infra/`). A decisão dos papéis e dos clients está no ADR-007.

- **Rotas:** `/` é pública; `/app` exige sessão e o papel `personal` ou `nutritionist`. Sem sessão, a
  rota leva ao login e volta para a página pedida. Sem o papel, leva ao `/onboarding` (DEV-0031).
- **Onboarding (DEV-0031):** `/onboarding` exige só a sessão. Sem cadastro de profissional, mostra o
  formulário (tipo e registro CREF/CRN com UF), com a validação da API repetida no navegador; depois
  do cadastro, `reloadSession()` pede um token novo para trazer o papel e a pessoa entra em `/app`. Com
  o cadastro feito e o papel ainda pendente no Keycloak, a tela oferece "Entrar na área do
  profissional" para tentar de novo.
- **Falhas de sessão (DEV-0146):** só a recusa do Keycloak encerra a sessão. Sem rede, a sessão
  continua e o token atual é usado enquanto valer; sem token válido, `getAccessToken` lança
  `SessionUnavailableError` (mostre "sem conexão" e deixe tentar de novo). Se a API recusar até o
  token renovado, a rota protegida mostra "Sair e entrar de novo" em vez de redirecionar.
- **Tokens só em memória:** nada de token em `localStorage` ou `sessionStorage`. Para chamar uma API,
  use `useApiFetch()`: ele manda o Bearer token, renova num 401 e só aceita as origens de `apiOrigins()`.
- **Nova API do FitHub:** acrescente a origem em `apiOrigins()` (`lib/config.ts`); sem isso a chamada
  autenticada é recusada antes de sair.
- **Testes:** use `fakeAuthClient()` (`features/auth/fakeAuthClient.ts`) no `<AuthProvider>`; nenhum
  teste fala com o Keycloak.
- **Conta de teste local:** crie o usuário no console do Keycloak e atribua o papel `personal` pelo
  console, até o cadastro do profissional existir (DEV-0029).

## Clientes e convites (DEV-0043)

- **`/app`:** a home do profissional (DEV-0259): indicadores dos clientes, atalhos para convidar e para a lista, e as
  listas de quem vence em 7 dias e de quem está sem registro há mais de 7 dias. A adesão da semana vem da leitura em
  lote de cada serviço (`GET /professionals/me/clients/adherence`, DEV-0287), uma chamada para o treino e outra para a dieta.
- **`/app/clientes`:** clientes com vínculo ativo (`GET /professionals/me/clients`); cada um leva a `/app/clientes/:clientId`,
  com o perfil e a saúde vindos da API (DEV-0040). Quem decide o acesso é a API: com o vínculo encerrado, a
  próxima leitura volta 404 e a tela mostra que o acesso acabou (PRD §14).
- **Encerrar o vínculo:** pede confirmação na própria tela e volta para a lista.
- **`/app/convites`:** convida por e-mail ou gera link e código para compartilhar (só aparecem na resposta da
  criação); lista e cancela os convites pendentes; mostra e troca o código pessoal.
- **Configuração:** `VITE_CLIENT_API_URL` (padrão `http://localhost:8082`); a origem entra em `apiOrigins()`.

## Avaliação presencial e histórico (DEV-0049)

- Na tela do cliente vinculado, o histórico de avaliações mostra cada % de gordura com a origem (Pollock 3 e 7
  dobras, Marinha, bioimpedância), porque os métodos não são comparáveis (FR-19).
- **`/app/clientes/:clientId/avaliacoes/nova`:** avaliação presencial com peso, circunferências, dobras, sexo para as
  fórmulas e bioimpedância, com a validação da API espelhada. O cálculo do % é da API. Vínculo encerrado ao salvar
  mostra que o acesso acabou.

## Comparativo de fotos (DEV-0051)

- Na tela do cliente vinculado com duas avaliações ou mais, o profissional escolhe duas datas e a pose e vê as fotos
  lado a lado (FR-20). A URL pré-assinada de cada foto é pedida na hora de mostrar, sem cache; se a imagem não
  carregar (URL vencida), a tela pede uma nova uma vez e, se falhar de novo, avisa. Sem vínculo, a API responde 404 e
  a tela mostra que o acesso acabou.

## Catálogo de exercícios (DEV-0057)

- **`/app/exercicios`** (só para o papel `personal`; a nutricionista não vê o link nem a página): busca por nome com
  filtros de grupo muscular e equipamento, em páginas de 20 com o total (training-service, DEV-0055). Mostra
  carregando, vazio e erro com "Tentar de novo".
- Cada exercício mostra grupos, equipamento e instruções. O importado mostra a fonte, a licença e o autor do texto e,
  quando há mídia, a licença e o autor dela (ADR-010).
- **Mídia do exercício** (DEV-0209, ADR-018): o GIF do catálogo aparece no tamanho dele (180×180, nunca esticado) no
  catálogo, e em miniatura de 48 na busca e nos itens da ficha, sempre com "© Gym visual" junto. O endereço é a origem
  do training-service mais `/fithub-exercise-media/<uuid>.gif` (o Traefik serve o bucket); no `pnpm dev`, que só
  repassa `/api`, o GIF não carrega. Sem GIF, o lugar fica com o ícone do Lucide (pés para as pernas, braço para o tronco de cima, o
  corpo para o resto, como no app) e o nome do grupo muscular no destaque suave.
  O link de vídeo do personal (`https`) continua como "Ver vídeo ou imagem", em outra aba
  (`rel="noopener noreferrer"`).
- **Exercício próprio:** `/app/exercicios/novo` e `/app/exercicios/:id/editar`, com a validação da API espelhada
  (nome de 2 a 120, ao menos um grupo, equipamento, instruções até 4000, mídia só `https`) e o erro de campo da API
  no campo. Arquivar pede confirmação na própria tela; o arquivado sai da busca, e editá-lo responde o aviso da API.
- **Configuração:** `VITE_TRAINING_API_URL` (padrão `http://localhost:8083`); a origem entra em `apiOrigins()`.

## Editor de ficha de treino (DEV-0063)

- Na tela do aluno vinculado, a seção **Fichas de treino** (só para o papel `personal`) lista as fichas com o estado
  (rascunho, publicada, substituída), a versão e o vencimento, e leva ao editor.
- **Editor** (`/app/clientes/:clientId/fichas/nova` e `.../fichas/:planId`): nome, início, validade e até 7 treinos
  (A a G), com nome opcional. Os exercícios vêm da busca do catálogo, com séries, repetições (fixas ou faixa), carga,
  descanso, técnica, observação e até 3 alternativas; a ordem muda por subir e descer.
- A validação da API fica espelhada no navegador, e o erro de campo da API aparece no item (`divisions[i].items[j]...`).
  O alerta de restrição aparece no item e não impede salvar nem publicar (BR-11).
- **Publicar** pede confirmação e exige o rascunho salvo e um exercício em cada treino. Na ficha publicada, a tela avisa
  que salvar cria a versão seguinte e manda a versão base; se outra edição chegou antes (409), a ficha é recarregada com
  aviso. Vínculo encerrado mostra que o acesso acabou.

## Restrições de mobilidade e fichas vencendo (DEV-0064)

- Na tela do aluno vinculado, a seção **Restrições de mobilidade** (só para o papel `personal`) lista as restrições e
  permite adicionar (região do corpo + descrição de 1 a 500 caracteres), editar e remover com confirmação, com a
  validação da API espelhada e o erro de campo dela. A ficha alerta quando um exercício envolve uma dessas regiões.
- **`/app/fichas-vencendo`** (link na navegação, só para o personal): as fichas publicadas dos alunos vinculados que
  vencem nos próximos 7 dias ou já venceram, com aluno, ficha e data, as vencidas marcadas; cada uma leva ao aluno.
- A nutricionista não vê nenhuma das duas (BR-03): quem não é personal recebe "Esta área é só para o personal.".

## Alimentos da nutricionista (DEV-0079)

- `/app/alimentos` (só a nutricionista, com o link "Alimentos" no menu): busca por nome com o filtro vegano, em
  páginas de 20, mostrando os valores por 100 g (ou 100 ml), a origem (TACO, próprio ou receita própria) e a etiqueta
  vegano. O próprio tem "Editar" e "Arquivar", com confirmação; arquivado, sai da busca.
- `/app/alimentos/novo` e `/app/alimentos/:foodId/editar`: o alimento próprio (valores por 100, unidade, vegano) ou a
  receita (ingredientes pela busca, sem receitas, com a quantidade, e o rendimento). A receita mostra os valores por
  100 g calculados antes de salvar, como a API calcula. Na edição, as medidas caseiras da nutricionista.
- A validação espelha a do nutrition-service, e o erro de campo da API aparece no campo, fora do rótulo (o nome do
  campo continua só o rótulo para o leitor de tela).
- **Configuração:** `VITE_NUTRITION_API_URL` (padrão `http://localhost:8084`); a origem entra em `apiOrigins()`.

## Restrições alimentares do paciente (DEV-0086)

- Na tela do paciente vinculado, a seção **Restrições alimentares** (só para o papel `nutritionist`) lista as
  restrições com o tipo (alergia, intolerância ou preferência), a descrição e os termos, e permite adicionar, editar
  e apagar com confirmação.
- Os termos são digitados separados por vírgula. A validação espelha a da API: tipo obrigatório, descrição de 2 a 200
  caracteres e de 1 a 10 termos de 2 a 40, sem repetir. O erro de campo da API (inclusive `terms[i]` e o limite de
  30 restrições) aparece no formulário.
- O personal não vê a seção (BR-03). O plano alimentar alerta o alimento com o termo de uma alergia ou intolerância.

## Editor de plano alimentar (DEV-0085)

- Na tela do paciente vinculado, a seção **Planos alimentares** (só para o papel `nutritionist`) lista os planos com o
  estado (rascunho, publicado, substituído), a versão e o início, e leva ao editor.
- **Editor** (`/app/clientes/:clientId/planos/novo` e `.../planos/:planId`): nome, início, observação geral e até 10
  refeições, cada uma com nome, horário (HH:MM), observação e ordem por subir e descer. Os alimentos vêm da busca da
  base, com a quantidade em g (ou ml) ou a medida caseira da nutricionista e quantas; cada um tem até 2 alternativas
  com quantidade própria, sem repetir o principal.
- Os macros do item, da refeição e do dia, a diferença de cada alternativa para o principal (com sinal) e os alertas de
  alergia e intolerância vêm da API no plano salvo; com edição pendente, somem até salvar. O alerta não impede salvar
  nem publicar (BR-11).
- A validação da API fica espelhada no navegador, e o erro de campo da API aparece no item
  (`meals[i].items[j]...`). **Publicar** pede confirmação e exige o rascunho salvo e um alimento em cada refeição. No
  plano publicado, a tela avisa que salvar cria a versão seguinte e manda a versão base; se outra edição chegou antes
  (409), o plano é recarregado com aviso. Vínculo encerrado mostra que o acesso acabou.

## Evolução do aluno (DEV-0094)

- Na tela do aluno vinculado, a seção **Evolução** (só para o papel `personal`) traz, no período de 4, 8 ou 12
  semanas até hoje:
    - a aderência (treinos feitos contra os esperados, com o percentual) e os treinos finalizados por semana;
    - a maior carga e o volume do exercício escolhido, entre os que têm treino no período;
    - os recordes por exercício (maior carga e 1RM estimado), de todo o histórico; o lançado à mão pelo aluno vem
      marcado "(manual)" (FR-54, DEV-0158);
    - a evolução corporal de todo o histórico: peso, cada circunferência e o % de gordura de cada método, sem misturar
      métodos numa linha (BR-12).
- Os gráficos são uma linha em SVG próprio, sem biblioteca, e a tabela logo abaixo traz os mesmos valores para o
  leitor de tela. Sem dados, cada bloco diz o que falta; sem vínculo, avisa que o acesso acabou.

## Painel de saúde do cliente (DEV-0326)

- A aba **Saúde** da evolução do aluno (só para o papel `personal`) lê
  `GET /clients/{clientId}/health/summary?period=week|month|12w` do health-service (`src/lib/healthApi.ts`,
  `VITE_HEALTH_API_URL`, padrão `http://localhost:8085`). O resumo só é pedido com a aba aberta, porque cada leitura do
  profissional entra na auditoria.
- Período num seletor segmentado (semana, o padrão; mês; 12 semanas), a última sincronização ("Atualizado há …" ou
  "O cliente ainda não sincronizou."), os avisos por regra em texto (nota no destaque suave, nunca o código) e um
  cartão por métrica: passos, sono, calorias ativas, atividades e FC de repouso, com a média do período e as barras
  por dia (ou por bloco de 7 dias nas 12 semanas). Cada gráfico é `role="img"` com nome, descrito pelo resumo em texto
  logo abaixo; o dia sem dado fica tracejado e conta como "sem dado", nunca como zero.
- 403 "Dados de saúde não liberados": diz que o cliente não compartilhou, sem botão para pedir. 403 "Limite do plano
  grátis": mostra o `detail` da API num cartão. Os dois se distinguem pelo `title` só em `healthProblemKind`, que a
  DEV-0341 troca pelo campo `reason`. 404: o acesso acabou. Nada de nutrição no painel (BR-03).

## Evolução do paciente (DEV-0095)

- Na tela do paciente vinculado, a seção **Evolução da dieta** (só para o papel `nutritionist`) traz, no período de 4,
  8 ou 12 semanas até hoje:
    - a aderência (refeições feitas contra prescritas, com o percentual) e as refeições feitas por dia;
    - as alternativas mais usadas, com quantas vezes;
    - os desvios, do mais novo para o mais antigo, com o texto e o link para a foto do prato, que abre a URL temporária
      da API numa nova aba;
    - a evolução corporal, a mesma do painel do personal (`BodyEvolution`).
- Sem dados, cada bloco diz o que falta; sem vínculo, avisa que o acesso acabou.

## Clientes inativos (DEV-0097)

- A lista de clientes traz a última atividade de cada um (FR-59, no lugar das notificações push no MVP): o treino
  finalizado nas fichas do personal e a refeição registrada nos planos da nutricionista. Com os dois papéis na mesma
  conta, vale a mais recente.
- Quem está sem atividade há mais dias que o limite aparece como "Inativo há N dias"; quem nunca registrou, como "Sem
  atividade registrada", que também conta como inativo. O limite vai de 1 a 60 dias, com padrão 7, e fica na URL
  (`?inativos=7`); o campo acompanha a URL quando ela muda na mesma tela (voltar no navegador, link). "Só os
  inativos" filtra a lista.
- Sem a atividade (carregando ou com erro da API), a tela não marca ninguém nem afirma que não há inativos; com erro,
  avisa (DEV-0159).

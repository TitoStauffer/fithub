# ADR-021 — Painel de admin: papel `admin` com OTP, `/admin/**` em cada serviço e auditoria no serviço que age

- **Status:** aceita (escopo e regra do painel decididos pelo Tito no refinamento de 08/12/2026; a forma do OTP, a
  tabela da auditoria e as guardas são decisões do Agent, para revisão do Tito)
- **Data:** 14/12/2026
- **Tarefa:** DEV-0245 (#457), épico E20 — Painel de admin; os números do negócio (item 7) na DEV-0329 (#623); a busca
  e o detalhe da conta (item 8) na DEV-0330 (#624); o plano pago do profissional no client-service (item 9) na
  DEV-0359 (#695); a lista filtrável de usuários (item 10) na DEV-0354 (#685); o Plus de cortesia (item 12) na
  DEV-0333 (#627); o bloqueio da conta (item 13) na DEV-0334 (#628); o reenvio do convite (item 14) na DEV-0364 (#710); as telas vêm na DEV-0329 a DEV-0334 (#623 a #628) e na DEV-0354 (#685)

## Contexto

O admin já existia em pedaços: o papel `admin` do realm (ADR-007), dado à mão no Keycloak, e a conferência do registro
dos profissionais (DEV-0231, `GET` e `POST /admin/professionals/**` no account-service, com
`@PreAuthorize("hasRole('ADMIN')")`; a fila na web é a DEV-0269). No refinamento de 08/12/2026, o Tito definiu a
primeira versão do painel: números do negócio, busca de contas com o detalhe, edição dos números dos planos e ações de
suporte (Plus de cortesia, bloquear conta, reenviar convite).

A regra central do painel: **o admin nunca vê dado de saúde**. Ele vê conta, plano, assinatura, vínculo e números
agregados, e toda ação dele fica auditada. O admin é uma conta de altíssimo privilégio (bloqueia contas, concede o Plus,
muda preços): uma senha vazada não pode bastar para usá-la.

Três restrições moldam a decisão: os serviços não se chamam no caminho principal (ADR-001, ADR-003); domínio
compartilhado é proibido, e as bibliotecas são só técnicas; e o Keycloak só importa o arquivo do realm quando o realm
ainda não existe (ADR-007).

## Decisão

1. **Papel `admin` do realm, com OTP obrigatório.** O realm passa a usar o fluxo de login `fithub browser`, cópia do
   `browser` do Keycloak 26 com uma diferença: depois de e-mail e senha, um subfluxo condicional pela **condição de
   papel** (`conditional-user-role`, `admin`) exige o **OTP Form** como `REQUIRED`. Quem tem o papel e ainda não
   configurou o OTP é levado pelo próprio Keycloak a configurá-lo (ação `CONFIGURE_TOTP`) antes de terminar o login, e
   apagar o OTP pela conta só faz o próximo login pedir de novo. O subfluxo que pede o OTP de quem o configurou por
   vontade própria fica para os demais (a mesma condição com `negate`), para o admin não digitar o código duas vezes.
   O OTP é o TOTP padrão do realm (HmacSHA1, 6 dígitos, 30 s), compatível com Google Authenticator, Microsoft
   Authenticator e afins. Nenhum client do realm aceita login por senha direta (ADR-007), o único login de pessoa que
   não passaria pelo fluxo do navegador.
2. **`/admin/**` em cada serviço, só com o que é do serviço.** Cada serviço que tem dado para o painel expõe as rotas
   dele em `/admin/**` e lê só o próprio banco: o account-service, conta, plano, assinatura e pagamentos; o
   client-service, vínculos e convites; os demais, só contagens. Nenhum serviço chama outro para montar a resposta.
3. **A web compõe as telas.** A área `/admin` da web tem menu próprio e chama a API de cada serviço, como a área do
   profissional já faz. Quem não tem o papel não vê o item no menu, e a rota se passa por endereço inexistente
   ("Página não encontrada"). Isso é só o que a tela mostra: a proteção é da API.
4. **Duas guardas em toda rota de admin.**
   - **No filtro, para todo serviço:** a `java-commons` exige o papel `admin` em `/admin/**` antes de qualquer outra
     regra, mesmo que o caminho entre por engano em `fithub.security.public-paths`. Sem o papel, 403; sem token, 401.
   - **No controller:** a regra ArchUnit `adminRoutesRequireTheAdminRole`, na `java-testing`, que todo serviço já aplica
     no `ArchitectureTest`, reprova o build se um método mapeado em `/admin/**` não tiver
     `@PreAuthorize("hasRole('ADMIN')")`, no método ou na classe, ou se um `@PreAuthorize` do método trocar o da
     classe por outro. Vale para os serviços que ainda não têm rota de admin, sem nada a acrescentar quando ganharem.
5. **O que o admin nunca vê.** Nenhuma rota de admin devolve, nem em contagem por pessoa:
   - fotos de progresso e de refeição;
   - medidas, avaliações físicas e o perfil de saúde (restrições, alergias, condições);
   - treino: fichas, execuções e cargas;
   - dieta: planos alimentares, registros de refeição e consumo;
   - os dados do app Saúde (E15, ADR-019): passos, sono, frequência cardíaca, atividades;
   - o conteúdo de exportações do titular.

   Número agregado (quantas contas, quantos vínculos ativos, receita) pode, desde que sem linha de pessoa. Cada tela
   nova do épico tem um teste que confere o formato da resposta (DEV-0330), e o health-service, o training-service e o
   nutrition-service não ganham rota de admin com dado de pessoa.
6. **Auditoria das ações do admin no serviço que executa a ação**, no padrão da auditoria de acesso do profissional
   (porta no domínio, adaptador JDBC, tabela própria por migration): quem fez (o `sub` do admin), quando, o quê (a
   ação), o alvo (a conta ou o profissional, quando houver) e o valor anterior e o novo, quando houver. Grava na mesma
   transação da ação, para não existir mudança sem registro. Só ids e os valores que a ação mudou, nunca dado de saúde.
   - No account-service, `admin_action_log` (V15) e a porta `AdminAudit`. A primeira ação auditada é a conferência do
     registro (`REGISTRATION_REVIEWED`, da situação anterior para a nova), gravada só quando a situação muda.
   - As ações seguintes acrescentam a sua: a edição do catálogo dos planos (DEV-0331), o Plus de cortesia (DEV-0333) e
     o bloqueio (DEV-0334), que trazem o motivo obrigatório com a coluna que precisarem. As consultas com dado pessoal
     também ficam registradas: a busca e o detalhe da conta (DEV-0330, item 8) e a lista de usuários com os filtros
     usados (DEV-0354). A leitura fica auditada no serviço que a serve: o client-service tem a sua `admin_action_log`
     (V30), no mesmo formato, criada na DEV-0330, e o reenvio do convite (DEV-0334), que roda lá, grava nela também.
   - A auditoria do admin não tem expurgo nesta versão: são poucos registros e sem dado pessoal além dos ids. O prazo
     de guarda entra com a revisão jurídica. Ela é o registro do controlador sobre o uso do painel, não dado do
     titular: não entra na exportação nem sai na exclusão da conta, que deixam só o id, sem nada que o ligue a uma
     pessoa depois da exclusão (decisão do Agent na DEV-0330, para revisão do Tito).

7. **Números do negócio (DEV-0329, decisões do Tito em 14/12/2026 para "ativo" e as análises mensais; as demais
   regras são do Agent, para revisão do Tito).** Cada serviço expõe `GET /admin/metrics` com só contagens e somas do que
   é dele, e a tela "Números" da web junta as duas respostas. Regras de contagem:
   - **Mês:** o do calendário de America/Sao_Paulo. Um instante conta no mês em que cai em São Paulo (01/11 às 01:00
     UTC ainda é outubro). A evolução cobre os últimos 12 meses, do mais antigo ao atual, que ainda está em curso.
   - **Conta:** profissional com conta é o cadastro de profissional (account-service, `professional`); cliente com conta
     é a conta com o perfil de cliente (client-service, `client_profile`). A conta que é as duas coisas conta nas duas.
     Conta nova do mês é o cadastro ou o perfil criado no mês. A conta excluída sai do total e do mês em que nasceu.
   - **Ativo:** quem acessou o app ou a web nos últimos 30 dias: hoje e os 29 dias anteriores, em São Paulo. O acesso é
     a requisição autenticada ao client-service, que o app e a web chamam ao abrir: com o papel `client`, conta para o
     cliente (`client_last_access`, DEV-0297, só para quem tem perfil); com `personal` ou `nutritionist`, para o
     profissional (`professional_last_access`, V29 do client-service, só para quem tem o cadastro). Os dois guardam só
     o dia, com no máximo uma escrita por pessoa por dia, e a data só avança. O registro do profissional começa vazio
     na entrega e sai com o profissional.
   - **Vínculo ativo:** `ACTIVE` e dentro da data do acompanhamento (o último dia ainda conta), como nas métricas da
     DEV-0113.
   - **Assinaturas por plano:** o plano em vigor agora (`Subscription.planAt`): Profissional ou Ilimitado com o período
     pago valendo; o resto está no Início. Plus é o cliente com o Plus pago valendo (`client_plus`). **Pagantes** são os
     profissionais no Profissional e no Ilimitado e os clientes com o Plus, contados à parte dos ativos.
   - **Assinatura nova do mês:** a assinatura do Asaas (do profissional ou do Plus) que nasceu no mês. Trocar de plano
     mantém a assinatura e não conta.
   - **Receita do mês:** a soma das cobranças confirmadas no mês (`confirmed_at`), do profissional e do Plus, já
     gravadas pelo webhook, sem consultar o Asaas. A cobrança estornada sai da receita do mês em que foi confirmada.
   - **Conversão:** o profissional (do Início para pago) ou o cliente (do grátis para o Plus) cuja **primeira** cobrança
     confirmada foi no mês, mesmo que estornada depois. Quem volta a pagar depois de cancelar não converte de novo.
   - **Cancelamento:** a assinatura do Asaas (do profissional ou do Plus) que terminou no mês, por qualquer motivo: o
     cancelamento pela pessoa, a volta ao Início ou o fim dado pelo Asaas. O período já pago continua valendo e
     continua no plano até acabar.

   Os testes de integração de cada serviço (`AdminMetricsTest`) gravam os casos de borda no banco e conferem o acréscimo
   de cada número; os mutantes de `mutations/DEV-0329.json` cobrem cada condição das consultas: o mês, a janela de
   ativos, o plano em vigor, o vínculo ativo (estado, data e tipo), o estorno, a conversão e o cancelamento. As consultas
   mensais não filtram a data no SQL: o mês fora dos 12 já fica de fora na montagem da resposta.

8. **Busca e detalhe da conta (DEV-0330; decisões do Agent, para revisão do Tito).** A tela "Usuários" busca uma conta
   e abre o detalhe dela, juntando duas respostas, sem chamada entre serviços:
   - **De onde vêm nome e e-mail:** do client-service, que já guarda os dois sem chamar o Keycloak. O nome é o do perfil
     de cliente (`client_profile`) ou, sem ele, o da projeção do profissional (`professional`, do
     `ProfissionalCadastrado`); o e-mail é o `account_email` (DEV-0244), lido do token no perfil, no aceite, no código
     pessoal e no convite. A busca não consulta o Keycloak: nenhuma credencial nova e nenhuma chamada por tecla. A conta
     que nunca passou por esses pontos (sem perfil de cliente, sem cadastro de profissional e sem e-mail guardado) não
     aparece; é a conta que só fez login.
   - **Busca:** `POST /admin/accounts/search` no client-service, com o termo no corpo, para o e-mail e o nome não ficarem
     na URL (logs de acesso, histórico do navegador). Com `@`, o e-mail exato, sem diferenciar maiúsculas; sem `@`, pelo
     menos 2 letras de um trecho do nome, com `%` e `_` valendo como letras. Até 20 contas, em ordem de nome. A web só
     busca no "Buscar", nunca a cada tecla.
   - **Detalhe:** `GET /admin/accounts/{id}` nos dois serviços. O client-service manda nome, e-mail, o lado cliente
     (criação do perfil, último acesso, plano e o motivo do Plus), o lado profissional (tipo, chegada do cadastro,
     último acesso) e os vínculos, como cliente e como profissional (com quem, desde quando, até quando e o estado no
     dia: ativo, vencido ou encerrado). O account-service manda o cadastro de profissional com o plano em vigor, o
     período pago e a assinatura viva do Asaas, o Plus pago e as 10 últimas cobranças (valor, data e confirmada ou
     estornada). "Quando a conta foi criada" é a criação de cada lado no FitHub (o perfil de cliente e o cadastro de
     profissional); a criação do login no Keycloak não é guardada em nenhum serviço.
   - **Nada de saúde:** os dois detalhes e a busca só têm os campos acima; do perfil de cliente sai só o nome (nem a
     data de nascimento, o gênero, a altura ou o objetivo). Os testes de integração conferem as chaves de cada objeto da
     resposta (`containsOnlyKeys`), com o perfil de saúde gravado no caso de teste.
   - **Auditoria:** cada serviço audita o que serve, na mesma transação da leitura: o client-service grava
     `ACCOUNT_FOUND` para cada conta que aparece numa busca (o nome e o e-mail dela foram vistos) e `ACCOUNT_VIEWED`
     para o detalhe; o account-service grava `ACCOUNT_VIEWED` para a parte dele. O termo buscado não é gravado, para a
     auditoria não guardar e-mail nem nome. A conta que o client-service não conhece responde 404 sem auditoria; o
     account-service não sabe se a conta existe e sempre responde (vazio quando não tem nada dela) e audita.
   - A lista filtrável (DEV-0354) reaproveita o detalhe: a linha leva a `/admin/usuarios/{id}`.

9. **Plano pago do profissional no client-service (DEV-0359; decisões do Agent, para revisão do Tito).** A lista
   filtrável de usuários (DEV-0354) filtra e ordena ao mesmo tempo pelo ativo (client-service) e pelo plano pago do
   profissional (account-service). Sem chamada entre serviços, as duas colunas precisam estar num serviço só, e o
   client-service já é dono do ativo, do nome, do e-mail e do Plus do cliente. Por isso ele passa a consumir o
   `AssinaturaAlterada` (`account.subscription-changed.v1`, sem evento novo nem versão nova) e guarda só o fim do
   período pago (`professional_paid_plan`, V31): plano, limites, preço e cobranças continuam só no account-service.
   - **Ordem e repetição:** vale o evento mais novo pelo `occurredAt` (o do mesmo instante também, o último a chegar);
     o evento repetido não roda de novo (`fithub_processed_event`). Sem chave estrangeira para `professional`: no
     cadastro, o `AssinaturaAlterada` sai antes do `ProfissionalCadastrado`, por outra fila.
   - **Exclusão (ADR-012):** a linha sai com a conta que não tem cadastro de profissional. A conta que também é de
     profissional fica com ela, porque a exclusão do lado cliente mantém o lado profissional e a assinatura no
     account-service; a exclusão pelo profissional segue fora do MVP.
   - **Quem já existia:** a V16 do account-service apaga `plan_catalog_state`, e a subida republica o evento de todos os
     profissionais uma vez (`RepublishPlanLimits`), depois de a fila nova estar na topologia do broker (DEV-0271).
     Training e nutrition recebem os mesmos valores com um `occurredAt` mais novo e não mudam de estado.
   - A lista da DEV-0354 lê o plano pago desta projeção: pago é o `paid_until` depois de agora, como o
     `Subscription.planAt` do account-service; o plano exato (Profissional ou Ilimitado) fica no detalhe da conta.

10. **Lista filtrável de usuários (DEV-0354; o que é "Plus" no filtro e a ordem da próxima cobrança são decisões do
    Agent, para revisão do Tito).** A tela "Usuários" mostra a busca (item 8) e, abaixo dela, a lista de todas as contas
    de cliente e de profissional, sem aba: a busca acha uma conta conhecida, a lista percorre as contas. A conta que só
    tem o e-mail guardado (sem perfil de cliente nem cadastro de profissional) não tem tipo nem plano e fica só na
    busca. Duas respostas, sem chamada entre serviços:
    - **client-service, `POST /admin/accounts/list`**, com os filtros no corpo, como a busca: tipo (`CLIENT`,
      `PROFESSIONAL` ou qualquer), plano (`FREE`, `PLUS` ou `PAID`), ativo (sim, não ou qualquer) e a ordem; páginas
      de 50, a partir de 0, com "há próxima" (uma conta a mais na consulta, sem contar a lista inteira). Cada linha
      traz nome, e-mail, a criação, o último acesso, o plano do lado cliente e o tipo e o "pago" do lado profissional.
    - **Plano do cliente:** o plano em vigor, o mesmo do detalhe (`ClientEntitlement.planAt`): Plus pelo vínculo, nos
      30 dias depois do fim dele ou pago. Na consulta, é Plus quem tem um vínculo cuja cobertura (o fim do último dia de
      acompanhamento em São Paulo ou o encerramento, o que vier antes) termina depois de agora - 30 dias, ou o Plus
      pago (`client_paid_plus`) valendo; o vínculo ativo dentro do acompanhamento já cai aí. **Plano do profissional:**
      pago se o `paid_until` da projeção (item 9) é depois de agora, como o `Subscription.planAt`.
    - **Filtro de plano com e sem o tipo:** com o tipo, vale o plano daquele lado; sem o tipo, `PLUS` é o cliente com o
      Plus, `PAID` é o profissional pago e `FREE` é a conta sem o Plus e sem o plano pago.
    - **Ativo:** acessou hoje ou nos 29 dias anteriores, em São Paulo (item 7), como cliente ou como profissional; sem
      acesso registrado é inativo. **As datas da linha são da conta:** a criação mais antiga entre o perfil de cliente e
      o cadastro de profissional ("tempo de casa"), o acesso mais recente dos dois lados e, para a ordem, o fim do
      período pago mais próximo entre o Plus e o plano do profissional.
    - **Ordem:** da conta mais nova (padrão), do acesso mais recente (sem acesso, no fim) ou do fim do período pago mais
      próximo (quem nunca pagou, no fim), sempre com o id para desempatar. Limitação aceita: a ordem "próxima cobrança"
      é pelo fim do período pago do client-service, que coincide com a próxima cobrança de quem renova (ela vence no
      dia anterior); quem cancelou ou está atrasado também entra pela data do período pago.
    - **account-service, `POST /admin/accounts/billing`**, com até 50 ids no corpo (400 acima disso): para cada conta
      com cadastro de profissional ou com o Plus, o plano em vigor do profissional (Início, Profissional ou Ilimitado),
      a próxima cobrança e o atraso, do profissional e do Plus. **Próxima cobrança:** o dia anterior ao fim do período
      pago, em São Paulo (o período pago vai até o dia seguinte ao vencimento seguinte, DEV-0100), só com a assinatura
      do Asaas viva. **Atraso:** a assinatura viva sem período pago valendo, inclusive a nova que ainda não teve o
      primeiro pagamento confirmado.
    - **Auditoria:** o client-service grava `ACCOUNTS_LISTED` para cada página, sem alvo, com os filtros e a página no
      valor novo (`type=CLIENT;plan=PLUS;active=true;sort=LAST_ACCESS;page=0`, nenhum dado de pessoa), e
      `ACCOUNT_LISTED` para cada conta que a página mostrou, como o `ACCOUNT_FOUND` da busca; o account-service grava
      `ACCOUNT_LISTED` para cada conta pedida, tenha algo dele ou não, como no detalhe.
    - **Sem exportação** para planilha (decisão do Tito em 14/12/2026), para os dados pessoais não saírem do sistema.
      Os filtros e a página ficam na URL da web (`tipo`, `plano`, `ativo`, `ordem`, `pagina`), para o voltar do
      navegador e o link funcionarem; nenhum dado de pessoa vai na URL. A linha leva ao detalhe (item 8).
    - **Nada de saúde:** os testes de integração conferem as chaves de cada objeto (`containsOnlyKeys`), com o perfil de
      saúde gravado no caso de teste.
11. **Tela dos planos (DEV-0332; decisões do Agent, para revisão do Tito).** A tela "Planos" lê e troca o catálogo
    pelas rotas da DEV-0331 (`GET` e `PUT /admin/plan-catalog`), sem rota nova:
    - **Histórico:** é o `changes` do `GET` (e da resposta do `PUT`), as 20 últimas `PLAN_CATALOG_CHANGED` da
      `admin_action_log`. O texto gravado (`PlanCatalog.describe()`) já é lido de volta em números
      (`PlanCatalog.parseDescription`), então o de → para sai estruturado sem coluna nova nem migration; um endpoint
      `/history` à parte repetiria a mesma consulta. A tela calcula o de → para comparando os dois catálogos de cada
      troca e ordena pela data, sem depender da ordem da resposta.
    - **Quem:** a auditoria guarda o `sub` do admin, e o account-service não tem nome nem e-mail de pessoa (ficam no
      client-service, item 8). Buscar o nome lá seria uma leitura de conta auditada a cada abertura, só para um rótulo.
      A tela diz "Você" quando o `sub` é o da própria sessão e mostra o começo do id para outro admin; se o painel
      ganhar mais admins, o nome entra com a lista de admins, sem chamada entre serviços.
    - **Leitura sem auditoria nova:** o catálogo e o histórico não têm dado de pessoa (só números e o `sub` de quem
      trocou), então a abertura da tela não é auditada, ao contrário da busca e do detalhe da conta. A troca continua
      auditada pela DEV-0331.
    - **Mensagens:** as recusas da regra do catálogo aparecem no campo com o texto da API, que passou a dizer o nome do
      plano como a pessoa lê (Início, Profissional, Ilimitado) e "alunos ou pacientes ativos" (PRD, seção 9.2).
12. **Plus de cortesia (DEV-0333; onde mora, o fim mais distante, o motivo na exportação e os limites são decisões do
    Agent, para revisão do Tito).** Pelo detalhe da conta, o admin concede ao cliente o Plus até uma data, com motivo
    obrigatório, e pode encerrá-lo antes, também com motivo. A cortesia não gera cobrança.
    - **Onde mora: no client-service** (`client_plus_courtesy`, V32, uma linha por cliente), não no account-service.
      O client-service já calcula o direito do cliente (`ClientEntitlement`) com o vínculo, os 30 dias depois dele e o
      Plus pago, e o publica no `DireitoDoClienteAlterado` (`plusUntil`), que é o evento que leva o Plus pago ao
      training, ao nutrition, ao health e ao próprio client-service. A cortesia entra ali como mais um motivo
      (`COURTESY`): vale como o Plus em todos os serviços pelo mesmo evento do Plus pago, sem contrato novo e sem
      versão nova (o schema do evento já previa o Plus "de cortesia" no `plusUntil`). Só o client-service sabe se a
      conta tem o perfil de cliente, e a auditoria dele (V30) já existe. O account-service, o Asaas e as métricas de
      receita, pagantes e conversão não veem a cortesia: ela não é pagamento.
    - **Data:** o último dia, no calendário de São Paulo, de hoje até 12 meses a partir de hoje (`plusMonths(12)`); a
      cortesia vale até a meia-noite seguinte a ele, ou até o encerramento, o que vier antes. Data passada, além de 12
      meses ou ausente dá 400 com o campo `until`.
    - **Motivo:** obrigatório na concessão e no encerramento, de 1 a 200 caracteres sem os espaços das pontas (400 com o
      campo `reason`). É texto livre do admin: a tela avisa para não escrever dado de saúde, que o painel não pode ver
      nem guardar (item 5); não há como conferir isso por código.
    - **Com o Plus pago, vale o fim mais distante** (`plusUntil` é o maior entre os 30 dias, o pago e a cortesia, sem
      somar, como já era entre os 30 dias e o pago). O motivo mostrado é o do Plus que termina mais tarde; no empate, o
      pago vem antes da cortesia, e a cortesia antes dos 30 dias. Encerrar a cortesia volta ao pago, se ele ainda vale,
      ou ao grátis. A cortesia não impede assinar o Plus: a página do Plus (account-service) continua vendendo, e os
      dois somam pelo fim mais distante.
    - **Conceder de novo troca a cortesia** (data, motivo e concessão novos, sem encerramento): estender ou encurtar é
      conceder de novo. Encerrar só vale com a cortesia valendo (409 `PLUS_COURTESY_NOT_ACTIVE`).
    - **Conta sem o perfil de cliente** (só profissional, excluída ou desconhecida): 409 `PROFILE_REQUIRED`, sem
      gravar nem auditar. A concessão trava a linha do perfil (`for share`): a exclusão da conta espera o commit e
      apaga a cortesia gravada, ou a concessão espera a exclusão e não acha mais o perfil.
    - **Ordem e instante do evento:** concessão e encerramento travam o direito do cliente (o mesmo lock consultivo da
      mudança de vínculo e do Plus pago), gravam, tiram o instante e só então leem o direito para o evento (aprendizado
      `instante-do-evento-depois-da-trava`).
    - **Auditoria:** `PLUS_COURTESY_GRANTED` (valor novo `until=...;reason=...`; anterior, a cortesia que ainda valia) e
      `PLUS_COURTESY_ENDED` (anterior, a cortesia que valia; novo, `endedAt=...;reason=...`), na `admin_action_log` do
      client-service, na mesma transação. Como o resto da auditoria, fica depois da exclusão da conta (item 6), agora
      com o texto do motivo: risco aceito, mitigado pelo aviso da tela; a revisão jurídica do prazo de guarda vale
      também para ele.
    - **Exportação do titular:** a cortesia sai em `GET /clients/me/export` (`plusCourtesy`: o último dia, o motivo, a
      concessão e o encerramento com o motivo). O motivo é escrito sobre o titular e muda o plano dele, então é dado
      dele (LGPD, art. 18, II); a tela do admin avisa que o cliente o vê. A cortesia trocada por outra fica só na
      auditoria, que não entra na exportação (item 6). A exclusão da conta apaga a cortesia (ADR-012).
    - **Lista e detalhe:** o detalhe do client-service traz `plusCourtesy` (valendo ou não) e o motivo `COURTESY`; na
      lista (item 10), a cortesia valendo conta como Plus. O app mostra "Plus, de cortesia do FitHub", com o último
      dia; a ordem "próxima cobrança" da lista continua só pelo período pago.

13. **Bloqueio da conta (DEV-0334; o desenho com o Keycloak, a recusa do autobloqueio e a mensagem sem e-mail são
    decisões do Agent, para revisão do Tito).** Pelo detalhe da conta, o admin bloqueia e desbloqueia, sempre com um
    motivo de 1 a 200 caracteres, sem dado de saúde (a tela avisa):
    - **No account-service**, o único serviço que fala com a API de administração do Keycloak (ADR-008), com o mesmo
      client e sem credencial nova: `GET`, `POST .../block` e `POST .../unblock` em `/admin/accounts/{id}`. Bloquear
      desativa o login (`enabled: false`) e encerra todas as sessões da conta (`POST /users/{id}/logout`);
      desbloquear reativa. **Bloquear não é excluir:** nenhum dado sai, em nenhum serviço.
    - **O estado nunca diz "bloqueada" com o login liberado.** O estado fica em `account_block` (V19, uma linha por
      conta, com o motivo em vigor e se o Keycloak já o reflete). O bloqueio grava o estado e a auditoria e desativa o
      login na mesma transação, com a linha travada: se o Keycloak recusa ou não responde, nada é gravado e o admin
      recebe 409 `ACCOUNT_NOT_BLOCKABLE` ou 503. O desbloqueio grava primeiro (pendente) e reativa depois; se o
      Keycloak não responder, a tarefa da retentativa dos papéis (ADR-008) reativa a cada rodada, sempre com o estado
      mais novo da conta travada. Se a gravação falhar depois de o Keycloak desativar o login, sobra só o lado seguro:
      o login desativado com o painel dizendo "desbloqueada", e bloquear de novo resolve. O mesmo vale quando o
      Keycloak desativa o login (`PUT enabled=false`) e falha ao encerrar as sessões (`POST /logout`): o admin recebe
      503, nada é gravado, o login fica desativado com o painel dizendo "não bloqueada", e bloquear de novo resolve
      (repetir o `PUT` e o `logout` não muda nada no Keycloak).
    - **A recusa no desbloqueio é definitiva:** se o Keycloak recusar reativar o login (403, a conta saiu do grupo
      `app-accounts` depois do bloqueio), o estado é dado por levado e a retentativa para, com um aviso no log sem dado
      pessoal; tentar de novo a cada rodada não mudaria nada. O painel mostra "desbloqueada", e o login volta pela
      administração do Keycloak.
    - **Quem não pode ser bloqueado:** a própria conta do admin (403 `SELF_BLOCK`, como o `SELF_REVIEW`: ele perderia o
      painel) e as contas fora do grupo `app-accounts`, como as de admin, que o Keycloak recusa ao client (ADR-008,
      DEV-0184). Bloquear de novo (409 `ACCOUNT_ALREADY_BLOCKED`) e desbloquear sem bloqueio (409 `ACCOUNT_NOT_BLOCKED`)
      são recusados, para cada linha da auditoria ser uma mudança.
    - **Auditoria:** `ACCOUNT_BLOCKED` (`blocked=false` para `blocked=true;reason=...`) e `ACCOUNT_UNBLOCKED` (o
      bloqueio que valia para `blocked=false;reason=...`), na mesma transação do estado. A leitura do estado não é
      auditada: ela só mostra o que o admin escreveu.
    - **O que a pessoa vê:** a web e o app entram pela mesma tela de login do Keycloak, que mostra a mensagem do tema
      para o login desativado (`accountDisabledMessage`, depois de a senha conferir): a conta está bloqueada e o
      caminho é o suporte "pelo e-mail informado na página do FitHub". Ainda não há e-mail de suporte (pendência do
      domínio, como o `LANDING_SUPPORT_EMAIL` da landing); quando houver, ele entra na mensagem.
    - **Janela do token:** os serviços validam o access token sem consultar o Keycloak, então o token já emitido vale
      até vencer (5 minutos). Com as sessões encerradas, o refresh falha, e a web e o app voltam ao login.
    - **Guarda do motivo (decisão do Agent, para revisão do Tito; Code Review do PR #711):** o motivo escrito pelo
      admin é dado pessoal sobre o titular. Em `account_block` ele só existe enquanto a conta está bloqueada (o
      desbloqueio o apaga da linha) e sai com a exclusão da conta (`ContaExcluida`) quando o login sai, inclusive na
      reaplicação depois de uma restauração (ADR-012, itens 1 e 4). Quando a conta também é de profissional, o login
      fica, e o bloqueio fica com ele, porque vale para a conta inteira. O histórico, com os motivos, fica na auditoria
      do admin (item 6), que não sai na exclusão. **Não entra na exportação do titular:** enquanto a conta está
      bloqueada, o titular não entra para exportar, e depois do desbloqueio a linha não guarda motivo; o pedido de
      acesso de uma conta bloqueada (LGPD art. 18) é atendido pelo suporte, como o resto do caminho da conta
      bloqueada.
    - O reenvio do convite pendente, também pedido na DEV-0334, não entra nesta entrega: o token do convite só existe em
      hash (DEV-0035), e o reenvio com o mesmo token precisa de uma decisão do Tito.

14. **Reenvio do convite (DEV-0364, dividida da DEV-0334; o segredo novo, a lista e os limites são decisões do Agent,
    para revisão do Tito).** Pelo detalhe da conta do profissional, o admin vê os convites pendentes e reenvia um deles
    por e-mail, com motivo obrigatório. O item 13 é o do bloqueio de conta (DEV-0334).
    - **Mesmo convite, segredo novo:** o convite mantém o id, o profissional, o e-mail e a duração do acompanhamento,
      ganha token e código novos (só o hash vai para o banco, como na criação, DEV-0035) e vale 7 dias a partir do
      reenvio, como na criação. O link e o código anteriores deixam de valer: o banco não tem o segredo em claro para
      reenviá-lo, e guardá-lo cifrado só para isso aumentaria o estrago de um vazamento. Não cria convite novo.
    - **Lista:** o detalhe (`GET /admin/accounts/{id}`) traz `professional.pendingInvitations`, os convites por e-mail
      pendentes e dentro da validade, com o e-mail do convidado, a criação e a validade. O e-mail é dado pessoal do
      convidado, visto pelo admin na mesma leitura auditada do detalhe (`ACCOUNT_VIEWED`), sem auditoria a mais.
    - **Só convite com e-mail:** o convite para compartilhar não tem para onde reenviar, e trocar o segredo dele
      mataria o link que o profissional já mandou; fica fora da lista e o reenvio dá 404, como o convite de outro
      profissional.
    - **Não pendente:** convite aceito, vencido ou cancelado dá 409 `INVITATION_NOT_PENDING`, sem gravar, sem e-mail e
      sem auditoria. Motivo de 1 a 200 caracteres sem os espaços das pontas, como no Plus de cortesia (400 com o campo
      `reason`).
    - **Concorrência:** o reenvio trava a linha do convite (`for update`) antes de tirar o instante da validade e da
      auditoria (aprendizado `instante-do-evento-depois-da-trava`): dois reenvios se enfileiram, e o reenvio que chega
      durante um aceite espera o commit e recusa o convite aceito. O aceite só marca o convite se o token ainda for o
      que ele leu (`markAccepted` com o `token_hash`): o aceite pelo link antigo que corre com um reenvio dá 410, e o
      link novo continua valendo.
    - **E-mail depois da gravação**, como na criação: se o SMTP falhar, a resposta diz `emailSent: false`, o link novo
      já vale e o anterior não; a tela avisa e o admin reenvia de novo. Mandar o e-mail antes do commit seguraria a
      trava do convite durante o SMTP e ainda poderia mandar um link que o rollback desfaz.
    - **Auditoria:** `INVITATION_RESENT` na `admin_action_log` do client-service, com o profissional como alvo, o id do
      convite e a validade anterior no valor anterior e o id, a validade nova e o motivo no novo; nunca o e-mail do
      convidado. Nada de tabela nova: a exportação e a exclusão não mudam.

## Alternativas consideradas

- **OTP exigido para todo o realm:** protege também o admin, mas obriga profissionais e clientes a um segundo fator
  que o produto não pediu, com um passo a mais em todo login do app.
- **OTP como ação obrigatória (`CONFIGURE_TOTP`) marcada à mão na conta do admin:** sem mudar o fluxo, o Keycloak passa
  a pedir o OTP de quem o configurou. Mas depende de lembrar de marcar a ação ao dar o papel, e o admin que apaga o OTP
  pela conta volta a entrar só com a senha.
- **Nível de autenticação (`acr`) com step-up e checagem do `acr` no token pelos serviços:** mais forte (o serviço
  recusaria um token sem o segundo fator), mas exige mapear níveis no realm e nos clients e mudar a validação do token
  em todos os serviços. Fica como evolução se o painel ganhar ação mais sensível.
- **Um serviço `admin` que consulta os outros:** um lugar só para as telas, mas cria chamada síncrona entre serviços e
  um serviço com acesso de leitura a todos os bancos, o contrário do ADR-001.
- **Auditoria central num serviço próprio, por evento:** consulta única, mas a ação e o registro deixam de ser
  atômicos (o evento pode atrasar ou falhar), e cada ação precisaria de um contrato de evento novo.
- **Último acesso do profissional no account-service:** o dono do cadastro, mas a web do profissional não chama o
  account-service ao abrir (a home lê o client-service), e o app do cliente chama o account-service pelo Plus. O
  registro ficaria incompleto. O client-service já registrava o acesso do cliente no mesmo ponto.
- **Lista do admin no account-service, com o ativo projetado para lá (DEV-0359):** o account-service é o dono do plano,
  mas o ativo nasce no client-service, por requisição, e mudaria todo dia; levar o plano pago, que muda no máximo uma
  vez por cobrança, para o client-service gera muito menos evento e aproveita o nome e o e-mail que já estão lá.
- **Ativo por evento de acesso:** um evento por pessoa por dia, consumido por quem conta, só para mover uma data. O
  registro local no serviço que recebe o acesso é mais simples e não cria contrato.
- **Busca pela API de administração do Keycloak:** é onde nascem nome e e-mail de toda conta, inclusive a que só fez
  login, e a conta de serviço do account-service já pode ler os usuários (permissões finas, `view`), sem credencial
  nova. Mas cada busca viraria uma chamada síncrona ao Keycloak no caminho da tela, a busca ficaria no account-service
  sem o perfil de cliente nem os vínculos, e o resultado ainda dependeria do client-service para o nome do perfil. O
  client-service já tem nome e e-mail de quem usa o produto; fica como evolução se a conta que só fez login precisar
  aparecer.
- **A lista numa aba separada da busca:** separa as duas formas de achar uma conta, mas a busca já é curta e as duas
  levam ao mesmo detalhe; numa tela só, o admin filtra e busca sem trocar de aba (DEV-0354).
- **A lista só com a próxima cobrança no client-service:** projetar também a assinatura viva e o atraso levaria mais
  dados de cobrança para o client-service; a ordem pelo fim do período pago, que ele já tem (item 9), dá a mesma ordem
  para quem renova, e o account-service responde a próxima cobrança e o atraso das 50 contas da página.
- **Cortesia no account-service, no mesmo `PlusDoClienteAlterado` do Plus pago (DEV-0333):** o account-service é o
  dono do Plus pago, e o evento levaria o fim mais distante entre o pago e a cortesia. Mas ele não sabe se a conta tem
  perfil de cliente nem se foi excluída do lado cliente, o evento e a projeção `client_paid_plus` passariam a dizer
  "pago" para o que não é, as métricas de pagantes leriam a cortesia como pagamento sem um filtro novo, e o app
  mostraria "pela sua assinatura". O client-service já junta os motivos do Plus e publica o direito a todos.
- **Reenviar o mesmo link do convite (DEV-0364):** era o pedido original da DEV-0334. Exige guardar o token e o
  código em claro ou cifrados, com uma chave nova para cuidar; quem lesse o banco (ou a chave) aceitaria convites
  alheios. Trocar o segredo no reenvio atende o convidado que não recebeu o e-mail sem guardar segredo.
- **Somar a cortesia ao Plus pago** (estender o pago pela duração da cortesia): o PRD não soma os motivos do Plus
  (os 30 dias e o pago já valem pelo fim mais distante), e o encerramento da cortesia ficaria impossível de desfazer
  no período pago.
- **Bloqueio só no banco do FitHub, conferido a cada requisição (DEV-0334):** cortaria o access token já emitido na
  hora, mas cada serviço precisaria consultar o estado da conta (chamada entre serviços ou mais uma projeção por
  evento) em toda requisição. Desativar no Keycloak usa o que já existe; a janela é a do access token, 5 minutos.
- **Bloqueio por outbox, gravado antes e levado ao Keycloak depois (DEV-0334):** o padrão do papel do profissional
  (ADR-008), mas deixaria a conta "bloqueada" no painel com o login ainda liberado até a retentativa, e a conta admin
  recusada pelo Keycloak ficaria pendente para sempre. O bloqueio é síncrono; só o desbloqueio, que não abre acesso
  indevido enquanto espera, usa a retentativa.
- **Busca por `GET` com o termo na query:** mais simples, mas o e-mail buscado ficaria nos logs de acesso da borda e
  no histórico do navegador.
- **Só o `@PreAuthorize` em cada controller (o que existia):** depende de ninguém esquecer a anotação; o filtro e a
  regra ArchUnit tornam o esquecimento impossível de chegar à `master`.

## Consequências

- O fluxo `fithub browser` só entra num realm novo (o import do Keycloak não altera realm existente). O ambiente local
  que já tem o realm precisa recriá-lo ou configurar o fluxo pelo console (roteiro no `infra/README.md`); produção
  ainda não foi implantada e já nasce com ele.
- O roteiro para dar o papel ao Tito fica no `infra/README.md`: dar o papel, encerrar as sessões abertas da conta e
  configurar o OTP no próximo login. O papel vale no token só a partir do próximo login; a condição de papel também só
  é avaliada no login, por isso as sessões abertas antes do papel precisam ser encerradas.
- O seed local (`admin@fithub.test`) pede o token por senha num client só do ambiente local, fora do fluxo do
  navegador: o seed continua funcionando, e o login dessa conta na web local passa a pedir o OTP. Depois de a conta
  configurar o OTP, o login por senha do Keycloak também pede o código; para rodar o seed de novo, apaga-se a
  credencial OTP da conta no console (`infra/README.md`).
- A checagem do realm de pé (`check-live-realm.mjs`, job Local Infrastructure) confere no Keycloak de verdade: quem não
  é admin entra só com a senha; o admin sem OTP é levado a configurá-lo; e, configurado, o login seguinte pede o
  código.
- Toda rota nova em `/admin/**` nasce coberta pelas duas guardas. Uma rota de admin com dado de pessoa precisa de
  revisão deste ADR.
- Risco aceito: o token do admin vale 5 minutos e não carrega a prova do segundo fator; quem roubar um token válido o
  usa até vencer. A mitigação mais forte é o `acr` das alternativas.

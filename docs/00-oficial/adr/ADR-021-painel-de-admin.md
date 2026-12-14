# ADR-021 — Painel de admin: papel `admin` com OTP, `/admin/**` em cada serviço e auditoria no serviço que age

- **Status:** aceita (escopo e regra do painel decididos pelo Tito no refinamento de 08/12/2026; a forma do OTP, a
  tabela da auditoria e as guardas são decisões do Agent, para revisão do Tito)
- **Data:** 14/12/2026
- **Tarefa:** DEV-0245 (#457), épico E20 — Painel de admin; as telas vêm na DEV-0329 a DEV-0334 (#623 a #628) e na
  DEV-0354 (#685)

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
     também ficam registradas: o detalhe da conta (DEV-0330) e a lista de usuários com os filtros usados (DEV-0354). O reenvio do convite (DEV-0334) roda no client-service e grava lá, numa tabela
     dele com o mesmo formato.
   - A auditoria do admin não tem expurgo nesta versão: são poucos registros e sem dado pessoal além dos ids. O prazo
     de guarda entra com a revisão jurídica.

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

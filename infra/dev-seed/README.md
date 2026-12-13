# dev-seed

Dados de exemplo do ambiente local inteiro (DEV-0181). Roda como o serviço `seed` de
`infra/compose/docker-compose.app.yml`, depois que a borda fica saudável, e para. **Só para desenvolvimento:** mexe
só no realm do Keycloak local, nunca em `infra/keycloak/realm-fithub.json`, que também vai para produção. O compose
de produção não tem o seed (`infra/compose/prod.test.mjs`).

## O que ele faz

Pelo admin do Keycloak:

- um client só local, `fithub-dev-seed`, para pedir o token das contas de teste por senha;
- os endereços dos clients, reescritos a cada rodada (DEV-0338, `clients.mjs`): no `fithub-web`, o endereço atual da
  borda (`FITHUB_PUBLIC_URL`, do `FITHUB_HOST`) como endereço raiz, retorno do login, retorno depois de sair e origem;
  no `fithub-mobile`, o retorno do Expo Go (`exp://*`). Os dois mantêm os endereços do realm versionado, lido só para
  leitura (`fithub://auth`, `http://localhost:5173`), e nenhum IP antigo fica: quando o IP do PC muda, basta trocar o
  `FITHUB_HOST` e subir de novo. Guardas em `clients.test.mjs`;
- o SMTP do realm, o Mailpit ou o SMTP real do `compose/.env` (`FITHUB_DEV_SMTP_*`, DEV-0267), porque o import do
  realm só vale na primeira subida;
- quatro contas de teste, com e-mail verificado e a senha de `FITHUB_SEED_PASSWORD` (`compose/.env.example`):
  `personal@fithub.test`, `nutri@fithub.test`, `cliente@fithub.test` e `admin@fithub.test`, esta com o papel
  `admin` do realm (DEV-0231) e fora do grupo padrão `app-accounts`, como pede o ADR-008.

Pelas APIs, como as pessoas fariam:

1. o cadastro da personal (CREF) e da nutricionista (CRN), no plano Início, e a conferência dos dois registros
   pela conta admin (DEV-0231): sem ela, o Início não libera clientes (FR-60);
2. o perfil do cliente e o aceite dos dois vínculos pelo código pessoal, com o consentimento;
3. um exercício próprio da personal e uma ficha de treino publicada;
4. um alimento próprio da nutricionista e um plano alimentar publicado.

Repetir não duplica nada: cada passo confere antes o que já existe, e a senha volta à de teste.

Os alimentos da TACO (591) e o catálogo de exercícios não vêm do seed. O nutrition importa a TACO na subida
(`FITHUB_FOODS_IMPORT_ENABLED` no `docker-compose.app.yml`, DEV-0257), de um CSV versionado, sem rede. O catálogo de
exercícios vem do exercises-dataset (DEV-0207), importado de um clone do conjunto fora do repositório, com o roteiro
do [infra/README.md](../README.md#importação-do-catálogo-de-exercícios-dev-0207); o wger, que entrava na subida, foi
aposentado. Sem a importação, o catálogo local fica só com os exercícios próprios.

## E-mail de verdade (DEV-0267)

Por padrão, todo e-mail do ambiente local (convite, recuperação de senha do Keycloak) fica no Mailpit, em
`http://localhost:8025`, e não sai do PC. Para mandar de verdade, descomente as linhas `FITHUB_DEV_SMTP_*` e
`FITHUB_DEV_MAIL_FROM` no seu `infra/compose/.env` (o modelo está no `.env.example`), com a caixa de envio e a senha,
e suba de novo. O convite passa a chegar no e-mail convidado; use só endereços seus ou de quem sabe do teste.

## Rodar de novo

```sh
docker compose -f infra/compose/docker-compose.dev.yml -f infra/compose/docker-compose.app.yml run --rm seed
```

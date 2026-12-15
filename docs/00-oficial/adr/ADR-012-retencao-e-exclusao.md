# ADR-012 — Retenção e exclusão dos dados do cliente

- **Status:** aceita (decisão do Agent na ausência do Tito, para revisão)
- **Data:** 25/11/2026
- **Tarefa:** DEV-0107 (#99), QUESTÃO-06; item 7 pela DEV-0238 (#440), QUESTÃO-11, decisão do Tito em 07/12/2026

## Contexto

O cliente pode excluir a conta (NFR-01, LGPD art. 18, VI), e cada serviço precisa saber o que apagar, o que manter e
por quanto tempo. O PRD deixou isso em aberto (QUESTÃO-06), junto com o destino das prescrições que o profissional
guardou.

Três regras do PRD orientam a decisão:

- **BR-01:** perfil, saúde, avaliações, fotos e registros de execução pertencem ao cliente.
- **BR-05:** encerrado o vínculo, o profissional mantém só as prescrições que ele mesmo criou.
- **BR-06:** o cliente mantém o histórico depois do vínculo.

O mecanismo está no contrato: o client-service publica o `ContaExcluida` (`client.account-deleted.v1`, desde a
DEV-0105), e cada serviço trata o que tem.

## Decisão

1. **O que é do cliente é apagado de vez** (BR-01), em todos os serviços, ao receber o `ContaExcluida`:
   - **client-service:** perfil, perfil de saúde, avaliações, fotos (inclusive os objetos no bucket), convites
     recebidos, vínculos e consentimentos (com os avisos do acompanhamento) o e-mail guardado para o aviso (DEV-0244) o Plus pago projetado do account-service (DEV-0305), o último acesso (DEV-0297) e o estado das fotos do prato projetado do nutrition (`client_meal_photos`, DEV-0310);
   - **training-service:** sessões e séries registradas, comentários, recordes (inclusive os manuais), ficha própria,
     restrições de mobilidade e as projeções do cliente e dos vínculos;
   - **nutrition-service:** registros de refeição, trocas, desvios e fotos do prato (inclusive os objetos no bucket),
     restrições alimentares e as projeções do cliente e dos vínculos;
   - **account-service:** o Plus do cliente (DEV-0302): a assinatura viva é cancelada no Asaas, para o cartão não ser
     cobrado de quem não tem mais conta, e checkouts, assinaturas, cobranças e o período pago são apagados. Vale também
     quando a conta é de profissional e o login fica, porque o Plus é do lado cliente. O registro financeiro da
     cobrança fica no Asaas, que é o meio de pagamento, e não no FitHub. O checkout ainda aberto continua pagável no
     Asaas por 1 dia: o id dele, sem o cliente, fica 2 dias em `plus_deleted_checkout`, e a assinatura que ele gerar
     depois da exclusão é cancelada. A reaplicação depois de uma restauração (item 4) apaga de novo o Plus de quem
     está na lista, sem chamar o Asaas. **Limite:** a conta que também é de profissional não entra na lista, então o
     Plus dela volta com um backup restaurado e só sai numa nova exclusão. O bloqueio do admin (DEV-0334,
     `account_block`, com o motivo em vigor) sai junto com o login, também na reaplicação; na conta que também é de
     profissional, o login fica e o bloqueio fica com ele. O histórico do bloqueio fica na auditoria do admin
     ([ADR-021](ADR-021-painel-de-admin.md), itens 6 e 12);
   - **health-service** (ADR-019, a partir das DEV-0316 a DEV-0318): os totais diários de saúde, os aceites dos dados
     de saúde por profissional e as projeções dos vínculos e do Plus. Ele também guarda a lista de ids do item 4;
   - **Keycloak:** a conta (login).
2. **As prescrições ficam com quem as criou** (BR-05):
   - fichas e planos alimentares, com todas as versões, continuam com o profissional;
   - o id do cliente nelas é trocado por um id aleatório, sem ligação com a pessoa;
   - o nome do cliente vinha da projeção, que é apagada, então nada que identifique o cliente fica nelas.
3. **Prazo:** a exclusão roda quando cada serviço recebe o evento, em minutos. Não há prazo de carência nem
   recuperação da conta.
4. **Backups:**
   - os dumps diários (DEV-0108) guardam o dado excluído até expirarem, em no máximo 30 dias;
   - durante esse prazo, cada serviço guarda só os ids dos clientes excluídos, sem nenhum outro dado, para reaplicar a
     exclusão se um backup for restaurado;
   - o client-service guarda também o hash SHA-256 do e-mail da conta, em minúsculas, nunca o e-mail (DEV-0174). A
     reaplicação não tem o token, e é pelo hash que ela limpa o e-mail dos convites pendentes que voltaram com o
     backup. O hash é dado pseudonimizado: sai junto com a lista, em 30 dias, e a restauração o preserva como preserva
     os ids;
   - depois de 30 dias, a lista de ids também é apagada.
5. **Registros técnicos:**
   - o outbox e o rastro de consumo já têm expurgo (ENGENHARIA, mensageria);
   - os logs não levam dado pessoal (ENGENHARIA §4) e ficam 30 dias (DEV-0109).
6. **Auditoria de acesso de profissionais a dados sensíveis** (o registro de leitura da saúde da DEV-0040 e a
   auditoria da DEV-0106):
   - base legal: legítimo interesse e dever de segurança (LGPD art. 7º, IX, e art. 46), decisão do Tito em
     26/11/2026 (DEV-0160). Ela não é o registro de acesso a aplicação do Marco Civil (art. 15), que trata de IP,
     data e hora de uso da aplicação, e não de quem leu o dado de quem;
   - guardada por 6 meses e depois apagada;
   - a exclusão da conta não apaga a auditoria antes do prazo: ela guarda só ids, a ação e a data, nunca o conteúdo,
     e serve para apurar um acesso indevido. **[revisão jurídica: confirmar a guarda depois da exclusão nesta base]**
7. **Fotos de quem está no grátis e não entra no app** (DEV-0238, decisão do Tito em 07/12/2026):
   - quem está no grátis (sem Plus nem vínculo ativo) e não entra no app há **6 meses** tem as fotos apagadas: as de
     evolução (client-service) e as do prato (nutrition-service), inclusive os objetos no bucket;
   - **30 dias antes**, um e-mail avisa e traz o link para exportar os dados (FR-62);
   - entrar no app, assinar o Plus ou aceitar um vínculo antes do prazo cancela a exclusão;
   - **o último acesso** é registrado pelo client-service desde a DEV-0297 (`client_last_access`, V26): o dia, no
     calendário de São Paulo, da última requisição autenticada de uma conta com o papel `client` e com perfil, no
     máximo uma escrita por dia; quem já tinha perfil começou com a data da migration. Entra na exportação
     (`lastAccessOn`) e sai na exclusão da conta. O do profissional (DEV-0329, `professional_last_access`, V29), do
     mesmo jeito, serve só à contagem de ativos do painel de admin (ADR-021) e sai com o cadastro do profissional;
   - **o aviso e a exclusão das fotos de evolução** são do client-service desde a DEV-0298: aos 5 meses sem entrar, o
     cliente no grátis que tem foto de evolução e e-mail guardado recebe o aviso, uma vez por período de inatividade
     (`inactive_photos_notice`, V27). O e-mail informa o dia da exclusão, que é o dos 6 meses ou, se o aviso atrasou,
     30 dias depois dele. As fotos só saem com o aviso enviado e no dia informado, com o último acesso e o plano
     relidos sob trava; sem e-mail guardado, nada sai. A avaliação continua, marcada com
     `photosErasedForInactivityAt`, e a exclusão publica o `client.inactive-photos-erased.v1` para o nutrition apagar
     as fotos do prato (DEV-0299). Os avisos entram na exportação (`inactivePhotosNotices`) e saem na exclusão da conta;
   - **as fotos do prato entram no aviso e na exclusão** desde a DEV-0310: o client-service projeta do nutrition se o
     cliente tem foto do prato (`nutrition.meal-photos-changed.v1`, DEV-0312; `client_meal_photos`, V28), e o aviso e
     a exclusão valem para quem tem foto de evolução **ou** do prato. Quem só tem foto do prato também gera o
     `client.inactive-photos-erased.v1`. A projeção converge pelo próprio nutrition: ao apagar as fotos pelo evento, ele
     publica `hasPhotos=false`, e o cliente sai da lista; até esse evento chegar, uma nova rodada pode publicar a
     exclusão de novo, sem efeito, porque o consumidor do nutrition é idempotente. A projeção entra na exportação
     (`hasMealPhotos`) e sai na exclusão da conta;
   - **só as fotos saem:** perfil, avaliações, treinos, refeições e o resto da conta continuam. As fotos são o dado
     mais sensível e o que mais custa guardar, e o grátis já não envia foto nova (PRD, seção 9.2).
8. **Fora desta decisão:**
   - **conta parada:** fora as fotos do item 7, sem expurgo automático no MVP;
   - **dados de saúde:** os totais diários saem 13 meses depois do dia a que se referem, em qualquer conta, parada ou
     não. É a outra guarda com prazo fora da exclusão da conta, decidida no [ADR-019](ADR-019-dados-de-saude.md),
     item 9;
   - **conta que também é de profissional:** a exclusão pelo profissional fica fora do MVP. A DEV-0105 define como a
     exclusão do lado cliente trata a conta que também tem cadastro de profissional.

## Alternativas consideradas

- **Anonimizar em vez de apagar o dado do cliente** (manter avaliações e registros sem o id): rejeitada. Medidas,
  fotos e datas juntas identificam a pessoa, e o BR-01 diz que o dado é dela.
- **Carência de 30 dias para desistir:** rejeitada no MVP. Exige estado intermediário em todos os serviços e um
  expurgo agendado; a exclusão é rara e o cliente confirma antes (DEV-0105).
- **Apagar também as prescrições:** rejeitada. O BR-05 diz que elas são do profissional que as criou.
- **Manter as fotos de quem está no grátis para sempre:** rejeitada pelo Tito em 07/12/2026. Guarda sem prazo o dado
  mais sensível de quem talvez nem use mais o app.
- **Apagar a conta inteira de quem está parado:** rejeitada. As fotos bastam, e o resto (treinos, avaliações) é o
  histórico que o cliente traz ao voltar (BR-06).
- **Apagar a auditoria junto com a conta:** rejeitada. O registro serve para apurar acesso indevido aos dados do
  próprio cliente e não guarda o conteúdo lido.

## Consequências

- A DEV-0105 implementa os itens 1 a 4 no client-service: o evento, o encerramento dos vínculos ativos com o
  `VinculoEncerrado`, a lista de ids e o seu expurgo. O login sai na DEV-0161, e os consumidores do training e do
  nutrition, com a anonimização das prescrições, ficam na DEV-0162 e na DEV-0163.
- A DEV-0106 e o registro da DEV-0040 ganham o expurgo de 6 meses.
- O item 7 é implementado em três partes: o registro do último acesso (DEV-0297, #575, entregue), o aviso
  e o expurgo das fotos de evolução com o evento novo (DEV-0298, #577) e as fotos do prato no nutrition (DEV-0299, #578).
- A DEV-0108 precisa de backups com retenção de 30 dias, e o teste de restauração reaplica as exclusões da lista.
- A política de privacidade (seção 6) passa a citar estes prazos, e os termos de uso (seção 5), a exceção das fotos.
- **O que se perde:** a exclusão não tem volta, e o profissional deixa de saber de quem era a prescrição anonimizada.
  Era esse o objetivo da escolha: o mínimo de dado depois que a pessoa sai.

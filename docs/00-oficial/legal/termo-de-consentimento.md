# Termo de consentimento do vínculo

**Versão:** v4
**Vigência:** desde a DEV-0228. A v3 valeu desde a DEV-0242 (30/11/2026), a v2 desde a DEV-0160 (27/11/2026), e a v1
desde a DEV-0036 (23/11/2026).
**Status:** rascunho para revisão jurídica

Este é o texto que o cliente lê no app antes de aceitar o convite de um profissional. O aceite registra a data, o
escopo e esta versão (NFR-01). O texto é o mesmo de `CURRENT_TEXT` em
[`ConsentTerms.java`](../../../services/client-service/src/main/java/com/fithub/client/domain/link/ConsentTerms.java),
no client-service. Mudar um exige mudar o outro, com versão nova.

> Ao aceitar, você autoriza este profissional a ver, enquanto o vínculo estiver ativo e até a data do
> acompanhamento: seu perfil (nome, data de nascimento, gênero, altura e objetivo), seu perfil de saúde, suas
> avaliações corporais e suas fotos de evolução. Você também autoriza o profissional a registrar e consultar
> restrições sobre você: de mobilidade, no caso do personal, e alimentares, no caso do nutricionista. No caso do
> personal, você escolhe se ele também vê os treinos e os recordes que você registrou antes deste vínculo, com outros
> personais ou na sua própria ficha; se não escolher compartilhar, ele vê só o que você registrar a partir do aceite. O
> acompanhamento tem uma data final, que aparece no seu vínculo. Depois dela, o profissional perde o acesso. Ele pode
> renovar a data por até 30 dias depois do vencimento, sem um novo aceite seu, e volta a ver os mesmos dados; passado
> esse prazo, só com um novo convite e um novo aceite. Você pode encerrar o vínculo a qualquer momento; o
> profissional perde o acesso na hora. Você continua dono dos seus dados.

## Escopo registrado

O aceite grava o escopo de dados compartilhados (`scope`, o mesmo do `sharedData` e do `consentScope` do
`VinculoAtivado`) e a versão do termo:

- Perfil: nome, data de nascimento, gênero, altura e objetivo.
- Perfil de saúde: condições informadas e observações.
- Avaliações corporais: medidas, dobras e % de gordura.
- Fotos de evolução.

## Restrições (desde a v2)

As restrições não entram no `scope`, que continua com os quatro dados acima: estendê-lo mudaria o contrato do
`VinculoAtivado`. O aceite delas fica registrado pela versão do termo (v2 em diante), cujo texto as cita:

- o personal registra e vê as restrições de mobilidade do cliente (região do corpo e descrição);
- a nutricionista registra e vê as restrições alimentares do paciente (alergias, intolerâncias e preferências);
- o cliente vê as próprias restrições, e elas só aparecem para o profissional com o vínculo ativo.

O personal nunca vê dados de nutrição, nem as restrições alimentares, e a nutricionista não vê as restrições de
mobilidade (BR-03).

## Além do escopo do termo

- **Personal:** vê a aderência às fichas dele, a evolução dos exercícios e os recordes do cliente, conforme a escolha
  do histórico (abaixo).
- **Nutricionista:** vê as refeições registradas nos planos dela, com os desvios e as fotos do prato.

## Histórico de treinos (desde a v4)

No aceite de um personal, o cliente escolhe se ele vê as sessões e os recordes de antes do vínculo (DEV-0228). Nenhuma
opção vem marcada, e o aceite não sai sem a escolha:

- **Compartilhar:** o personal vê todas as sessões (das fichas de outros personais e da ficha própria) na evolução dos
  exercícios, e os recordes de todas as marcas;
- **Só a partir de hoje:** ele vê só as sessões e as marcas do dia em que o vínculo começou em diante;
- a escolha fica no vínculo (`shares_training_history`) e vai ao training-service no `VinculoAtivado`
  (`sharesTrainingHistory`); não entra no `scope`, pelo mesmo motivo das restrições;
- no convite de nutricionista não há escolha, porque ele não vê treino (BR-03);
- os vínculos aceitos antes da v4 contam como "compartilha" (decisão do Tito em 01/12/2026), porque é o que o personal
  já via. A tela para o cliente mudar a escolha depois fica para uma tarefa à parte.

## Data do acompanhamento (desde a v3)

O vínculo vale até a data do acompanhamento (DEV-0224, FR-63 e FR-64):

- a duração vai no convite, de 1 a 12 meses, e a tela de aceite mostra essa duração antes do aceite; pelo código pessoal
  do profissional, são 3 meses;
- passada a data, o vínculo fica vencido, e o profissional perde o acesso aos dados novos e aos compartilhados (BR-05);
- o profissional renova a data por até 30 dias depois do vencimento, sem novo aceite do cliente, e o acesso volta ao
  mesmo escopo já consentido;
- depois dos 30 dias, só um convite novo e um aceite novo.

## Mudança de versão

Um vínculo aceito numa versão anterior aparece no app com o consentimento desatualizado. O cliente aceita a versão
vigente no próprio vínculo, sem refazê-lo, e o novo aceite fica registrado com a data e a versão. O aceite anterior
continua no histórico (DEV-0160).

## Revogação

O cliente revoga o consentimento ao encerrar o vínculo, a qualquer momento, no app. O profissional perde o acesso na
hora (BR-05). O histórico continua com o cliente (BR-06).

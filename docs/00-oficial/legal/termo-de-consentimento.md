# Termo de consentimento do vínculo

**Versão:** v3
**Vigência:** desde a DEV-0242 (30/11/2026). A v2 valeu desde a DEV-0160 (27/11/2026), e a v1 desde a DEV-0036
(23/11/2026).
**Status:** rascunho para revisão jurídica

Este é o texto que o cliente lê no app antes de aceitar o convite de um profissional. O aceite registra a data, o
escopo e esta versão (NFR-01). O texto é o mesmo de `CURRENT_TEXT` em
[`ConsentTerms.java`](../../../services/client-service/src/main/java/com/fithub/client/domain/link/ConsentTerms.java),
no client-service. Mudar um exige mudar o outro, com versão nova.

> Ao aceitar, você autoriza este profissional a ver, enquanto o vínculo estiver ativo e até a data do
> acompanhamento: seu perfil (nome, data de nascimento, gênero, altura e objetivo), seu perfil de saúde, suas
> avaliações corporais e suas fotos de evolução. Você também autoriza o profissional a registrar e consultar
> restrições sobre você: de mobilidade, no caso do personal, e alimentares, no caso do nutricionista. O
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

- **Personal:** vê os treinos registrados nas fichas dele e os recordes do cliente.
- **Nutricionista:** vê as refeições registradas nos planos dela, com os desvios e as fotos do prato.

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

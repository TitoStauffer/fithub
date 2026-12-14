# Termo dos dados de saúde

**Versão:** v2
**Vigência:** desde a DEV-0328 (14/12/2026); a v1 valeu da DEV-0317 (09/12/2026) até aqui e continua no histórico do
git
**Status:** rascunho para revisão jurídica

Este é o texto que o cliente lê no app ao ligar o aceite dos dados de saúde de um profissional vinculado. Os dados de
saúde são os totais por dia que o app lê do celular (Apple Saúde ou Health Connect) e envia ao FitHub
([ADR-019](../adr/ADR-019-dados-de-saude.md)). A base legal é o consentimento específico do cliente, dado a cada
profissional (LGPD art. 11, I), separado do [termo de consentimento](termo-de-consentimento.md) do vínculo. O aceite
registra a versão, o momento e quem mudou, sem IP nem aparelho, nas tabelas `health_consent` e
`health_consent_history` do health-service. O texto é o mesmo de `CURRENT_TEXT` em
[`HealthDataTerms.java`](../../../services/health-service/src/main/java/com/fithub/health/domain/consent/HealthDataTerms.java).
Mudar um exige mudar o outro, com versão nova.

> Ao ligar, você autoriza este profissional a ver os totais por dia que o FitHub lê do Apple Saúde ou do Health
> Connect do seu celular. O personal vê passos, distância, calorias ativas, sono, frequência cardíaca e atividades; a
> nutricionista vê só passos, calorias ativas e sono. Vale para todos os dias guardados, inclusive os de antes de
> ligar. O FitHub só lê: nada é escrito no seu app de saúde. Você pode desligar a qualquer hora em "Quem vê seus dados
> de saúde", no Perfil, sem encerrar o vínculo, e o fim do vínculo desliga sozinho. Os totais ficam guardados por 13
> meses, ou até você excluir a conta, e não são usados em publicidade nem em métricas do FitHub, nem vendidos ou
> compartilhados com mais ninguém além dos profissionais que você aceitar.

## O que mudou na v2 (DEV-0328)

O texto passou a dizer, além do que a v1 já dizia:

- de onde vêm os totais (Apple Saúde ou Health Connect);
- o que cada tipo de profissional vê, em vez de "conforme o tipo de profissional";
- que nada é escrito no app de saúde;
- onde desligar ("Quem vê seus dados de saúde", no Perfil);
- que a exclusão da conta apaga os totais antes dos 13 meses;
- que o compartilhamento se limita aos profissionais aceitos.

Nenhum dado novo é lido nem compartilhado por causa dela. O aceite ligado com a v1 continua valendo com a versão
gravada, sem reaceite: o profissional segue vendo o que via. Ligar de novo, depois de desligar, ou ligar para outro
profissional exige a v2, e a v1 passa a receber 409 "Termo desatualizado". Nada estava em produção na troca: a área de
saúde do app só existia nos builds de teste.

## Como o aceite funciona

- Cada vínculo tem o próprio aceite, e todo vínculo novo começa desligado, mesmo com um profissional que já foi
  aceito antes. A renovação dentro dos 30 dias é o mesmo vínculo e mantém o aceite como o cliente o deixou (FR-68).
- O cliente liga ou desliga cada um em `/me/health/consents`. Ligar exige a versão vigente deste termo; desligar não
  exige nada e não encerra o vínculo.
- O fim do vínculo desliga o aceite sozinho. O vencimento da data do acompanhamento não muda o aceite, mas o
  profissional deixa de ver os dados até a renovação.
- Cada mudança fica no histórico: ligado ou desligado, a versão, o momento e a origem (o cliente ou o fim do vínculo).
- O personal vê todos os totais; a nutricionista, só passos, calorias ativas e sono (ADR-019, item 6). A adesão à
  dieta e a proteína estimada que a nutricionista vê no mesmo painel não são dados do app de saúde: vêm das refeições
  marcadas no plano dela e pedem só o vínculo ativo, pelo [termo de consentimento](termo-de-consentimento.md) (PRD
  FR-69).
- Desligar o aceite não para a leitura do celular: para o FitHub deixar de ler, o cliente tira a permissão nos ajustes
  do Apple Saúde ou do Health Connect (o app leva até lá). O que já foi guardado continua visível para ele até os 13
  meses ou até a exclusão da conta.
- Os totais diários, o aceite e o histórico aparecem na exportação dos dados do health-service e são apagados junto
  com a conta (ADR-012). A auditoria das leituras do profissional fica até o prazo de 6 meses, também depois da
  exclusão (ADR-012, item 6). O `HealthDataExportAndErasureTest` confere isso de ponta a ponta (DEV-0328).

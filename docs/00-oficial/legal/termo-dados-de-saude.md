# Termo dos dados de saúde

**Versão:** v1
**Vigência:** desde a DEV-0317 (09/12/2026)
**Status:** rascunho para revisão jurídica

Este é o texto que o cliente lê no app ao ligar o aceite dos dados de saúde de um profissional vinculado. Os dados de
saúde são os totais por dia que o app lê do celular (Apple Saúde ou Health Connect) e envia ao FitHub
([ADR-019](../adr/ADR-019-dados-de-saude.md)). A base legal é o consentimento específico do cliente, dado a cada
profissional (LGPD art. 11, I), separado do [termo de consentimento](termo-de-consentimento.md) do vínculo. O aceite
registra a versão, o momento e quem mudou, sem IP nem aparelho, nas tabelas `health_consent` e
`health_consent_history` do health-service. O texto é o mesmo de `CURRENT_TEXT` em
[`HealthDataTerms.java`](../../../services/health-service/src/main/java/com/fithub/health/domain/consent/HealthDataTerms.java).
Mudar um exige mudar o outro, com versão nova.

> Ao ligar, você autoriza este profissional a ver os totais de saúde que o FitHub guarda do seu celular: passos,
> distância, calorias ativas, sono, frequência cardíaca e atividades, conforme o tipo de profissional. Vale para todos
> os dias guardados, inclusive os de antes de ligar. Você pode desligar a qualquer hora, sem encerrar o vínculo, e o
> fim do vínculo desliga sozinho. Os totais ficam guardados por 13 meses e não são usados em publicidade nem em
> métricas do FitHub, nem vendidos ou compartilhados com mais ninguém.

## Como o aceite funciona

- Cada vínculo tem o próprio aceite, e todo vínculo novo começa desligado, mesmo com um profissional que já foi
  aceito antes. A renovação dentro dos 30 dias é o mesmo vínculo e mantém o aceite como o cliente o deixou (FR-68).
- O cliente liga ou desliga cada um em `/me/health/consents`. Ligar exige a versão vigente deste termo; desligar não
  exige nada e não encerra o vínculo.
- O fim do vínculo desliga o aceite sozinho. O vencimento da data do acompanhamento não muda o aceite, mas o
  profissional deixa de ver os dados até a renovação.
- Cada mudança fica no histórico: ligado ou desligado, a versão, o momento e a origem (o cliente ou o fim do vínculo).
- O personal vê todos os totais; a nutricionista, só passos, calorias ativas e sono (ADR-019, item 6).
- O aceite e o histórico aparecem na exportação dos dados do health-service e são apagados junto com a conta
  (ADR-012).

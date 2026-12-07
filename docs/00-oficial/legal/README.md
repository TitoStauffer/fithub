# Documentos legais

**Status:** rascunho para revisão jurídica (DEV-0103)
**Última revisão:** 07/12/2026 (DEV-0238: fotos de quem está no grátis; antes, DEV-0294: planos de 30/11, hospedagem e meio de pagamento)

Textos que a pessoa usuária lê e aceita. Cada documento tem uma versão. Mudar o texto exige uma versão nova, e a
versão anterior continua no histórico do git, como prova do que foi aceito.

| Documento | Versão | Quem aceita | Onde a versão fica registrada |
|---|---|---|---|
| [Termos de uso](termos-de-uso.md) | v3 | Todos, no cadastro | Ainda não registrada (lançamento, E13) |
| [Política de privacidade](politica-de-privacidade.md) | v3 | Todos, no cadastro | Ainda não registrada (lançamento, E13) |
| [Termo de consentimento do vínculo](termo-de-consentimento.md) | v4 | Cliente, ao aceitar cada convite, e de novo no vínculo quando a versão muda | `consent` do client-service, com data, escopo e versão (DEV-0036, DEV-0160, DEV-0242, DEV-0228, NFR-01) |
| [Termo do perfil de saúde](termo-perfil-de-saude.md) | v1 | Cliente, na primeira vez que preenche o perfil de saúde | `health_consent` do client-service, com a versão e o momento (DEV-0179) |

## Regras

- O texto do termo do perfil de saúde é o mesmo do `HealthConsentTerms` do client-service, com a mesma regra.
- O texto do termo de consentimento é o mesmo do `ConsentTerms` do client-service. Os dois mudam juntos: o texto
  novo ganha a versão seguinte em `ConsentTerms.CURRENT_VERSION`, e o aceite com a versão antiga passa a ser recusado.
- Os termos de uso e a política de privacidade são publicados para a pessoa usuária no lançamento (E13): no site, nas
  lojas e no cadastro do Keycloak.

## O que falta antes do beta

Estes pontos dependem do Tito e não travam o desenvolvimento:

- **Revisão jurídica** dos quatro textos.
- **Dados da empresa:** razão social, CNPJ, endereço, contato do encarregado (DPO), e-mail de contato e foro. Estão
  marcados como `[a definir]`.
- **Envio de e-mail:** o provedor do SMTP de produção, que entra como operador na política de privacidade.
- **Retenção** depois da exclusão da conta: decidida pelo Agent na ausência do Tito, para revisão
  ([ADR-012](../adr/ADR-012-retencao-e-exclusao.md), DEV-0107).
- **Clientes menores de idade** (QUESTÃO-05). Enquanto ela estiver aberta, o produto exige 18 anos ou mais.

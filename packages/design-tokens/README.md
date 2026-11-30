# @fithub/design-tokens

Tokens de design do FitHub (DEV-0194): a única fonte dos valores visuais da web e do app. Os valores saem do
[guia de identidade visual](../../docs/00-oficial/identidade-visual.md) ([ADR-017](../../docs/00-oficial/adr/ADR-017-identidade-visual.md)).
O pacote é técnico, sem dependência e sem lógica de tela.

```ts
import { colors, radius, space, textStyles } from '@fithub/design-tokens';
```

## O que tem

| Export                               | Conteúdo                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `colors`                             | Cores por papel (`background`, `surface`, `text`, `textSecondary`, `accent`, `onAccent`, `accentText`…)                        |
| `darkColors`                         | A paleta escura (DEV-0203), com os mesmos papéis de `colors`: fundo espresso e pêssego mais claro                              |
| `paletteFor`, `ThemePreference`      | A paleta do esquema em uso (`'light'` ou `'dark'`) e a escolha do tema da pessoa (`'light'`, `'dark'` ou `'system'`, o padrão) |
| `space`                              | Espaçamento em múltiplos de 4, pela chave do passo (`space[4]` = 16)                                                           |
| `screenMargin`                       | Margem lateral das telas: 16 no app, 24 na web                                                                                 |
| `radius`                             | Cantos: `sm` 8, `md` 14 (botão), `lg` 18 (cartão), `full` (pílula)                                                             |
| `minTouchTarget`                     | Área mínima de toque no app (44)                                                                                               |
| `fontFamily`, `textStyles`           | Plus Jakarta Sans e a escala de texto (`display`, `title`, `subtitle`, `body`, `bodyStrong`, `secondary`, `caption`)           |
| `contrastPairs`, `minContrast`       | Os pares de cor que a interface usa e o contraste mínimo de cada um (WCAG 2.2 AA)                                              |
| `relativeLuminance`, `contrastRatio` | O cálculo da WCAG, para os testes de tema dos apps                                                                             |

Use sempre o papel, nunca o valor: o modo escuro troca só os valores, pelo `paletteFor` (app na DEV-0219, web na
DEV-0220).

## Regras que o teste confere

- Cada par de `contrastPairs` atinge 4,5:1 (texto) ou 3:1 (borda de controle, ícone e anel de foco).
- O laranja `accent` não é texto sobre a areia (4,0:1). Para texto em laranja, use o `accentText`.
- A paleta é igual à tabela do guia: mudar um token sem mudar o guia, ou o contrário, derruba o teste.
- A paleta escura tem os mesmos papéis da clara, cada par de `contrastPairs` também passa nela, e ela é igual à
  tabela do modo escuro no guia.
- Espaçamento em múltiplos de 4 e nenhum texto abaixo de 12.

Os mutantes de `mutations/DEV-0194.json` e de `mutations/DEV-0203.json` provam essas guardas.

## Quando um valor muda

1. Mude o guia de identidade visual e o token, juntos.
2. Se a interface ganhou um par de cor novo, acrescente o par em `contrastPairs`.
3. Rode `pnpm --filter @fithub/design-tokens test`.

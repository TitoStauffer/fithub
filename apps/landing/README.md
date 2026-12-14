# landing

Landing page do FitHub (DEV-0355): fala com profissionais e clientes por igual, cada lado com o seu botão, e publica a
política de privacidade e os termos de uso. Site estático, sem servidor próprio e sem JavaScript no navegador.

## Como é feita

- **React + Vite + TypeScript, só no build.** O `vite build --ssr` compila o [`src/render.tsx`](src/render.tsx), e o
  [`scripts/prerender.ts`](scripts/prerender.ts) grava o HTML de cada página no `dist`. React, Vite e os demais pacotes
  são dependências de desenvolvimento: nada disso vai para o navegador.
- **Páginas:** `/` ([`HomePage.tsx`](src/HomePage.tsx)), `/privacidade/` e `/termos/` ([`LegalPage.tsx`](src/LegalPage.tsx)).
- **Textos legais:** a política e os termos saem dos arquivos oficiais
  ([política](../../docs/00-oficial/legal/politica-de-privacidade.md) e [termos](../../docs/00-oficial/legal/termos-de-uso.md)),
  importados como texto no build e convertidos por [`markdown.tsx`](src/markdown.tsx), que cobre só o que esses textos
  usam (títulos, parágrafos, listas, tabelas, negrito e links). Mudar o texto lá muda a página no build seguinte, sem
  cópia à mão. Link para documento sem página (termo de consentimento, ADR) fica como texto.
- **Visual:** o [guia de identidade visual](../../docs/00-oficial/identidade-visual.md). As cores vêm do
  `@fithub/design-tokens` como variáveis CSS (claro e, pelo aparelho, escuro), e o [`styles.css`](src/styles.css) não
  tem cor solta. A fonte é a Plus Jakarta Sans do `@fontsource-variable`, servida pelo próprio site. Os ícones
  (`favicon.svg`, `favicon.ico` e `apple-touch-icon.png`) são copiados de `apps/web/public` no build: uma cópia só no
  repositório.
- **Preços:** a tabela única [`plans.ts`](src/plans.ts), igual ao PRD, seção 9.2. Mudou o preço? Atualize o PRD, o
  `plans.ts` e o `plans.test.ts` juntos.

## Variáveis do build

| Variável                | Para quê                                                                                                                                         | Sem ela                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| `LANDING_WEB_URL`       | Endereço da web do profissional, para onde vão os botões "Criar conta de profissional" (a tela inicial da web tem "Criar conta de profissional") | `http://localhost:5173/`, a web do `pnpm dev` |
| `LANDING_SITE_URL`      | Endereço público da landing, para o `canonical`, o `og:url` e o `og:image`                                                                       | As três metatags ficam de fora                |
| `LANDING_SUPPORT_EMAIL` | E-mail de suporte no rodapé                                                                                                                      | O rodapé diz "Suporte: contato a definir"     |

Endereço que não é http(s) ou e-mail inválido derruba o build. O build avisa quando o site ou o suporte estão vazios.

## Comandos

Na raiz do repositório:

```sh
pnpm --filter landing run build     # gera o dist
pnpm --filter landing run preview   # serve o dist em http://localhost:4173
pnpm --filter landing run lint      # ESLint e Prettier
pnpm --filter landing run typecheck
pnpm --filter landing run test      # Vitest e Testing Library
```

Para ver uma mudança, rode o build de novo: sem JavaScript no navegador, não há servidor de desenvolvimento.

Como servir na VPS quando o domínio existir: [infra/README.md](../../infra/README.md), seção "Landing page".

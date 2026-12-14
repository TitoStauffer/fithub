// Último passo do build da landing (DEV-0355), no Node 24, que tira os tipos sozinho: grava o HTML estático de cada
// página no dist, com a fonte que o `vite build --ssr` emitiu e os ícones da marca, e apaga o módulo de renderização
// (.ssr). Nada de JavaScript vai para o navegador. As variáveis LANDING_* estão no src/config.ts e no README.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type * as Site from '../src/render';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ssr = join(root, '.ssr');
const dist = join(root, 'dist');

// O módulo é o src/render.tsx compilado: o tipo vem do próprio fonte.
const site = (await import(pathToFileURL(join(ssr, 'render.js')).href)) as typeof Site;
const { readLandingConfig, renderSite } = site;
const config = readLandingConfig(process.env);

rmSync(dist, { recursive: true, force: true });
for (const { file, html } of renderSite(config)) {
    const target = join(dist, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, html);
}
if (existsSync(join(ssr, 'assets'))) {
    cpSync(join(ssr, 'assets'), join(dist, 'assets'), { recursive: true });
}
// Os ícones são os da web (identidade-visual.md, "Ícone do app"): uma cópia só no repositório.
for (const icon of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png']) {
    cpSync(join(root, '..', 'web', 'public', icon), join(dist, icon));
}
rmSync(ssr, { recursive: true, force: true });

if (config.siteUrl === null) {
    console.warn('LANDING_SITE_URL vazia: o HTML sai sem canonical, og:url e og:image.');
}
if (config.supportEmail === null) {
    console.warn('LANDING_SUPPORT_EMAIL vazia: o rodapé diz que o contato de suporte está a definir.');
}
console.log(`Landing gerada em ${dist} (web do profissional: ${config.webUrl}).`);

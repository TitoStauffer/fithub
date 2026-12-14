import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { LandingConfig } from './config';
import { renderSite } from './render';

const config: LandingConfig = { webUrl: 'https://app.exemplo.com.br/', siteUrl: null, supportEmail: null };

function parse(html: string): Document {
    return new DOMParser().parseFromString(html, 'text/html');
}

function firstTitle(file: string): string {
    const source = readFileSync(join(process.cwd(), '..', '..', 'docs', '00-oficial', 'legal', file), 'utf8');
    return /^# (.*)$/m.exec(source)?.[1] ?? '';
}

describe('renderSite', () => {
    it('gera a página inicial, a política de privacidade e os termos', () => {
        expect(renderSite(config).map((page) => page.file)).toEqual([
            'index.html',
            'privacidade/index.html',
            'termos/index.html',
        ]);
    });

    it('cada página é um documento em português com um h1 só, título, descrição e ícones', () => {
        for (const { html } of renderSite(config)) {
            expect(html.startsWith('<!doctype html>')).toBe(true);
            const document = parse(html);
            expect(document.documentElement.getAttribute('lang')).toBe('pt-BR');
            expect(document.querySelectorAll('h1')).toHaveLength(1);
            expect(document.title).toContain('FitHub');
            expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBeTruthy();
            expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
                document.title,
            );
            expect(
                document.querySelector('link[rel="icon"][type="image/svg+xml"]')?.getAttribute('href'),
            ).toBe('/favicon.svg');
            expect(document.querySelector('script')).toBeNull();
            expect(document.querySelectorAll('header, main, footer')).toHaveLength(3);
        }
    });

    it('publica a política e os termos com o texto oficial de docs/00-oficial/legal', () => {
        const [, privacy, terms] = renderSite(config).map((page) => parse(page.html));
        expect(privacy?.querySelector('h1')?.textContent).toBe(firstTitle('politica-de-privacidade.md'));
        expect(terms?.querySelector('h1')?.textContent).toBe(firstTitle('termos-de-uso.md'));
        expect(privacy?.querySelectorAll('table').length).toBeGreaterThan(0);
        // O link dos termos para a política vira o caminho da página dela.
        expect(terms?.querySelector('main a[href="/privacidade/"]')).not.toBeNull();
    });

    it('sem o endereço do site, deixa de fora as metatags de endereço absoluto', () => {
        const document = parse(renderSite(config)[0]!.html);
        expect(document.querySelector('link[rel="canonical"]')).toBeNull();
        expect(document.querySelector('meta[property="og:url"]')).toBeNull();
        expect(document.querySelector('meta[property="og:image"]')).toBeNull();
    });

    it('com o endereço do site, cada página aponta para o próprio endereço e para a imagem', () => {
        const pages = renderSite({ ...config, siteUrl: 'https://exemplo.com.br/' }).map((page) =>
            parse(page.html),
        );
        expect(
            pages.map((page) => page.querySelector('link[rel="canonical"]')?.getAttribute('href')),
        ).toEqual([
            'https://exemplo.com.br/',
            'https://exemplo.com.br/privacidade/',
            'https://exemplo.com.br/termos/',
        ]);
        expect(pages[1]?.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe(
            'https://exemplo.com.br/privacidade/',
        );
        expect(pages[0]?.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
            'https://exemplo.com.br/apple-touch-icon.png',
        );
    });
});

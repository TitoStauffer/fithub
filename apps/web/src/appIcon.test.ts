// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// DEV-0348: a web usa o mesmo símbolo do app (maçã com halter) no favicon e no atalho do iPhone.
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8');
const publicFile = (name: string) => existsSync(fileURLToPath(new URL(`../public/${name}`, import.meta.url)));

describe('ícone da web', () => {
    it.each([
        ['<link rel="icon" href="/favicon.svg" type="image/svg+xml" />', 'favicon.svg'],
        ['<link rel="icon" href="/favicon.ico" sizes="any" />', 'favicon.ico'],
        ['<link rel="apple-touch-icon" href="/apple-touch-icon.png" />', 'apple-touch-icon.png'],
    ])('o index.html liga %s, e o arquivo existe', (link, file) => {
        expect(html).toContain(link);
        expect(publicFile(file)).toBe(true);
    });
});

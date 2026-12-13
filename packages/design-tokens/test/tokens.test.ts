import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
    colors,
    contrastPairs,
    darkColors,
    paletteFor,
    contrastRatio,
    fontFamily,
    minContrast,
    radius,
    relativeLuminance,
    space,
    textStyles,
    type ColorRoles,
} from '../src/index.ts';

const guide = readFileSync(new URL('../../../docs/00-oficial/identidade-visual.md', import.meta.url), 'utf8');

/** Nome de cada papel na tabela de paleta do guia. */
const guideNames: Record<string, keyof ColorRoles> = {
    Fundo: 'background',
    Cartão: 'surface',
    Texto: 'text',
    Apoio: 'textSecondary',
    Destaque: 'accent',
    'Sobre o destaque': 'onAccent',
    'Destaque sob o ponteiro': 'accentHover',
    'Destaque como texto': 'accentText',
    'Destaque suave': 'accentSoft',
    'Sobre o destaque suave': 'onAccentSoft',
    'Borda de controle': 'controlBorder',
    Divisor: 'divider',
    Perigo: 'danger',
    'Sobre o perigo': 'onDanger',
    'Perigo sob o ponteiro': 'dangerHover',
    Sucesso: 'success',
};

/** Linhas "| Papel | `#RRGGBB` | Uso |" da seção Paleta do guia. */
function guidePalette(): Map<string, string> {
    const section = guide.split('## Paleta')[1]?.split('### Contraste')[0] ?? '';
    const rows = [...section.matchAll(/^\| ([^|]+?) \| `(#[0-9A-F]{6})` \|/gim)];
    return new Map(rows.map(([, name = '', hex = '']) => [name, hex]));
}

/** Linhas "| Papel | `#RRGGBB` |" da tabela do modo escuro no guia (DEV-0203). */
function guideDarkPalette(): Map<string, string> {
    const section = guide.split('### Modo escuro')[1]?.split('\n## ')[0] ?? '';
    const rows = [...section.matchAll(/^\| ([^|]+?) \| `(#[0-9A-F]{6})` \|/gim)];
    return new Map(rows.map(([, name = '', hex = '']) => [name, hex]));
}

describe('tokens de design', () => {
    it('cada par de cor declarado atinge o contraste mínimo da WCAG 2.2 AA', () => {
        const failures = contrastPairs
            .map((pair) => ({
                ...pair,
                ratio: contrastRatio(colors[pair.foreground], colors[pair.background]),
            }))
            .filter((pair) => pair.ratio < minContrast[pair.kind])
            .map((pair) => `${pair.foreground} sobre ${pair.background}: ${pair.ratio.toFixed(2)}:1`);
        assert.deepEqual(failures, []);
    });

    it('cada par de cor declarado também atinge o mínimo na paleta escura (DEV-0203)', () => {
        const failures = contrastPairs
            .map((pair) => ({
                ...pair,
                ratio: contrastRatio(darkColors[pair.foreground], darkColors[pair.background]),
            }))
            .filter((pair) => pair.ratio < minContrast[pair.kind])
            .map((pair) => `${pair.foreground} sobre ${pair.background}: ${pair.ratio.toFixed(2)}:1`);
        assert.deepEqual(failures, []);
    });

    it('a paleta escura tem os mesmos papéis da clara e a escolha do esquema dá a paleta certa', () => {
        assert.deepEqual(Object.keys(darkColors).sort(), Object.keys(colors).sort());
        assert.equal(paletteFor('dark'), darkColors);
        assert.equal(paletteFor('light'), colors);
    });

    it('a paleta escura é igual à tabela do modo escuro no guia', () => {
        const fromGuide = guideDarkPalette();
        assert.deepEqual([...fromGuide.keys()].sort(), Object.keys(guideNames).sort());
        for (const [name, hex] of fromGuide) {
            const role = guideNames[name];
            assert.ok(role, `papel "${name}" fora do mapa`);
            assert.equal(darkColors[role].toUpperCase(), hex.toUpperCase(), `papel "${name}" no escuro`);
        }
    });

    it('os mínimos são os da WCAG 2.2 AA: 4,5:1 para texto e 3:1 para borda, ícone e foco', () => {
        assert.deepEqual(minContrast, { text: 4.5, nonText: 3 });
    });

    it('o destaque não serve de texto sobre a areia, e por isso o par não é declarado', () => {
        assert.ok(contrastRatio(colors.accent, colors.background) < minContrast.text);
        assert.ok(
            !contrastPairs.some(
                (pair) =>
                    pair.kind === 'text' && pair.foreground === 'accent' && pair.background === 'background',
            ),
        );
    });

    it('a luminância segue a definição da WCAG', () => {
        assert.equal(relativeLuminance('#FFFFFF'), 1);
        assert.equal(relativeLuminance('#000000'), 0);
        assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
        assert.equal(contrastRatio('#FFFFFF', '#000000'), 21);
        assert.throws(() => relativeLuminance('#FFF'), /#RRGGBB/);
    });

    it('a paleta é igual à tabela do guia de identidade visual', () => {
        const fromGuide = guidePalette();
        assert.deepEqual([...fromGuide.keys()].sort(), Object.keys(guideNames).sort());
        for (const [name, hex] of fromGuide) {
            const role = guideNames[name];
            assert.ok(role, `papel "${name}" fora do mapa`);
            assert.equal(colors[role].toUpperCase(), hex.toUpperCase(), `papel "${name}"`);
        }
        assert.deepEqual(Object.values(guideNames).sort(), Object.keys(colors).sort());
    });

    it('a fonte é a do guia', () => {
        assert.equal(fontFamily, 'Plus Jakarta Sans');
        assert.match(guide, /\*\*Plus Jakarta Sans\*\*/);
    });

    it('o espaçamento é em múltiplos de 4 e a escala de texto não desce de 12', () => {
        for (const value of Object.values(space)) assert.equal(value % 4, 0, `espaço ${value}`);
        for (const [name, style] of Object.entries(textStyles)) {
            assert.ok(style.fontSize >= 12, `texto ${name}`);
            assert.ok(style.lineHeight >= style.fontSize, `altura da linha de ${name}`);
        }
        assert.deepEqual(radius, { sm: 8, md: 14, lg: 18, full: 999 });
    });
});

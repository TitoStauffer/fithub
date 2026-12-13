// @vitest-environment node
import { colors, contrastRatio, darkColors, minContrast, type ColorRoles } from '@fithub/design-tokens';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('./index.css', import.meta.url)), 'utf8');

/** O valor `#rrggbb` de uma variável do `:root`. */
function token(name: string): string {
    const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(css);
    if (!match?.[1]) throw new Error(`--${name} não é uma cor #rrggbb no index.css`);
    return match[1].toUpperCase();
}

/** Cada variável do tema e o papel do guia de que ela vem (DEV-0201). */
const ROLES: Record<string, keyof ColorRoles> = {
    background: 'background',
    foreground: 'text',
    card: 'surface',
    'card-foreground': 'text',
    primary: 'accent',
    'primary-foreground': 'onAccent',
    'primary-hover': 'accentHover',
    'muted-foreground': 'textSecondary',
    accent: 'accentSoft',
    'accent-foreground': 'onAccentSoft',
    'accent-text': 'accentText',
    destructive: 'danger',
    'destructive-foreground': 'onDanger',
    'destructive-hover': 'dangerHover',
    success: 'success',
    border: 'divider',
    input: 'controlBorder',
    ring: 'accent',
};

/** Os pares que as telas usam: texto sobre fundo (4,5:1) e borda, ícone ou foco sobre fundo (3:1). */
const PAIRS: [string, string, 'text' | 'nonText'][] = [
    ['foreground', 'background', 'text'],
    ['card-foreground', 'card', 'text'],
    ['muted-foreground', 'background', 'text'],
    ['muted-foreground', 'card', 'text'],
    ['primary-foreground', 'primary', 'text'],
    ['accent-foreground', 'accent', 'text'],
    ['accent-text', 'background', 'text'],
    ['accent-text', 'card', 'text'],
    ['destructive', 'background', 'text'],
    ['destructive', 'card', 'text'],
    ['destructive-foreground', 'destructive', 'text'],
    // Hover dos botões (DEV-0339): o rótulo continua legível no destaque e no perigo escurecidos.
    ['primary-foreground', 'primary-hover', 'text'],
    ['destructive-foreground', 'destructive-hover', 'text'],
    ['success', 'card', 'text'],
    ['input', 'background', 'nonText'],
    ['input', 'card', 'nonText'],
    // WCAG 2.2, 1.4.11 (DEV-0144): o indicador de foco precisa de 3:1 sobre o fundo ao lado dele.
    ['ring', 'background', 'nonText'],
    ['ring', 'card', 'nonText'],
];

describe('tokens do tema da web (DEV-0201)', () => {
    it.each(Object.entries(ROLES))('--%s vem do papel "%s" do pacote de tokens', (name, role) => {
        expect(token(name)).toBe(colors[role].toUpperCase());
    });

    it.each(PAIRS)('%s sobre %s tem o contraste mínimo (%s)', (foreground, background, kind) => {
        expect(contrastRatio(token(foreground), token(background))).toBeGreaterThanOrEqual(minContrast[kind]);
    });

    it('o claro avisa o navegador do esquema, para os controles nativos seguirem o tema', () => {
        expect(/:root \{[^}]*color-scheme: light;/.exec(css)).not.toBeNull();
    });

    it('a fonte da web é a Plus Jakarta Sans, carregada pelo pacote, sem servidor de fora', () => {
        expect(css).toContain("@import '@fontsource-variable/plus-jakarta-sans';");
        expect(css).toMatch(/--font-sans:\s*'Plus Jakarta Sans Variable'/);
        expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    });
});

/** O corpo de um bloco do index.css, pelo seletor; os blocos escuros não têm chave dentro. */
function block(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`bloco "${selector}" ausente no index.css`);
    const body = css.slice(start + selector.length + 2);
    return body.slice(0, body.indexOf('}'));
}

/** O valor `#rrggbb` de uma variável num bloco. */
function tokenIn(body: string, name: string): string {
    const match = new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i').exec(body);
    if (!match?.[1]) throw new Error(`--${name} não é uma cor #rrggbb no bloco`);
    return match[1].toUpperCase();
}

// Modo escuro (DEV-0220): o bloco do aparelho (sem escolha "Claro") e o da escolha "Escuro" têm as cores de darkColors.
const DARK_BLOCKS: [string, string][] = [
    [
        'de acordo com o aparelho',
        "@media (prefers-color-scheme: dark) {\n    :root:not([data-theme='light'])",
    ],
    ['escolha "Escuro"', ":root[data-theme='dark']"],
];

describe('tokens do modo escuro da web (DEV-0220)', () => {
    it('o bloco do aparelho segue o prefers-color-scheme, a menos que a pessoa tenha escolhido "Claro"', () => {
        expect(css).toContain("@media (prefers-color-scheme: dark) {\n    :root:not([data-theme='light']) {");
    });

    describe.each(DARK_BLOCKS)('bloco %s', (_, selector) => {
        const body = () => block(selector);

        it('avisa o navegador do esquema escuro', () => {
            expect(body()).toContain('color-scheme: dark;');
        });

        it.each(Object.entries(ROLES))('--%s vem do papel "%s" da paleta escura', (name, role) => {
            expect(tokenIn(body(), name)).toBe(darkColors[role].toUpperCase());
        });

        it.each(PAIRS)(
            '%s sobre %s tem o contraste mínimo no escuro (%s)',
            (foreground, background, kind) => {
                expect(
                    contrastRatio(tokenIn(body(), foreground), tokenIn(body(), background)),
                ).toBeGreaterThanOrEqual(minContrast[kind]);
            },
        );
    });
});

// Toda cor da web vem do tema (DEV-0201): nenhuma classe de cor fixa do Tailwind nem `#RRGGBB` solto nas telas.
const root = fileURLToPath(new URL('.', import.meta.url));
const LOOSE_COLOR =
    /\b(?:text|bg|border|ring|fill|stroke|outline|divide|from|to|via)-(?:red|amber|green|gray|slate|zinc|neutral|stone|orange|yellow|lime|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b|['"`]#[0-9a-f]{3,8}['"`]/i;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

describe('cores da web', () => {
    it('nenhuma tela ou componente usa cor fixa fora do tema', () => {
        const files = sourceFiles(root);
        const loose = files.flatMap((file) =>
            readFileSync(file, 'utf8')
                .split('\n')
                .flatMap((line, index) =>
                    LOOSE_COLOR.test(line) ? [`${relative(root, file)}:${index + 1}: ${line.trim()}`] : [],
                ),
        );

        expect(files.length).toBeGreaterThan(20);
        expect(loose).toEqual([]);
    });
});

/** O corpo da regra de um seletor da camada base, pelo seletor exato. */
function rule(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`regra "${selector}" ausente no index.css`);
    const body = css.slice(start + selector.length + 2);
    return body.slice(0, body.indexOf('}'));
}

// Hover e foco da web (DEV-0339): definidos uma vez na camada base, valem para todo botão e todo link das telas.
describe('hover e foco da camada base (DEV-0339)', () => {
    it('botão habilitado tem o cursor de mão, e o desabilitado não', () => {
        expect(css).toContain("button:not(:disabled),\n    [role='button']:not([aria-disabled='true']) {");
        expect(rule("[role='button']:not([aria-disabled='true'])")).toContain('cursor: pointer;');
    });

    it('o link é sublinhado com folga e, sob o ponteiro, o sublinhado engrossa', () => {
        expect(rule('    a')).toContain('text-underline-offset: 4px;');
        const hover = rule('a:hover');
        expect(hover).toContain('text-decoration-line: underline;');
        expect(hover).toContain('text-decoration-thickness: 2px;');
    });

    it('todo elemento focável pelo teclado tem o anel no destaque, afastado do elemento', () => {
        const focus = rule(':focus-visible');
        expect(focus).toContain('outline: 2px solid var(--ring);');
        expect(focus).toContain('outline-offset: 2px;');
    });

    it('os papéis sob o ponteiro entram no tema do Tailwind, para as classes hover: dos botões', () => {
        expect(css).toContain('--color-primary-hover: var(--primary-hover);');
        expect(css).toContain('--color-destructive-hover: var(--destructive-hover);');
    });
});

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// Toda cor do app vem do papel no pacote de tokens (DEV-0195, guia de identidade visual): nenhum `#RRGGBB` solto no
// código dos componentes base. Cor nova entra no pacote, com o par de contraste. As telas entram nesta guarda quando
// passarem para os componentes (DEV-0210).
const root = __dirname;
const LOOSE_COLOR = /['"`]#[0-9a-f]{3,8}['"`]|\brgba?\(/i;

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

describe('cores do app', () => {
    it('nenhum componente base usa cor solta', () => {
        const files = sourceFiles(root);
        const loose = files.flatMap((file) =>
            readFileSync(file, 'utf8')
                .split('\n')
                .flatMap((line, index) =>
                    LOOSE_COLOR.test(line) ? [`${relative(root, file)}:${index + 1}: ${line.trim()}`] : [],
                ),
        );

        expect(files.length).toBeGreaterThan(8);
        expect(loose).toEqual([]);
    });

    it('a regra pega cor em hexadecimal e em rgb', () => {
        expect(LOOSE_COLOR.test("color: '#ccc'")).toBe(true);
        expect(LOOSE_COLOR.test('borderColor: "#B85A1E"')).toBe(true);
        expect(LOOSE_COLOR.test("backgroundColor: 'rgba(0,0,0,0.5)'")).toBe(true);
        expect(LOOSE_COLOR.test('// aprendizado do PR #202')).toBe(false);
        expect(LOOSE_COLOR.test('color: colors.accent')).toBe(false);
    });
});

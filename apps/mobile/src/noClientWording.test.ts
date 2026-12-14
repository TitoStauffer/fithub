import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/*
 * DEV-0356: o app fala com a pessoa por "você" e nunca a chama de cliente. "cliente" é o papel da conta (`client`) e
 * aparece só em identificadores, rotas e comentários, que não chegam à tela.
 */

const ROOT = join(__dirname, '..');

/** O código do app que vira tela: o `App.tsx` e todo `.ts` e `.tsx` de `src`, menos os testes. */
function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return sources(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

/** O código sem os comentários, que falam do papel `client` e não aparecem na tela. */
function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

/**
 * O que ainda diz "cliente" de propósito, por arquivo. Vazio: hoje nenhum texto do app precisa da palavra. Uma exceção
 * nova entra aqui com o motivo (por exemplo, uma mensagem da API que o app reconhece pelo texto).
 */
const ALLOWED: Record<string, string[]> = {};

describe('nenhum texto do app diz cliente (DEV-0356)', () => {
    const files = [join(ROOT, 'App.tsx'), ...sources(join(ROOT, 'src'))].map((path) => ({
        name: relative(ROOT, path).replaceAll('\\', '/'),
        source: withoutComments(readFileSync(path, 'utf8')),
    }));

    it('acha o código das telas', () => {
        expect(files.map((file) => file.name)).toEqual(
            expect.arrayContaining(['App.tsx', 'src/features/auth/SignInScreen.tsx', 'src/lib/api.ts']),
        );
        expect(files.some((file) => file.name.endsWith('.test.ts') || file.name.endsWith('.test.tsx'))).toBe(
            false,
        );
    });

    it('nenhum arquivo diz cliente fora dos comentários e das exceções listadas', () => {
        for (const { name, source } of files) {
            let rest = source;
            for (const allowed of ALLOWED[name] ?? []) rest = rest.replaceAll(allowed, '');
            expect({ name, found: rest.match(/[Cc]lientes?\b/g) ?? [] }).toEqual({ name, found: [] });
        }
    });
});

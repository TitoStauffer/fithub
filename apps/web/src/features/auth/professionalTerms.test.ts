// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { professionalTerms } from './professionalTerms';

describe('termo por profissão (DEV-0356)', () => {
    it('o personal vê aluno e alunos', () => {
        expect(professionalTerms(['client', 'personal'])).toEqual({
            one: 'aluno',
            many: 'alunos',
            One: 'Aluno',
            Many: 'Alunos',
        });
    });

    it('a nutricionista vê paciente e pacientes', () => {
        expect(professionalTerms(['client', 'nutritionist'])).toEqual({
            one: 'paciente',
            many: 'pacientes',
            One: 'Paciente',
            Many: 'Pacientes',
        });
    });

    it('com as duas profissões, o texto comum fala em alunos e pacientes', () => {
        expect(professionalTerms(['personal', 'nutritionist'])).toEqual({
            one: 'aluno ou paciente',
            many: 'alunos e pacientes',
            One: 'Aluno ou paciente',
            Many: 'Alunos e pacientes',
        });
    });

    it('sem profissão (a entrada pública), vale o texto comum', () => {
        expect(professionalTerms([]).many).toBe('alunos e pacientes');
        expect(professionalTerms(['client', 'admin']).one).toBe('aluno ou paciente');
    });
});

const SRC = fileURLToPath(new URL('../..', import.meta.url));

/** O código da web que o profissional vê: todo `.ts` e `.tsx` de `src`, menos os testes e a área do admin. */
function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return path.endsWith(join('features', 'admin')) ? [] : sources(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
    });
}

/** O código sem os comentários, que falam do papel `client` e não aparecem na tela. */
function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

/**
 * O que ainda diz "cliente" de propósito. A área do admin fica de fora da varredura: lá "cliente" é o papel da conta na
 * plataforma, não quem o profissional acompanha.
 */
const ALLOWED: Record<string, string[]> = {
    // A web reconhece a mensagem da API (saúde ainda não informada) para não confundir com acesso encerrado.
    'lib/clientApi.ts': ["error.message.startsWith('O cliente ainda não informou')"],
};

describe('nenhum texto da web do profissional diz cliente (DEV-0356)', () => {
    const files = sources(SRC).map((path) => ({
        name: relative(SRC, path).replaceAll('\\', '/'),
        source: withoutComments(readFileSync(path, 'utf8')),
    }));

    it('acha o código das telas', () => {
        expect(files.map((file) => file.name)).toEqual(
            expect.arrayContaining(['App.tsx', 'features/clients/ClientsPage.tsx', 'lib/clientApi.ts']),
        );
        expect(files.some((file) => file.name.startsWith('features/admin/'))).toBe(false);
    });

    it('só as rotas de /app/clientes e as exceções listadas ainda dizem cliente', () => {
        for (const { name, source } of files) {
            // A rota não muda (só o texto exibido muda): `/app/clientes` e os `path="clientes/..."` do App.
            let rest = source.replace(/\/app\/clientes|(?<=")clientes(?=[/"])/g, '');
            for (const allowed of ALLOWED[name] ?? []) rest = rest.replaceAll(allowed, '');
            expect(rest.match(/[Cc]lientes?\b/g) ?? [], name).toEqual([]);
        }
    });
});

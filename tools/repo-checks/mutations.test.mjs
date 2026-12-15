import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { changedManifests, withManifestAreas } from './ci-changes.mjs';
import {
  applyMutant, defaultRun, manifestAreas, MAX_SHARDS, parseShard, runManifests, shardSlice, summaryLine, validateManifest,
} from './mutations.mjs';

/** Repositório temporário com um arquivo alvo e os manifestos dados. */
function withRepo(files, callback) {
  const root = mkdtempSync(join(tmpdir(), 'mutations-'));
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(root, path, '..'), { recursive: true });
      writeFileSync(join(root, path), content);
    }
    return callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const mutant = (overrides = {}) => ({
  id: 'M1', description: 'guarda removida', area: 'tools', file: 'src/guard.mjs',
  find: 'if (!ok) throw new Error();', replace: '', command: ['node', '--test'], ...overrides,
});
const manifest = (mutants, issue = 'DEV-0116') => ({ issue, mutants });
const GUARD = 'export function guard(ok) {\n  if (!ok) throw new Error();\n}\n';
/** O arquivo alvo está sem mutante (comando falso: passa sem mutante e falha com ele). */
const guardIntact = (root) => readFileSync(join(root, 'src/guard.mjs'), 'utf8').includes('throw');

// --- validação do manifesto ---

test('manifesto válido não tem problemas', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    assert.deepEqual(validateManifest(manifest([mutant()]), 'mutations/DEV-0116.json', root), []);
  });
});

test('manifesto fora do formato é recusado com o motivo', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    const check = (value, file = 'mutations/DEV-0116.json') => validateManifest(value, file, root).join(' | ');
    assert.match(check(manifest([mutant()]), 'mutations/tarefa.json'), /DEV-NNNN/);
    assert.match(check(manifest([mutant()], 'DEV-0001')), /"issue" precisa ser "DEV-0116"/);
    assert.match(check(manifest([])), /ao menos um mutante/);
    assert.match(check(manifest([mutant(), mutant()])), /"id" repetido/);
    assert.match(check(manifest([mutant({ area: 'web' })])), /"area"/);
    for (const file of ['../fora.mjs', '/etc/passwd', 'src\\guard.mjs', 'src/../../fora.mjs']) {
      assert.match(check(manifest([mutant({ file })])), /dentro do repositório/, file);
    }
    assert.match(check(manifest([mutant({ file: 'src/nao-existe.mjs' })])), /arquivo não existe/);
    assert.match(check(manifest([mutant({ find: '' })])), /"find" vazio/);
    assert.match(check(manifest([mutant({ replace: mutant().find })])), /"replace" precisa ser texto diferente/);
    assert.match(check(manifest([mutant({ command: ['bash', '-c', 'exit 1'] })])), /fora da lista/);
    assert.match(check(manifest([mutant({ command: [] })])), /lista de argumentos/);
    assert.match(check(manifest([mutant({ description: ' ' })])), /"description" vazio/);
  });
});

// --- aplicação do mutante ---

test('mutante morto: o comando falha com o mutante e o arquivo volta ao original', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    let seen;
    const result = applyMutant(mutant(), { root, run: () => { seen = readFileSync(join(root, 'src/guard.mjs'), 'utf8'); return 1; } });
    assert.equal(result.outcome, 'KILLED');
    assert.ok(!seen.includes('throw'), 'o comando roda com o mutante aplicado');
    assert.equal(readFileSync(join(root, 'src/guard.mjs'), 'utf8'), GUARD);
  });
});

test('mutante que sobrevive é reportado', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    const result = applyMutant(mutant(), { root, run: () => 0 });
    assert.equal(result.outcome, 'SURVIVED');
    assert.equal(readFileSync(join(root, 'src/guard.mjs'), 'utf8'), GUARD);
  });
});

test('trecho que não aparece exatamente uma vez não é aplicado', () => {
  withRepo({ 'src/guard.mjs': `${GUARD}${GUARD}` }, (root) => {
    let ran = false;
    assert.equal(applyMutant(mutant(), { root, run: () => { ran = true; return 1; } }).outcome, 'ANCHOR_NOT_UNIQUE');
    assert.equal(applyMutant(mutant({ find: 'nao existe' }), { root, run: () => 1 }).outcome, 'ANCHOR_NOT_UNIQUE');
    assert.equal(ran, false);
  });
});

test('arquivo é restaurado mesmo se o comando lançar, e restauração que falha é reportada', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    assert.throws(() => applyMutant(mutant(), { root, run: () => { throw new Error('quebrou'); } }), /quebrou/);
    assert.equal(readFileSync(join(root, 'src/guard.mjs'), 'utf8'), GUARD);
    // Uma escrita que ignora a restauração (segunda chamada) deixa o mutante no arquivo: isso é falha.
    let writes = 0;
    const write = (path, content) => { writes += 1; if (writes === 1) writeFileSync(path, content); };
    assert.equal(applyMutant(mutant(), { root, run: () => 1, write }).outcome, 'NOT_RESTORED');
  });
});

test('trecho com LF casa com arquivo em CRLF (checkout no Windows) e o original volta byte a byte', () => {
  const crlf = GUARD.replace(/\n/g, '\r\n');
  withRepo({ 'src/guard.mjs': crlf }, (root) => {
    const result = applyMutant(mutant({ find: '{\n  if (!ok) throw new Error();', replace: '{' }), { root, run: () => 1 });
    assert.equal(result.outcome, 'KILLED');
    assert.equal(readFileSync(join(root, 'src/guard.mjs'), 'utf8'), crlf);
  });
});

// --- manifestos e áreas ---

test('roda só os mutantes da área e junta os erros de todos os manifestos', () => {
  withRepo({
    'src/guard.mjs': GUARD,
    'mutations/DEV-0116.json': JSON.stringify(manifest([mutant(), mutant({ id: 'M2', area: 'java' })])),
    'mutations/DEV-0117.json': '{ não é json',
  }, (root) => {
    const ran = [];
    const { results, errors } = runManifests(['mutations/DEV-0116.json', 'mutations/DEV-0117.json'], 'tools', {
      root, run: (command) => { ran.push(command); return guardIntact(root) ? 0 : 1; },
    });
    assert.deepEqual(results.map(({ id, outcome }) => [id, outcome]), [['M1', 'KILLED']]);
    // Uma execução de base (sem mutante) e uma com o mutante, só da área tools.
    assert.equal(ran.length, 2);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /DEV-0117\.json: JSON inválido/);
  });
});

test('mutante sobrevivente vira erro do manifesto', () => {
  withRepo({ 'src/guard.mjs': GUARD, 'mutations/DEV-0116.json': JSON.stringify(manifest([mutant()])) }, (root) => {
    const { errors } = runManifests(['mutations/DEV-0116.json'], 'tools', { root, run: () => 0 });
    assert.match(errors[0], /M1: SURVIVED/);
  });
});

// Code Review do PR #188 (HIGH): comando que já falha sem mutante (teste inexistente, executável ausente)
// "matava" qualquer mutante. A execução de base precisa passar, e erro de execução nunca é KILLED.
test('comando que falha sem mutante não prova nada: o mutante nem é aplicado', () => {
  withRepo({ 'src/guard.mjs': GUARD, 'mutations/DEV-0116.json': JSON.stringify(manifest([mutant(), mutant({ id: 'M2' })])) }, (root) => {
    let mutatedRuns = 0;
    const { results, errors } = runManifests(['mutations/DEV-0116.json'], 'tools', {
      root, run: () => { if (!guardIntact(root)) mutatedRuns += 1; return 1; },
    });
    assert.deepEqual(results.map(({ outcome }) => outcome), ['BASELINE_FAILED', 'BASELINE_FAILED']);
    assert.match(errors[0], /M1: BASELINE_FAILED — o comando falha sem mutante \(saiu com 1\)/);
    assert.equal(mutatedRuns, 0);
  });
});

test('comando que não executa vira erro, na base ou com o mutante, nunca KILLED', () => {
  withRepo({ 'src/guard.mjs': GUARD, 'mutations/DEV-0116.json': JSON.stringify(manifest([mutant()])) }, (root) => {
    const notFound = runManifests(['mutations/DEV-0116.json'], 'tools', { root, run: () => { throw new Error('comando não executou (ENOENT)'); } });
    assert.deepEqual(notFound.results.map(({ outcome }) => outcome), ['BASELINE_FAILED']);
    assert.match(notFound.errors[0], /ENOENT/);

    // Passa sem mutante e quebra ao executar com ele (timeout, sinal): erro de execução, não morte.
    const crash = runManifests(['mutations/DEV-0116.json'], 'tools', {
      root, run: () => { if (guardIntact(root)) return 0; throw new Error('comando interrompido por SIGKILL'); },
    });
    assert.deepEqual(crash.results.map(({ outcome }) => outcome), ['COMMAND_ERROR']);
    assert.equal(readFileSync(join(root, 'src/guard.mjs'), 'utf8'), GUARD);
  });
});

test('o executor padrão lança quando o executável não existe', { skip: process.platform === 'win32' && 'No Windows o executável passa pelo cmd, que devolve código 1 em vez de ENOENT; o CI roda em Linux (DEV-0116)' }, () => {
  assert.throws(() => defaultRun(['comando-que-nao-existe-dev0116'], tmpdir()), /comando não executou \(ENOENT\)/);
  assert.equal(defaultRun(['node', '-e', 'process.exit(3)'], tmpdir()), 3);
});

test('argumento com metacaractere de shell é recusado', () => {
  withRepo({ 'src/guard.mjs': GUARD }, (root) => {
    for (const part of ['a&b', 'x|y', '>out', '%PATH%', 'a^b', '"q"']) {
      assert.match(validateManifest(manifest([mutant({ command: ['node', part] })]), 'mutations/DEV-0116.json', root).join(' '), /metacaractere/, part);
    }
    assert.deepEqual(validateManifest(manifest([mutant({ command: ['mvn', '-Dtest=Foo#bar', '-pl', 'services/a'] })]), 'mutations/DEV-0116.json', root), []);
  });
});

test('manifestos alterados ligam as áreas que citam; manifesto ilegível liga todas', () => {
  withRepo({
    'mutations/DEV-0116.json': JSON.stringify(manifest([mutant({ area: 'java' }), mutant({ id: 'M2', area: 'apps' })])),
    'mutations/DEV-0117.json': 'quebrado',
    'mutations/notas.md': '# não é manifesto',
  }, (root) => {
    assert.deepEqual(manifestAreas(['mutations/DEV-0116.json'], root), ['apps', 'java']);
    assert.deepEqual(manifestAreas(['mutations/DEV-0117.json'], root), ['apps', 'java', 'tools']);
    assert.deepEqual(changedManifests(['mutations/DEV-0116.json', 'mutations/notas.md', 'mutations/DEV-0999.json', 'src/x.ts'], root),
      ['mutations/DEV-0116.json']);
    assert.deepEqual(withManifestAreas({ java: false, apps: false, infra: false }, ['java', 'tools']), { java: true, apps: false, infra: false });
  });
});

// --- fragmentos (DEV-0363) ---

test('fragmentos cobrem cada item exatamente uma vez, em blocos contíguos e determinísticos', () => {
  for (const length of [0, 1, 3, 4, 5, 79, 80, 99]) {
    const items = Array.from({ length }, (_, index) => index);
    for (const total of [1, 2, 3, 4, 7, MAX_SHARDS]) {
      const slices = Array.from({ length: total }, (_, index) => shardSlice(items, index + 1, total));
      assert.deepEqual(slices.flat(), items, `${length} itens em ${total}: todos, uma vez, na ordem`);
      const sizes = slices.map((slice) => slice.length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${length} itens em ${total}: tamanhos ${sizes}`);
      assert.deepEqual(Array.from({ length: total }, (_, index) => shardSlice(items, index + 1, total)), slices, 'determinístico');
    }
  }
  // Mais fragmentos que itens: os excedentes ficam vazios, e nenhum item se perde nem repete.
  assert.deepEqual([1, 2, 3, 4].map((index) => shardSlice(['a', 'b'], index, 4)), [[], ['a'], [], ['b']]);
});

test('--shard aceita só i/n com 1 <= i <= n <= MAX_SHARDS', () => {
  assert.deepEqual(parseShard('2/4'), { index: 2, total: 4 });
  assert.deepEqual(parseShard(`${MAX_SHARDS}/${MAX_SHARDS}`), { index: MAX_SHARDS, total: MAX_SHARDS });
  for (const value of [undefined, '', '0/4', '5/4', '1/0', '2', '1/4/2', 'a/4', '-1/4', '1.5/4', `1/${MAX_SHARDS + 1}`]) {
    assert.throws(() => parseShard(value), /--shard precisa ser i\/n/, String(value));
  }
});

test('cada fragmento roda só os seus mutantes, com a execução de base dos seus comandos', () => {
  const mutants = [1, 2, 3, 4, 5].map((n) => mutant({ id: `M${n}`, find: `if (!ok${n})`, replace: `if (ok${n})`, command: ['node', `t${n}`] }));
  const source = 'export function guard() {\n' + [1, 2, 3, 4, 5].map((n) => `  if (!ok${n}) throw new Error();\n`).join('') + '}\n';
  withRepo({
    'src/guard.mjs': source,
    'mutations/DEV-0116.json': JSON.stringify(manifest(mutants.slice(0, 3))),
    'mutations/DEV-0117.json': JSON.stringify(manifest([...mutants.slice(3), mutant({ id: 'J1', area: 'java' })], 'DEV-0117')),
  }, (root) => {
    const files = ['mutations/DEV-0116.json', 'mutations/DEV-0117.json'];
    const seen = [];
    for (const index of [1, 2, 3]) {
      const commands = [];
      const { results, errors, areaTotal } = runManifests(files, 'tools', {
        root, shard: { index, total: 3 },
        run: (command) => { commands.push(command[1]); return readFileSync(join(root, 'src/guard.mjs'), 'utf8') === source ? 0 : 1; },
      });
      assert.deepEqual(errors, []);
      assert.equal(areaTotal, 5, 'o total conta só a área, em todos os manifestos');
      // Só os comandos do fragmento rodam: uma vez sem mutante (base) e uma vez com ele.
      const own = results.map(({ id }) => `t${id.slice(1)}`);
      assert.deepEqual([...commands].sort(), [...own, ...own].sort());
      seen.push(...results.map(({ manifest: file, id, outcome }) => `${file}#${id}:${outcome}`));
    }
    assert.deepEqual(seen, [
      'mutations/DEV-0116.json#M1:KILLED', 'mutations/DEV-0116.json#M2:KILLED', 'mutations/DEV-0116.json#M3:KILLED',
      'mutations/DEV-0117.json#M4:KILLED', 'mutations/DEV-0117.json#M5:KILLED',
    ]);
  });
});

test('manifesto inválido é erro em todos os fragmentos, e sobrevivente reprova só o fragmento dele', () => {
  withRepo({
    'src/guard.mjs': GUARD,
    'mutations/DEV-0116.json': JSON.stringify(manifest([mutant(), mutant({ id: 'M2', find: 'export function', replace: 'function' })])),
    'mutations/DEV-0117.json': '{ não é json',
  }, (root) => {
    const files = ['mutations/DEV-0116.json', 'mutations/DEV-0117.json'];
    // M1 morre (o comando falha sem a guarda); M2 sobrevive (o comando só olha a guarda).
    const run = () => (guardIntact(root) ? 0 : 1);
    const first = runManifests(files, 'tools', { root, run, shard: { index: 1, total: 2 } });
    const second = runManifests(files, 'tools', { root, run, shard: { index: 2, total: 2 } });
    assert.deepEqual(first.results.map(({ id, outcome }) => [id, outcome]), [['M1', 'KILLED']]);
    assert.deepEqual(second.results.map(({ id, outcome }) => [id, outcome]), [['M2', 'SURVIVED']]);
    assert.match(first.errors.join(' | '), /DEV-0117\.json: JSON inválido/);
    assert.match(second.errors.join(' | '), /DEV-0117\.json: JSON inválido/);
    assert.match(second.errors.join(' | '), /M2: SURVIVED/);
    assert.doesNotMatch(first.errors.join(' | '), /SURVIVED/);
  });
});

test('o resumo do job mostra o fragmento, os mutantes, os mortos, os erros e o tempo', () => {
  const outcome = { results: [{ outcome: 'KILLED' }, { outcome: 'SURVIVED' }], errors: ['x'], areaTotal: 79 };
  assert.equal(summaryLine('java', { index: 2, total: 4 }, outcome, 431), '| java | 2/4 | 2 de 79 | 1 | 1 | 431 s |');
});

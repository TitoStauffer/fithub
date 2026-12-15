#!/usr/bin/env node
// Verificação por mutação com mutantes declarados (DEV-0116). Cada tarefa que cria guarda nova traz
// mutations/<CHAVE>.json; o CI aplica cada mutante, roda o comando de teste declarado e exige que ele
// falhe. Formato do manifesto em docs/00-oficial/ENGENHARIA.md (seção de testes).
//
//   node tools/repo-checks/mutations.mjs --area <java|apps|tools> [--shard <i>/<n>] <manifesto>...
//
// --shard (DEV-0363): roda só o fragmento i de n dos mutantes da área, para o CI dividir os mutantes java
// em jobs paralelos. Os fragmentos são blocos contíguos e determinísticos da lista de mutantes da área
// (na ordem dos manifestos e dos mutantes): juntos cobrem cada mutante exatamente uma vez.
//
// Falha quando: o manifesto é inválido; o comando falha já sem mutante (execução de base) ou não executa;
// um trecho não aparece exatamente uma vez no arquivo; um mutante sobrevive (o comando termina com
// sucesso); ou o arquivo não volta byte a byte ao original.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AREAS = ['java', 'apps', 'tools'];
// Executáveis que um mutante pode chamar, com argv explícito e sem shell. Não é barreira de segurança: o
// manifesto vem do PR, como os testes, e `node -e` ou `npm exec` rodam qualquer código; a lista só
// mantém os manifestos no padrão das ferramentas do repositório. O job de mutação não recebe segredos.
export const ALLOWED_COMMANDS = new Set(['mvn', 'pnpm', 'node', 'npm']);
// Metacaracteres que o cmd do Windows interpretaria ao repassar o argv (execução local); recusados em
// qualquer sistema para o manifesto valer igual no CI e na máquina de quem roda.
const SHELL_METACHARACTERS = /[&|<>^%"]/;
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const COMMAND_TIMEOUT_MS = 20 * 60 * 1000;
// Teto do número de fragmentos: o CI usa poucos jobs; um valor maior é engano de digitação.
export const MAX_SHARDS = 20;

/** Problemas do manifesto (lista vazia quando é válido). O nome do arquivo precisa ser a chave. */
export function validateManifest(manifest, fileName, root = ROOT) {
  const problems = [];
  const key = basename(fileName, '.json');
  if (!/^DEV-\d{4}$/.test(key)) problems.push(`nome do manifesto precisa ser mutations/DEV-NNNN.json: ${fileName}`);
  if (manifest?.issue !== key) problems.push(`"issue" precisa ser "${key}"`);
  const mutants = manifest?.mutants;
  if (!Array.isArray(mutants) || mutants.length === 0) {
    problems.push('"mutants" precisa ser uma lista com ao menos um mutante');
    return problems;
  }
  const ids = new Set();
  for (const [index, mutant] of mutants.entries()) {
    const where = `mutante ${mutant?.id ?? `#${index + 1}`}`;
    if (typeof mutant?.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(mutant.id)) problems.push(`${where}: "id" inválido`);
    else if (ids.has(mutant.id)) problems.push(`${where}: "id" repetido`);
    else ids.add(mutant.id);
    if (typeof mutant?.description !== 'string' || mutant.description.trim() === '') problems.push(`${where}: "description" vazio`);
    if (!AREAS.includes(mutant?.area)) problems.push(`${where}: "area" precisa ser ${AREAS.join(', ')}`);
    if (typeof mutant?.file !== 'string' || !insideRepository(mutant.file, root)) problems.push(`${where}: "file" precisa ser um caminho relativo dentro do repositório`);
    else if (!existsSync(resolve(root, mutant.file))) problems.push(`${where}: arquivo não existe: ${mutant.file}`);
    if (typeof mutant?.find !== 'string' || mutant.find === '') problems.push(`${where}: "find" vazio`);
    if (typeof mutant?.replace !== 'string' || mutant.replace === mutant?.find) problems.push(`${where}: "replace" precisa ser texto diferente de "find"`);
    const command = mutant?.command;
    if (!Array.isArray(command) || command.length === 0 || command.some((part) => typeof part !== 'string' || part === '')) {
      problems.push(`${where}: "command" precisa ser uma lista de argumentos`);
    } else if (!ALLOWED_COMMANDS.has(command[0])) {
      problems.push(`${where}: comando "${command[0]}" fora da lista (${[...ALLOWED_COMMANDS].join(', ')})`);
    } else if (command.some((part) => SHELL_METACHARACTERS.test(part))) {
      problems.push(`${where}: argumento do "command" com metacaractere de shell (& | < > ^ % ")`);
    }
  }
  return problems;
}

function insideRepository(path, root) {
  if (isAbsolute(path) || path.includes('\\')) return false;
  const target = normalize(resolve(root, path));
  return target.startsWith(normalize(root).replace(/[\\/]$/, '') + sep) && !path.split('/').includes('..');
}

function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

function occurrences(text, part) {
  let count = 0;
  for (let index = text.indexOf(part); index >= 0; index = text.indexOf(part, index + 1)) count += 1;
  return count;
}

/**
 * Roda o comando com argv, sem shell; no Windows, mvn/pnpm/npm são .cmd e precisam do cmd. Devolve o
 * código de saída. Comando que não inicia (executável ausente), estoura o tempo ou morre por sinal lança
 * erro: isso nunca pode contar como mutante morto (Code Review do PR #188).
 */
export function defaultRun(command, root) {
  const windowsShim = process.platform === 'win32' && command[0] !== 'node';
  const result = windowsShim
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', ...command], { cwd: root, stdio: 'inherit', timeout: COMMAND_TIMEOUT_MS })
    : spawnSync(command[0], command.slice(1), { cwd: root, stdio: 'inherit', timeout: COMMAND_TIMEOUT_MS });
  if (result.error) throw new Error(`comando não executou (${result.error.code ?? result.error.message}): ${command.join(' ')}`);
  if (result.status === null) throw new Error(`comando interrompido por ${result.signal ?? 'sinal'}: ${command.join(' ')}`);
  return result.status;
}

/**
 * Aplica um mutante: troca o trecho único, roda o comando e restaura. Devolve o resultado; o arquivo é
 * restaurado mesmo se o comando lançar, e a restauração é conferida pelo hash.
 */
export function applyMutant(mutant, { root = ROOT, run = defaultRun, write = writeFileSync } = {}) {
  const path = resolve(root, mutant.file);
  const original = readFileSync(path);
  const text = original.toString('utf8');
  // O trecho pode estar com LF no manifesto e CRLF no arquivo (checkout no Windows).
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const find = mutant.find.replace(/\r?\n/g, eol);
  const replace = mutant.replace.replace(/\r?\n/g, eol);
  const count = occurrences(text, find);
  if (count !== 1) return { id: mutant.id, outcome: 'ANCHOR_NOT_UNIQUE', detail: `"find" aparece ${count} vez(es) em ${mutant.file}` };
  let status;
  try {
    write(path, text.replace(find, () => replace));
    status = run(mutant.command, root);
  } finally {
    write(path, original);
  }
  if (sha256(readFileSync(path)) !== sha256(original)) {
    return { id: mutant.id, outcome: 'NOT_RESTORED', detail: `${mutant.file} não voltou ao original` };
  }
  if (status === 0) return { id: mutant.id, outcome: 'SURVIVED', detail: `o comando passou com o mutante: ${mutant.command.join(' ')}` };
  if (!Number.isInteger(status)) return { id: mutant.id, outcome: 'COMMAND_ERROR', detail: `o comando não devolveu código de saída (${status})` };
  return { id: mutant.id, outcome: 'KILLED', detail: `comando saiu com ${status}` };
}

/** Lê "i/n" (1 <= i <= n <= MAX_SHARDS). Devolve { index, total } ou lança com o motivo. */
export function parseShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? '');
  const index = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!match || index < 1 || total < 1 || index > total || total > MAX_SHARDS) {
    throw new Error(`--shard precisa ser i/n com 1 <= i <= n <= ${MAX_SHARDS}: ${value ?? '(vazio)'}`);
  }
  return { index, total };
}

/**
 * Fragmento `index` de `total` (1..total) da lista: blocos contíguos, de tamanhos que diferem no máximo
 * em um. Contíguo mantém juntos os mutantes do mesmo comando, e cada fragmento repete menos execuções
 * de base. Com mais fragmentos que itens, os excedentes ficam vazios.
 */
export function shardSlice(items, index, total) {
  return items.slice(Math.floor(((index - 1) * items.length) / total), Math.floor((index * items.length) / total));
}

/**
 * Valida e aplica os mutantes da área em cada manifesto. Devolve os resultados, os erros e quantos
 * mutantes a área tem no total. `options.shard` ({ index, total }) restringe a um fragmento; manifesto
 * inválido é erro em todos os fragmentos.
 */
export function runManifests(files, area, options = {}) {
  const root = options.root ?? ROOT;
  const { index, total } = options.shard ?? { index: 1, total: 1 };
  const run = options.run ?? defaultRun;
  const results = [];
  const errors = [];
  const areaMutants = [];
  for (const file of files) {
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(resolve(root, file), 'utf8'));
    } catch (error) {
      errors.push(`${file}: JSON inválido (${error.message})`);
      continue;
    }
    const problems = validateManifest(manifest, file, root);
    if (problems.length > 0) {
      errors.push(...problems.map((problem) => `${file}: ${problem}`));
      continue;
    }
    for (const mutant of manifest.mutants) if (mutant.area === area) areaMutants.push({ file, mutant });
  }
  const selected = shardSlice(areaMutants, index, total);
  for (const file of new Set(selected.map((entry) => entry.file))) {
    const mutants = selected.filter((entry) => entry.file === file).map((entry) => entry.mutant);
    // Execução de base (Code Review do PR #188): cada comando distinto roda antes, sem mutante, e
    // precisa passar. Um comando que já falha (teste inexistente, teste quebrado) "mataria" qualquer
    // mutante e viraria prova falsa.
    const baseline = new Map();
    for (const command of new Set(mutants.map((mutant) => JSON.stringify(mutant.command)))) {
      try {
        const status = run(JSON.parse(command), root);
        baseline.set(command, status === 0 ? null : `o comando falha sem mutante (saiu com ${status})`);
      } catch (error) {
        baseline.set(command, error.message);
      }
    }
    for (const mutant of mutants) {
      const baselineProblem = baseline.get(JSON.stringify(mutant.command));
      let result;
      if (baselineProblem) {
        result = { id: mutant.id, outcome: 'BASELINE_FAILED', detail: baselineProblem };
      } else {
        try {
          result = applyMutant(mutant, { root, run, write: options.write });
        } catch (error) {
          result = { id: mutant.id, outcome: 'COMMAND_ERROR', detail: error.message };
        }
      }
      results.push({ manifest: file, ...result });
      if (result.outcome !== 'KILLED') errors.push(`${file} ${result.id}: ${result.outcome} — ${result.detail}`);
    }
  }
  return { results, errors, areaTotal: areaMutants.length };
}

/** Áreas citadas pelos manifestos (para o CI ligar o job certo quando só o manifesto muda). */
export function manifestAreas(files, root = ROOT) {
  const areas = new Set();
  for (const file of files) {
    try {
      const manifest = JSON.parse(readFileSync(resolve(root, file), 'utf8'));
      for (const mutant of manifest?.mutants ?? []) if (AREAS.includes(mutant?.area)) areas.add(mutant.area);
    } catch {
      // Manifesto ilegível liga todas as áreas: o job da área reporta o erro.
      AREAS.forEach((area) => areas.add(area));
    }
  }
  return [...areas].sort();
}

/** Linha do resumo do job ($GITHUB_STEP_SUMMARY): fragmento, mutantes, mortos, erros e tempo. */
export function summaryLine(area, shard, { results, errors, areaTotal }, seconds) {
  const killed = results.filter((result) => result.outcome === 'KILLED').length;
  return `| ${area} | ${shard.index}/${shard.total} | ${results.length} de ${areaTotal} | ${killed} | ${errors.length} | ${seconds} s |`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (name) => {
    const at = args.indexOf(name);
    return at >= 0 ? { at, value: args[at + 1] } : undefined;
  };
  const areaOption = option('--area');
  const shardOption = option('--shard');
  const area = areaOption?.value;
  const optionIndexes = [areaOption, shardOption].filter(Boolean).flatMap(({ at }) => [at, at + 1]);
  const files = args.filter((_, index) => !optionIndexes.includes(index));
  if (!AREAS.includes(area)) {
    console.error(`Informe --area ${AREAS.join('|')} e os manifestos.`);
    process.exit(2);
  }
  let shard = { index: 1, total: 1 };
  try {
    if (shardOption) shard = parseShard(shardOption.value);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (files.length === 0) {
    console.log('Nenhum manifesto de mutação alterado neste PR.');
    process.exit(0);
  }
  const started = Date.now();
  const outcome = runManifests(files, area, { shard });
  const { results, errors, areaTotal } = outcome;
  for (const result of results) console.log(`${result.manifest} ${result.id}: ${result.outcome} (${result.detail})`);
  if (shard.total > 1) console.log(`Fragmento ${shard.index}/${shard.total}: ${results.length} de ${areaTotal} mutante(s) da área ${area}.`);
  if (results.length === 0 && errors.length === 0) console.log(`Nenhum mutante da área ${area} ${shard.total > 1 ? 'neste fragmento' : 'nos manifestos alterados'}.`);
  for (const error of errors) console.error(`ERRO: ${error}`);
  // Tempo no resumo do job (DEV-0363), para acompanhar a tendência a cada PR.
  if (process.env.GITHUB_STEP_SUMMARY) {
    const seconds = Math.round((Date.now() - started) / 1000);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      '| Área | Fragmento | Mutantes | Mortos | Erros | Tempo |', '|---|---|---|---|---|---|',
      summaryLine(area, shard, outcome, seconds), '',
    ].join('\n'));
  }
  process.exit(errors.length > 0 ? 1 : 0);
}

#!/usr/bin/env node
// Guarda dos nomes de teste Java (DEV-0296): o nome do método de teste é identificador e fica em inglês, camelCase sem
// sublinhado (AGENTS.md, DEV-0243). Também confere que o `-Dtest=` dos manifestos de mutations/ cita classe e método de
// teste que existem: um teste renomeado não pode deixar um manifesto apontando para o nome antigo.
//
//   node tools/repo-checks/check-test-names.mjs [--manifests <dir>] [--sources <dir>,...] <dir>...
//
// Os nomes são conferidos nas pastas passadas (arquivos *.java sob `src/test`). Os manifestos (padrão: mutations) são
// conferidos contra os testes de --sources (padrão: services,libs). A lista de palavras é heurística: ela barra o
// português comum, sem palavra que também exista em inglês, e não prova que o nome é inglês.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIPPED_DIRS = new Set(['target', 'node_modules', '.git']);
const TEST_METHOD =
  /@(?:Test|ParameterizedTest|RepeatedTest|BeforeEach|AfterEach|BeforeAll|AfterAll)\b[\s\S]*?\bvoid\s+([^\s(]+)\s*\(/g;
const ANY_METHOD = /\bvoid\s+([^\s(]+)\s*\(/g;

// Palavras só do português (sem acento, como ficam num identificador). Ficam de fora as que também são inglês
// ou abreviação comum: a, o, e, as, os, do, no, so, se, ate, series, personal.
export const PORTUGUESE_WORDS = new Set(
  (
    'ao aos da das de dos em na nas nos um uma uns umas com sem que para pelo pela pelos pelas ou mas nao ' +
    'quando depois antes tambem ainda sempre nunca mesmo mesma outro outra outros outras ' +
    'fica ficam deve devem vira viram volta voltam cria criam grava gravam apaga apagam recusa recusam ' +
    'devolve devolvem responde respondem aceita aceitam mostra mostram traz trazem muda mudam continua continuam ' +
    'passa passam pode podem precisa sai saem leem veem tem ' +
    'cliente clientes aluno alunos treino treinos ficha fichas dieta dietas refeicao refeicoes vinculo vinculos ' +
    'convite convites assinatura profissional nutricionista dados dado foto fotos saude carga cargas exercicio ' +
    'exercicios avaliacao avaliacoes historico semana semanas dia dias hoje invalido invalida valido valida ' +
    'vazio vazia nulo nula novo nova velho antigo antiga proprio propria banco evento eventos fila conta contas ' +
    'plano planos alimento alimentos receita receitas medida medidas restricao restricoes erro erros usuario ' +
    'senha registro perfil paciente pacientes nome numero formato fora acima abaixo limite contrato recusado ' +
    'recusada inexistente exige exigem recebe papel disponivel caracteres altura termo diferente atual nada ' +
    'tamanho pagina comeca vai atribuicao fonte licenca autor regiao descricao curinga buscado ignora maiusculas ' +
    'acentos criar editar usam regras modelo campo rascunho edita publica publicado substituido limites peso ' +
    'aceito aceitos aceitas homem homens mulher mulheres alergia intolerancia alertam'
  ).split(/\s+/),
);

/** Palavras de um identificador camelCase, em minúsculas. */
export function words(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** O motivo de o nome não ser aceito, ou undefined. */
export function nameProblem(name) {
  if (name.includes('_')) return 'tem sublinhado';
  if (/[^\x00-\x7F]/.test(name)) return 'tem acento';
  const found = words(name).filter((word) => PORTUGUESE_WORDS.has(word));
  return found.length > 0 ? `tem palavra em português (${found.join(', ')})` : undefined;
}

/** Nomes dos métodos de teste e de ciclo de vida de um arquivo, com a linha. */
export function testMethods(text) {
  const methods = [];
  for (const match of text.matchAll(TEST_METHOD)) {
    const offset = match.index + match[0].lastIndexOf('void');
    methods.push({ name: match[1], line: text.slice(0, offset).split('\n').length });
  }
  return methods;
}

export function findTestSources(root) {
  const sources = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.name.endsWith('.java') && path.includes(`${sep}src${sep}test${sep}`)) sources.push(path);
    }
  };
  if (statSync(root, { throwIfNoEntry: false })?.isDirectory()) visit(root);
  return sources;
}

/** Os valores de -Dtest= de um manifesto, com o mutante (id, arquivo e trecho) de onde vêm. */
export function manifestTestSelectors(manifest) {
  const selectors = [];
  for (const mutant of manifest.mutants ?? []) {
    for (const arg of mutant.command ?? []) {
      if (typeof arg === 'string' && arg.startsWith('-Dtest=')) {
        selectors.push({ id: mutant.id, file: mutant.file, find: mutant.find, value: arg.slice(7) });
      }
    }
  }
  return selectors;
}

/**
 * Mutante aposentado: o trecho que ele muta não existe mais no arquivo (a guarda saiu do código depois, como o teste
 * grátis da DEV-0099 removido na DEV-0230). O manifesto fica como evidência do PR em que entrou, e o -Dtest= dele não é
 * conferido.
 */
export function isRetired({ file, find }, root = '.') {
  if (typeof file !== 'string' || typeof find !== 'string' || find === '') return false;
  let text;
  try {
    text = readFileSync(join(root, file), 'utf8');
  } catch {
    return true;
  }
  return !text.replace(/\r\n/g, '\n').includes(find.replace(/\r\n/g, '\n'));
}

function globToRegExp(glob) {
  return new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
}

/** Problemas de um -Dtest= contra as classes de teste conhecidas (nome da classe → nomes de método). */
export function selectorProblems(value, classes) {
  const problems = [];
  for (const part of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    const [classPattern, methodList] = part.split('#');
    const pattern = globToRegExp(classPattern);
    const matched = [...classes.keys()].filter((name) => pattern.test(name));
    if (matched.length === 0) {
      problems.push(`classe de teste inexistente: ${classPattern}`);
      continue;
    }
    for (const method of methodList ? methodList.split('+').filter(Boolean) : []) {
      const methodPattern = globToRegExp(method);
      if (!matched.some((name) => [...classes.get(name)].some((known) => methodPattern.test(known)))) {
        problems.push(`método de teste inexistente: ${classPattern}#${method}`);
      }
    }
  }
  return problems;
}

export function checkTestNames(
  nameRoots,
  { manifestsDir = 'mutations', sourceRoots = ['services', 'libs'], root = '.' } = {},
) {
  const errors = [];
  const named = nameRoots.flatMap(findTestSources);
  let methods = 0;
  for (const source of named) {
    for (const { name, line } of testMethods(readFileSync(source, 'utf8'))) {
      methods += 1;
      const problem = nameProblem(name);
      if (problem) errors.push(`${source}:${line}: ${name} ${problem}; use inglês, camelCase sem sublinhado.`);
    }
  }
  const classes = new Map();
  for (const source of sourceRoots.flatMap(findTestSources)) {
    const known = classes.get(basename(source, '.java')) ?? new Set();
    for (const match of readFileSync(source, 'utf8').matchAll(ANY_METHOD)) known.add(match[1]);
    classes.set(basename(source, '.java'), known);
  }
  let selectors = 0;
  let retired = 0;
  const manifests = statSync(manifestsDir, { throwIfNoEntry: false })?.isDirectory()
    ? readdirSync(manifestsDir).filter((name) => name.endsWith('.json'))
    : [];
  for (const file of manifests) {
    const path = join(manifestsDir, file);
    for (const selector of manifestTestSelectors(JSON.parse(readFileSync(path, 'utf8')))) {
      if (isRetired(selector, root)) {
        retired += 1;
        continue;
      }
      selectors += 1;
      for (const problem of selectorProblems(selector.value, classes)) {
        errors.push(`${path} ${selector.id}: -Dtest=${selector.value}: ${problem}.`);
      }
    }
  }
  return { sources: named.length, methods, manifests: manifests.length, selectors, retired, errors };
}

function option(args, flag) {
  const index = args.indexOf(flag);
  if (index < 0) return undefined;
  const [value] = args.splice(index, 2).slice(1);
  return value;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const manifestsDir = option(args, '--manifests') ?? 'mutations';
  const sourceRoots = (option(args, '--sources') ?? 'services,libs').split(',');
  if (args.length === 0) {
    console.error('Uso: node tools/repo-checks/check-test-names.mjs [--manifests <dir>] [--sources <dir>,...] <dir>...');
    process.exit(2);
  }
  const result = checkTestNames(args, { manifestsDir, sourceRoots });
  if (result.methods === 0) {
    console.error(`Nenhum método de teste Java encontrado sob: ${args.join(', ')}.`);
    process.exit(1);
  }
  if (result.errors.length > 0) {
    for (const error of result.errors) console.error(error);
    process.exit(1);
  }
  console.log(
    `Nomes de teste: ${result.methods} métodos em ${result.sources} arquivos sem português; ` +
      `${result.selectors} -Dtest= em ${result.manifests} manifestos apontam para testes existentes ` +
      `(${result.retired} de mutantes aposentados, cujo trecho saiu do código, não conferidos).`,
  );
}

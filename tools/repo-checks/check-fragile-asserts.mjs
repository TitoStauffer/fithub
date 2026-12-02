#!/usr/bin/env node
// Guarda contra asserção frágil nos testes Java (DEV-0273): `doesNotContain("165")` sobre um texto que tem UUID falha
// quando o id aleatório contém o trecho, sem defeito no código. O trecho que pode aparecer num UUID
// (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx, hexadecimal minúsculo) é recusado; a ausência de um dado se confere pelo campo
// do JSON (aprendizado `ausencia-de-dado-pelo-campo-nao-pelo-texto`). Uma data como 1990-11-24 não cabe: os grupos do
// meio do UUID têm 4 caracteres.
//
//   node tools/repo-checks/check-fragile-asserts.mjs <dir>...
//
// Procura arquivos *.java sob pastas `src/test`, sem entrar em `target`, `node_modules` e `.git`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSERT = /doesNotContain\("((?:[^"\\]|\\.)*)"\)/g;
const HEX = /^[0-9a-f]*$/;
const UUID_GROUPS = [8, 4, 4, 4, 12];
const SKIPPED_DIRS = new Set(['target', 'node_modules', '.git']);

/** Se o trecho pode aparecer dentro de um UUID: só hexadecimal minúsculo, com os hífens onde os grupos permitem. */
export function fitsInAUuid(text) {
  const parts = text.split('-');
  if (text.length === 0 || !parts.every((part) => HEX.test(part))) return false;
  // Tenta cada grupo do UUID como o lugar do primeiro pedaço.
  return UUID_GROUPS.some((_, start) => {
    if (start + parts.length > UUID_GROUPS.length) return false;
    return parts.every((part, i) => {
      const size = UUID_GROUPS[start + i];
      const whole = i > 0 && i < parts.length - 1;
      return whole ? part.length === size : part.length <= size;
    });
  });
}

/** As asserções frágeis de um arquivo: a linha e o trecho que pode aparecer num UUID. */
export function inspectSource(text) {
  const found = [];
  text.split(/\r?\n/).forEach((line, index) => {
    for (const match of line.matchAll(ASSERT)) {
      if (fitsInAUuid(match[1])) {
        found.push({ line: index + 1, text: match[1] });
      }
    }
  });
  return found;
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

export function checkFragileAsserts(roots) {
  const sources = roots.flatMap(findTestSources);
  const errors = [];
  for (const source of sources) {
    for (const { line, text } of inspectSource(readFileSync(source, 'utf8'))) {
      errors.push(`${source}:${line}: doesNotContain("${text}") pode casar com um UUID; confira o campo do JSON.`);
    }
  }
  return { sources: sources.length, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const roots = process.argv.slice(2);
  if (roots.length === 0) {
    console.error('Uso: node tools/repo-checks/check-fragile-asserts.mjs <dir>...');
    process.exit(2);
  }
  const { sources, errors } = checkFragileAsserts(roots);
  if (sources === 0) {
    console.error(`Nenhum teste Java encontrado sob: ${roots.join(', ')}.`);
    process.exit(1);
  }
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  console.log(`Asserções frágeis: nenhuma em ${sources} arquivos de teste.`);
}

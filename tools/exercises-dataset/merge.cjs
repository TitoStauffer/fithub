#!/usr/bin/env node
// Junta os lotes da tradução do exercises-dataset (DEV-0313) no arquivo versionado do training-service e confere:
// todo id do conjunto traduzido uma vez, nenhum campo vazio, o mesmo número de passos do original, nomes únicos e
// tamanhos dentro da tabela exercise (nome até 120, instruções até 4000). Sem dependências.
//
// Uso: node tools/exercises-dataset/merge.cjs <exercises.json do conjunto> <pasta dos lotes> <pasta de saída>
// Os lotes são arquivos *.json com arrays de {id, name, steps}. A saída são as partes exercises-dataset.pt-BR.N.json;
// se já existem, as correções feitas nelas (revisão do Tito) valem sobre os lotes.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_NAME = 120;
const MAX_INSTRUCTIONS = 4000;

// As instruções do catálogo são os passos numerados, um por linha; o importador (DEV-0207) monta assim.
function instructionsOf(steps) {
  return steps.map((s, i) => `${i + 1}. ${s}`).join('\n');
}

function clean(text) {
  return text.replace(/\s+/g, ' ').trim();
}

// Nomes repetidos ganham "(variação N)" na ordem do id, como manda o glossário.
function dedupe(items) {
  const byName = new Map();
  for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
    // A numeração dos lotes é refeita no conjunto inteiro, para não virar "(variação 2) (variação 2)".
    item.name = item.name.replace(/ \(variação \d+\)$/, '');
    const key = item.name.toLocaleLowerCase('pt-BR');
    const seen = byName.get(key) ?? 0;
    byName.set(key, seen + 1);
    if (seen > 0) item.name = `${item.name} (variação ${seen + 1})`;
  }
}

function check(source, items) {
  const errors = [];
  const sourceById = new Map(source.map((x) => [x.id, x]));
  const ids = new Set();
  const names = new Set();
  for (const item of items) {
    const original = sourceById.get(item.id);
    if (!original) errors.push(`${item.id}: id fora do conjunto`);
    if (ids.has(item.id)) errors.push(`${item.id}: id repetido`);
    ids.add(item.id);
    const name = item.name.toLocaleLowerCase('pt-BR');
    if (names.has(name)) errors.push(`${item.id}: nome repetido "${item.name}"`);
    names.add(name);
    if (!item.name) errors.push(`${item.id}: nome vazio`);
    if (item.name.length > MAX_NAME) errors.push(`${item.id}: nome com mais de ${MAX_NAME} caracteres`);
    if (!item.steps.length || item.steps.some((s) => !s)) errors.push(`${item.id}: passo vazio`);
    if (original && item.steps.length !== original.instruction_steps.en.length) {
      errors.push(`${item.id}: ${item.steps.length} passos, o original tem ${original.instruction_steps.en.length}`);
    }
    if (instructionsOf(item.steps).length > MAX_INSTRUCTIONS) {
      errors.push(`${item.id}: instruções com mais de ${MAX_INSTRUCTIONS} caracteres`);
    }
  }
  for (const id of sourceById.keys()) if (!ids.has(id)) errors.push(`${id}: sem tradução`);
  return errors;
}

// Cada parte cabe no que o Code Review lê por PR (500 KB de arquivos-fonte e 350 mil caracteres de diff), com folga
// para o resto do PR. Um item por linha, para o diff e os mutantes apontarem um exercício só.
const MAX_PART_BYTES = 290_000;
const PART = /^exercises-dataset\.pt-BR\.(\d+)\.json$/;

function partsIn(outDir) {
  if (!fs.existsSync(outDir)) return [];
  return fs
    .readdirSync(outDir)
    .filter((f) => PART.test(f))
    .sort((a, b) => Number(a.match(PART)[1]) - Number(b.match(PART)[1]));
}

function writeParts(outDir, items) {
  for (const file of partsIn(outDir)) fs.rmSync(path.join(outDir, file));
  const parts = [[]];
  let bytes = 4;
  for (const item of items) {
    const line = JSON.stringify(item);
    const size = Buffer.byteLength(line, 'utf8') + 2;
    if (parts.at(-1).length && bytes + size > MAX_PART_BYTES) {
      parts.push([]);
      bytes = 4;
    }
    parts.at(-1).push(line);
    bytes += size;
  }
  parts.forEach((lines, i) => {
    fs.writeFileSync(path.join(outDir, `exercises-dataset.pt-BR.${i + 1}.json`), `[\n${lines.join(',\n')}\n]\n`);
  });
  return parts.length;
}

function main([sourceFile, batchDir, outDir]) {
  if (!outDir) {
    console.error('Uso: merge.cjs <exercises.json> <pasta dos lotes> <pasta de saída>');
    process.exit(2);
  }
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  // As partes já gravadas (com a revisão do Tito) valem sobre os lotes.
  const reviewed = new Map(
    partsIn(outDir)
      .flatMap((f) => JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8')))
      .map((x) => [x.id, x]),
  );
  // Sem a pasta dos lotes (eles ficam fora do repositório), as partes gravadas são a fonte e só a conferência é refeita.
  const translated = new Map();
  const batches = fs.existsSync(batchDir) ? fs.readdirSync(batchDir) : [];
  for (const file of batches.filter((f) => f.endsWith('.json')).sort()) {
    for (const x of JSON.parse(fs.readFileSync(path.join(batchDir, file), 'utf8'))) {
      if (translated.has(x.id)) {
        console.error(`${x.id}: traduzido em mais de um lote (${file})`);
        process.exit(1);
      }
      translated.set(x.id, x);
    }
  }
  const items = source
    .filter((x) => reviewed.has(x.id) || translated.has(x.id))
    .map((x) => {
      const t = reviewed.get(x.id) ?? translated.get(x.id);
      return { id: x.id, nameEn: clean(x.name), name: clean(t.name), steps: t.steps.map(clean) };
    });
  if (reviewed.size === 0) dedupe(items);
  items.sort((a, b) => a.id.localeCompare(b.id));
  const errors = check(source, items);
  if (errors.length) {
    console.error(errors.join('\n'));
    console.error(`${errors.length} problema(s); nada foi gravado.`);
    process.exit(1);
  }
  const parts = writeParts(outDir, items);
  console.log(`${items.length} exercícios gravados em ${parts} parte(s) em ${outDir}.`);
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { check, dedupe, instructionsOf };

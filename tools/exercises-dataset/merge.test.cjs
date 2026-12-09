// Guardas da conferência da tradução do exercises-dataset (DEV-0313): cada condição do check e a numeração das
// variações. Roda com `node --test tools/exercises-dataset/merge.test.cjs`.
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { check, dedupe, instructionsOf } = require('./merge.cjs');

// Conjunto fictício: dois exercícios, com dois e um passo no original.
const source = [
  { id: '0001', name: 'alpha press', instruction_steps: { en: ['Step one.', 'Step two.'] } },
  { id: '0002', name: 'beta row', instruction_steps: { en: ['Only step.'] } },
];
const valid = () => [
  { id: '0001', nameEn: 'alpha press', name: 'Supino alfa', steps: ['Passo um.', 'Passo dois.'] },
  { id: '0002', nameEn: 'beta row', name: 'Remada beta', steps: ['Único passo.'] },
];
const errorsOf = (change) => {
  const items = valid();
  change(items);
  return check(source, items);
};

test('o conjunto traduzido inteiro e dentro das regras passa', () => {
  assert.deepEqual(check(source, valid()), []);
});

test('id fora do conjunto é recusado', () => {
  assert.ok(errorsOf((items) => items.push({ ...items[1], id: '9999', name: 'Outro' })).includes('9999: id fora do conjunto'));
});

test('id repetido é recusado', () => {
  const errors = errorsOf((items) => {
    items[1] = { ...items[1], id: '0001' };
  });
  assert.ok(errors.includes('0001: id repetido'));
});

test('nome repetido é recusado, sem diferença de maiúscula', () => {
  const errors = errorsOf((items) => {
    items[1].name = 'SUPINO ALFA';
  });
  assert.ok(errors.includes('0002: nome repetido "SUPINO ALFA"'));
});

test('nome vazio é recusado', () => {
  assert.ok(errorsOf((items) => (items[0].name = '')).includes('0001: nome vazio'));
});

test('nome de 121 caracteres é recusado, e o de 120 passa', () => {
  assert.ok(errorsOf((items) => (items[0].name = 'a'.repeat(121))).includes('0001: nome com mais de 120 caracteres'));
  assert.deepEqual(errorsOf((items) => (items[0].name = 'a'.repeat(120))), []);
});

test('passo vazio ou lista de passos vazia é recusado', () => {
  assert.ok(errorsOf((items) => (items[1].steps = [''])).includes('0002: passo vazio'));
  assert.ok(errorsOf((items) => (items[1].steps = [])).includes('0002: passo vazio'));
});

test('número de passos diferente do original é recusado', () => {
  assert.ok(errorsOf((items) => (items[0].steps = ['Passo único.'])).includes('0001: 1 passos, o original tem 2'));
});

test('instruções acima de 4000 caracteres são recusadas', () => {
  const long = 'x'.repeat(2000);
  assert.ok(errorsOf((items) => (items[0].steps = [long, long])).includes('0001: instruções com mais de 4000 caracteres'));
});

test('id do conjunto sem tradução é recusado', () => {
  assert.ok(errorsOf((items) => items.pop()).includes('0002: sem tradução'));
});

test('as instruções são os passos numerados, um por linha', () => {
  assert.equal(instructionsOf(['A.', 'B.']), '1. A.\n2. B.');
});

test('nomes repetidos ganham a variação na ordem do id, renumerada no conjunto inteiro', () => {
  const items = [
    { id: '0003', name: 'Rosca (variação 2)' },
    { id: '0001', name: 'Rosca' },
    { id: '0002', name: 'rosca' },
    { id: '0004', name: 'Remada' },
  ];
  dedupe(items);
  assert.deepEqual(
    items.map((x) => x.name),
    ['Rosca (variação 3)', 'Rosca', 'rosca (variação 2)', 'Remada'],
  );
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { acceptReviewInputsPack, createReviewInputsPack } from '../dist/agent-review-inputs-pack.js';
import { computeAgentContextHash } from '../dist/agent-evidence.js';

// DEV-0284: o QA reaproveita as entradas que o Code Review do mesmo run leu, só com o mesmo PR, HEAD, base e impressão.
const REPO = 'owner/repo';
const HEAD = 'a'.repeat(40);
const BASE = 'b'.repeat(40);
const pullRequest = { title: 'T', body: '- [ ] item', html_url: 'https://github.com/owner/repo/pull/7', head: { sha: HEAD }, base: { ref: 'master', sha: BASE } };
const inputs = {
  diff: 'diff --git a/a.ts b/a.ts\n+x',
  changedFiles: ['a.ts'],
  reviewCoverageFiles: ['a.ts'],
  checks: { apps: 'success' },
  checkRuns: [{ name: 'Apps', appId: 15368, headSha: HEAD, status: 'completed', conclusion: 'success', detailsUrl: null, completedAt: null }],
  repositoryInstructions: 'regras',
  sourceFiles: [{ path: 'a.ts', revision: 'head', content: 'x' }],
  vaultContext: [{ path: 'docs/00-oficial/README.md', revision: 'base', content: 'v' }],
  ciConfiguration: [{ path: 'package.json', headSha: HEAD, originalSha256: 'c'.repeat(64), content: '{}' }],
};
const contextHash = computeAgentContextHash(REPO, 7, pullRequest, inputs);
const pack = () => JSON.parse(JSON.stringify(createReviewInputsPack(REPO, 7, pullRequest, inputs, contextHash)));

test('the pack of the same PR, head, base and fingerprint gives the Code Review inputs to QA', () => {
  const accepted = acceptReviewInputsPack(pack(), REPO, 7, pullRequest);
  assert.deepEqual(accepted, { inputs });
  // O checkbox marcado depois do Code Review não muda a impressão, como no contextHash.
  assert.deepEqual(acceptReviewInputsPack(pack(), REPO, 7, { ...pullRequest, body: '- [x] item' }), { inputs });
});

test('the pack carries only the fingerprinted inputs and the identifiers, never a token', () => {
  const value = pack();
  assert.deepEqual(Object.keys(value).sort(), ['baseSha', 'contextHash', 'headSha', 'inputsSha256', 'pullRequestNumber', 'repository', 'reviewInputs', 'version']);
  assert.equal(value.headSha, HEAD);
  assert.equal(value.baseSha, BASE);
});

test('any divergence refuses the pack and QA reads from the API', () => {
  const refuse = (value, pr = pullRequest, number = 7, repository = REPO) => acceptReviewInputsPack(value, repository, number, pr).reason;
  assert.equal(refuse(undefined), 'versão desconhecida');
  assert.equal(refuse({ ...pack(), version: 2 }), 'versão desconhecida');
  assert.equal(refuse(pack(), pullRequest, 8), 'outro Pull Request');
  assert.equal(refuse(pack(), pullRequest, 7, 'owner/other'), 'outro Pull Request');
  assert.equal(refuse(pack(), { ...pullRequest, head: { sha: 'd'.repeat(40) } }), 'outro HEAD');
  assert.equal(refuse(pack(), { ...pullRequest, base: { ref: 'master', sha: 'e'.repeat(40) } }), 'outra base');
  assert.equal(refuse({ ...pack(), reviewInputs: { ...inputs, diff: 1 } }), 'entradas mal formadas');
  assert.equal(refuse({ ...pack(), reviewInputs: { ...inputs, sourceFiles: [{ path: 'a.ts', revision: 'other', content: 'x' }] } }), 'entradas mal formadas');
  // Conteúdo trocado depois de gravado, mesmo sem tocar a impressão.
  assert.equal(refuse({ ...pack(), reviewInputs: { ...inputs, reviewCoverageFiles: [] } }), 'entradas alteradas');
  // A descrição mudou depois do Code Review: a impressão recalculada com o PR atual não bate.
  assert.equal(refuse(pack(), { ...pullRequest, body: 'outra descrição' }), 'impressão digital diferente');
  assert.equal(refuse({ ...pack(), contextHash: 'x' }), 'impressão digital diferente');
});

test('the workflow ships the pack in the Code Review artifact and points QA to it', async () => {
  const workflow = (await readFile(new URL('../../../.github/workflows/agent-orchestration.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(workflow, /name: agent-code-review-\$\{\{ github\.run_id \}\}\n(?:\s+#.*\n)?\s+path: \|\n\s+agent-result\.json\n\s+agent-review-inputs\.json\n/);
  assert.match(workflow, /AGENT_STAGE: qa\n\s+CODE_REVIEW_RESULT_PATH: prior-code-review\/agent-result\.json\n\s+REVIEW_INPUTS_PACK_PATH: prior-code-review\/agent-review-inputs\.json\n/);
});

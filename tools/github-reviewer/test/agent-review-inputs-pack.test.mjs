import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { acceptReviewInputsPack, createReviewInputsPack, forgetLoadedReviewInputs, loadReviewInputsReusing } from '../dist/agent-review-inputs-pack.js';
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

// DEV-0286: o leitor único usa o pacote do run ou a leitura já feita nesta execução; sem eles, vai à API.
const apiCalled = new Error('leitura da API');
const noApi = async () => { throw apiCalled; };

async function withPack(value, run) {
  const { mkdtemp, writeFile: write, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = await mkdtemp(join(tmpdir(), 'pack-'));
  const path = join(dir, 'agent-review-inputs.json');
  if (value !== undefined) await write(path, JSON.stringify(value));
  const previous = process.env.REVIEW_INPUTS_PACK_PATH;
  process.env.REVIEW_INPUTS_PACK_PATH = path;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.REVIEW_INPUTS_PACK_PATH; else process.env.REVIEW_INPUTS_PACK_PATH = previous;
    await rm(dir, { recursive: true, force: true });
  }
}

test('the single reader uses the run pack, then the inputs already read in this execution, without the API', async () => {
  forgetLoadedReviewInputs();
  const logs = [];
  const first = await withPack(pack(), () => loadReviewInputsReusing(noApi, REPO, 7, pullRequest, 'not-a-real-token', (line) => logs.push(line)));
  assert.deepEqual(first, inputs);
  assert.deepEqual(logs, ['Entradas do Code Review reaproveitadas no mesmo commit.']);
  // Sem o pacote, a conferência final do mesmo PR, HEAD e base reaproveita a leitura desta execução.
  assert.equal(await loadReviewInputsReusing(noApi, REPO, 7, { ...pullRequest, body: 'outra' }, 'not-a-real-token', () => {}), first);
  // Outro HEAD não reaproveita nada.
  await assert.rejects(loadReviewInputsReusing(noApi, REPO, 7, { ...pullRequest, head: { sha: 'd'.repeat(40) } }, 'not-a-real-token', () => {}), apiCalled);
});

test('a refused or missing pack makes the single reader go to the API and say why', async () => {
  for (const [value, pr, reason] of [
    [pack(), { ...pullRequest, body: 'outra descrição' }, 'impressão digital diferente'],
    [undefined, pullRequest, 'pacote indisponível'],
  ]) {
    forgetLoadedReviewInputs();
    const logs = [];
    await assert.rejects(withPack(value, () => loadReviewInputsReusing(noApi, REPO, 7, pr, 'not-a-real-token', (line) => logs.push(line))), apiCalled);
    assert.deepEqual(logs, [`Entradas do Code Review recusadas (${reason}): leitura da API.`]);
  }
  forgetLoadedReviewInputs();
  await assert.rejects(loadReviewInputsReusing(noApi, REPO, 7, pullRequest, 'not-a-real-token', () => {}), apiCalled);
});

test('the Quality Gate and every publication point to the Code Review pack of the same run', async () => {
  const workflow = (await readFile(new URL('../../../.github/workflows/agent-orchestration.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.match(workflow, /AGENT_PUBLISH_MODE: formalReview\n\s+AGENT_RESULT_PATH: agent-result\/agent-result\.json\n\s+REVIEW_INPUTS_PACK_PATH: agent-result\/agent-review-inputs\.json\n/);
  assert.match(workflow, /QA_RESULT_PATH: prior-qa\/agent-result\.json\n\s+REVIEW_INPUTS_PACK_PATH: prior-code-review\/agent-review-inputs\.json\n/);
  for (const step of ['Publish QA report', 'Publish Quality Gate report']) {
    const expected = ['      - name: Download Code Review inputs',
      '        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2',
      '        with:',
      '          name: agent-code-review-${{ github.run_id }}',
      '          path: tools/github-reviewer/prior-code-review',
      '',
      `      - name: ${step}`,
      '        working-directory: tools/github-reviewer',
      '        env:',
      '          AGENT_PUBLISH_MODE: report',
      '          AGENT_RESULT_PATH: agent-result/agent-result.json',
      '          REVIEW_INPUTS_PACK_PATH: prior-code-review/agent-review-inputs.json',
    ].join('\n');
    assert.ok(workflow.includes(expected), step);
  }

});

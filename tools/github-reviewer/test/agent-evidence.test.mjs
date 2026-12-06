import assert from 'node:assert/strict';
import test from 'node:test';
import { agentReportMarker, computeAgentContentHash, computeAgentContextHash, storedReportMarker, formatFormalReviewEvidence, hasLaterChangeRequest, latestCurrentFormalReview, parseStoredAgentComment, parseStoredFormalReview } from '../dist/agent-evidence.js';
import { formatPullRequestReport } from '../dist/github-report-publisher.js';

const sha = 'a'.repeat(40);
const bot = 'cashin-devagents[bot]';
const evidence = { reviewComplete: true, changedFilesReviewed: [], riskAreas: [], findings: [], acceptanceCriteria: [] };

test('parses only structured reports authored by the App and bound to the expected SHA', () => {
  const result = { agentName: 'qa', pullRequestNumber: 26, commitSha: sha, status: 'APPROVED', reportMarkdown: '**Verificações de QA:**\n- Check CI passou.', evidence };
  const comment = { user: { login: bot }, body: formatPullRequestReport(result) };

  assert.equal(agentReportMarker('qa', sha), `<!-- fithub-agent-report:v1 stage=qa sha=${sha} -->`);
  assert.equal(parseStoredAgentComment(comment, 'qa', sha, 'cashin-devagents').decision, 'APPROVED');
  assert.equal(parseStoredAgentComment(comment, 'qa', 'b'.repeat(40), 'cashin-devagents'), undefined);
  assert.equal(parseStoredAgentComment({ ...comment, user: { login: 'a-user' } }, 'qa', sha, 'cashin-devagents'), undefined);
  assert.equal(parseStoredAgentComment({ ...comment, body: comment.body.replace('Verificações de QA', 'QA') }, 'qa', sha, 'cashin-devagents'), undefined);
});

test('formal review result is recoverable only from latest App review on the current SHA', () => {
  const result = { stage: 'codeReview', decision: 'APPROVED', commitSha: sha, reportMarkdown: '### Code Review — APPROVED\nNenhum bloqueio identificado.', evidence };
  const review = { user: { login: bot }, commit_id: sha, state: 'APPROVED', submitted_at: '2026-10-21T10:00:00Z', body: formatFormalReviewEvidence(result) };
  assert.equal(parseStoredFormalReview(review, sha, 'cashin-devagents').decision, 'APPROVED');
  assert.equal(parseStoredFormalReview({ ...review, commit_id: 'b'.repeat(40) }, sha, 'cashin-devagents'), undefined);
  assert.equal(latestCurrentFormalReview([review, { ...review, commit_id: 'b'.repeat(40), submitted_at: '2026-10-21T11:00:00Z' }], sha, 'cashin-devagents'), undefined);
  assert.equal(hasLaterChangeRequest([{ user: { login: 'human-reviewer' }, commit_id: sha, state: 'CHANGES_REQUESTED', submitted_at: '2026-10-21T11:01:00Z' }], review, sha, 'cashin-devagents'), true);
  assert.equal(hasLaterChangeRequest([{ user: { login: 'human-reviewer' }, commit_id: sha, state: 'COMMENTED', submitted_at: '2026-10-21T11:01:00Z' }], review, sha, 'cashin-devagents'), false);
});

test('QA and Coordinator report markers use separate stage identities', () => {
  const qa = formatPullRequestReport({ agentName: 'qa', pullRequestNumber: 26, commitSha: sha, status: 'APPROVED', reportMarkdown: '## Verificações de QA\n- Evidência', evidence });
  const qg = formatPullRequestReport({ agentName: 'qualityGate', pullRequestNumber: 26, commitSha: sha, status: 'APPROVED', reportMarkdown: '## Checks verificados\n- Evidência', evidence });
  assert.ok(qa.startsWith(agentReportMarker('qa', sha)));
  assert.ok(qg.startsWith(agentReportMarker('qualityGate', sha)));
  assert.equal(parseStoredAgentComment({ user: { login: bot }, body: qg }, 'qa', sha, 'cashin-devagents'), undefined);
});

test('evidence markers change when PR metadata or the review input changes without a new HEAD SHA', () => {
  const firstContext = 'c'.repeat(64);
  const editedContext = 'd'.repeat(64);
  const report = { agentName: 'qa', pullRequestNumber: 26, commitSha: sha, contextHash: firstContext, status: 'APPROVED', reportMarkdown: '## Verificações de QA\n- Evidência', evidence };
  const comment = { user: { login: bot }, body: formatPullRequestReport(report) };
  assert.equal(parseStoredAgentComment(comment, 'qa', sha, 'cashin-devagents', firstContext).decision, 'APPROVED');
  assert.equal(parseStoredAgentComment(comment, 'qa', sha, 'cashin-devagents', editedContext), undefined);
});

test('review fingerprint changes when diff, CI/Sonar evidence, instructions, or base commit changes', () => {
  const pr = { title: 'PR', html_url: 'https://example.test/1', body: '', head: { sha }, base: { ref: 'master', sha: 'b'.repeat(40) } };
  const inputs = { diff: 'diff A', checks: { api: 'PASSED', web: 'PASSED', githubReviewer: 'PASSED', sonarQube: 'PASSED', sonarCloud: 'PASSED' }, repositoryInstructions: 'rules A', sourceFiles: [] };
  const current = computeAgentContextHash('owner/repo', 1, pr, inputs);

  assert.notEqual(computeAgentContextHash('owner/repo', 1, pr, { ...inputs, diff: 'diff B' }), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, pr, { ...inputs, checks: { ...inputs.checks, sonarQube: 'FAILED' } }), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, pr, { ...inputs, repositoryInstructions: 'rules B' }), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, pr, { ...inputs, sourceFiles: [{ path: 'src/a.ts', revision: 'head', content: 'source A' }] }), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, pr, { ...inputs, vaultContext: [{ path: 'docs/00-oficial/estado-atual.md', revision: 'head', content: 'state A' }] }), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, { ...pr, base: { ref: 'master', sha: 'c'.repeat(40) } }, inputs), current);
});

test('checkbox updates preserve evidence while changes to acceptance text invalidate it', () => {
  const pr = { title: 'PR', body: '- [ ] QA aprovado\n- [ ] Validar precisão', head: { sha }, base: { sha: 'b'.repeat(40) } };
  const inputs = { diff: '', checks: {}, sourceFiles: [], repositoryInstructions: '' };
  const current = computeAgentContextHash('owner/repo', 1, pr, inputs);
  assert.equal(computeAgentContextHash('owner/repo', 1, { ...pr, body: '- [x] QA aprovado\n- [x] Validar precisão' }, inputs), current);
  assert.notEqual(computeAgentContextHash('owner/repo', 1, { ...pr, body: '- [x] QA aprovado\n- [x] Remover precisão' }, inputs), current);
});

// DEV-0283: a impressão do conteúdo próprio do PR não muda quando a branch só recebe a master.
test('the content hash ignores the commit, the base and the context, and follows the PR content', () => {
  const pr = { title: 'T', body: '- [x] item\nTexto', head: { sha: 'a'.repeat(40) }, base: { ref: 'master', sha: 'b'.repeat(40) } };
  const inputs = { diff: 'diff A', changedFiles: ['a.ts'], repositoryInstructions: 'rules', sourceFiles: [{ path: 'a.ts', revision: 'a'.repeat(40), content: 'x' }], vaultContext: [{ path: 'v.md', revision: 'r', content: 'v1' }] };
  const current = computeAgentContentHash('owner/repo', 1, pr, inputs);
  assert.match(current, /^[a-f0-9]{64}$/);
  const merged = { ...pr, head: { sha: 'c'.repeat(40) }, base: { ref: 'master', sha: 'd'.repeat(40) }, body: '- [ ] item\nTexto' };
  const mergedInputs = { ...inputs, sourceFiles: [{ path: 'a.ts', revision: 'c'.repeat(40), content: 'x' }], vaultContext: [{ path: 'v.md', revision: 's', content: 'v2' }] };
  assert.equal(computeAgentContentHash('owner/repo', 1, merged, mergedInputs), current);
  for (const [label, changedPr, changedInputs] of [
    ['título', { ...pr, title: 'U' }, inputs],
    ['descrição', { ...pr, body: 'outra' }, inputs],
    ['diff', pr, { ...inputs, diff: 'diff B' }],
    ['arquivos', pr, { ...inputs, changedFiles: ['b.ts'] }],
    ['conteúdo', pr, { ...inputs, sourceFiles: [{ path: 'a.ts', revision: 'a'.repeat(40), content: 'y' }] }],
    ['regras', pr, { ...inputs, repositoryInstructions: 'other' }],
  ]) assert.notEqual(computeAgentContentHash('owner/repo', 1, changedPr, changedInputs), current, label);
  assert.notEqual(computeAgentContentHash('owner/repo', 2, pr, inputs), current, 'outro PR');
});

test('the stored report marker gives the stage, the commit and the context of the first line only', () => {
  const marker = agentReportMarker('qa', 'a'.repeat(40), 'b'.repeat(64));
  assert.deepEqual(storedReportMarker(`${marker}\nresto`), { stage: 'qa', sha: 'a'.repeat(40), ctx: 'b'.repeat(64) });
  assert.equal(storedReportMarker(`texto\n${marker}\n`), undefined);
  assert.equal(storedReportMarker(agentReportMarker('qa', 'a'.repeat(40)) + '\n'), undefined);
  assert.equal(storedReportMarker(undefined), undefined);
});

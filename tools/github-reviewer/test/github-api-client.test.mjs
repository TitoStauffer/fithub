import assert from 'node:assert/strict';
import test from 'node:test';
import { describeErrorForLog, describeQuota, GitHubApiError, requestGitHubApi, requestGitHubText } from '../dist/github-api-client.js';

function response(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), { status, headers });
}

// DEV-0281: o 403/429 diz qual cota acabou e quando volta, só com os cabeçalhos da resposta.
test('a 403 with the quota exhausted names the resource and when it resets, without the token', async () => {
  const reset = Date.UTC(2026, 11, 2, 23, 5) / 1000;
  const error = await requestGitHubApi(async () => response({ message: 'API rate limit exceeded for installation' }, 403, {
    'x-ratelimit-resource': 'core', 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset),
  }), '/repos/TitoStauffer/fithub/pulls/1', 'ghs_secret-token').catch((caught) => caught);

  assert.ok(error instanceof GitHubApiError);
  assert.equal(error.status, 403);
  assert.equal(error.quota, 'cota core esgotada até 23:05 UTC');
  assert.equal(error.message, 'GitHub API request failed (403, cota core esgotada até 23:05 UTC).');
  assert.doesNotMatch(error.message, /ghs_secret-token|rate limit exceeded|fithub\/pulls/);
});

test('the quota detail separates the secondary limit, a 403 that is not quota and a missing header', () => {
  const headers = (values) => new Headers(values);
  assert.equal(describeQuota(403, headers({ 'x-ratelimit-remaining': '4200', 'retry-after': '60' })), 'limite secundário, nova tentativa em 60s');
  assert.equal(describeQuota(429, headers({ 'retry-after': '30' })), 'limite secundário, nova tentativa em 30s');
  assert.equal(describeQuota(403, headers({ 'x-ratelimit-resource': 'core', 'x-ratelimit-remaining': '4200' })), 'cota core com 4200 restantes: não é cota');
  assert.equal(describeQuota(403, headers({})), undefined);
  assert.equal(describeQuota(404, headers({ 'x-ratelimit-remaining': '0' })), undefined);
  // O recurso vem de fora e vai para log: valor estranho vira "desconhecida".
  assert.equal(describeQuota(403, headers({ 'x-ratelimit-resource': 'core token=abc', 'x-ratelimit-remaining': '0' })), 'cota desconhecida esgotada até ? UTC');
});

test('retries transient reads with a bounded number of attempts', async () => {
  let calls = 0;
  const result = await requestGitHubApi(async () => {
    calls += 1;
    return calls < 3 ? response({}, 503) : response({ ok: true });
  }, '/repos/TitoStauffer/CashIn', 'test-token');

  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 3);
});

test('does not automatically repeat POST writes after ambiguous API failures', async () => {
  let calls = 0;
  await assert.rejects(requestGitHubApi(async () => {
    calls += 1;
    return response({}, 503);
  }, '/repos/TitoStauffer/CashIn/pulls/26/reviews', 'test-token', { method: 'POST', body: '{}' }), /503/);
  assert.equal(calls, 1);
});

test('retries a transient network error for an idempotent read without logging credentials', async () => {
  let calls = 0;
  const result = await requestGitHubApi(async () => {
    calls += 1;
    if (calls === 1) throw new Error('temporary network issue');
    return response({ ok: true });
  }, '/repos/TitoStauffer/CashIn', 'sensitive-test-token');
  assert.deepEqual(result, { ok: true });
  assert.equal(calls, 2);
});

test('retries the pull request diff read and preserves its media type', async () => {
  let calls = 0;
  const diff = await requestGitHubText(async (_url, options) => {
    calls += 1;
    assert.equal(options.headers.Accept, 'application/vnd.github.v3.diff');
    return calls === 1 ? new Response('', { status: 502 }) : new Response('diff contents');
  }, '/repos/TitoStauffer/CashIn/pulls/26', 'test-token', 'application/vnd.github.v3.diff');

  assert.equal(diff, 'diff contents');
  assert.equal(calls, 2);
});

// DEV-0283: o contador soma cada consulta, inclusive as novas tentativas, para o log da etapa.
test('the request counter adds every attempt', async () => {
  const { gitHubRequestCount } = await import('../dist/github-api-client.js');
  const before = gitHubRequestCount();
  let calls = 0;
  await requestGitHubApi(async () => {
    calls += 1;
    return calls < 2 ? response({}, 503) : response({ ok: true });
  }, '/repos/TitoStauffer/fithub', 'test-token');
  await requestGitHubText(async () => new Response('diff'), '/repos/TitoStauffer/fithub/pulls/1', 'test-token', 'application/vnd.github.diff');
  assert.equal(gitHubRequestCount() - before, 3);
});

// DEV-0350: o GitHub responde 302 a `/contents/<pasta>/`. Este fetch imita o do Node: com 'manual' devolve o 3xx,
// com 'error' lança o `fetch failed` opaco (motivo em `cause`) e sem opção segue o redirect.
function redirectingFetch(calls) {
  return async (_url, options = {}) => {
    calls.push(options.redirect);
    if (options.redirect === 'manual') return new Response('', { status: 302, headers: { location: 'https://api.github.com/elsewhere' } });
    if (options.redirect === 'error') throw new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
    return response({ followed: true });
  };
}

test('a redirect on a bounded read becomes an explicit error, without following it or retrying', async () => {
  const calls = [];
  const error = await requestGitHubApi(redirectingFetch(calls), '/repos/owner/repo/contents/docs/marca/?ref=abc', 'ghs_secret-token', { maxResponseBytes: 1000 })
    .catch((caught) => caught);

  assert.ok(error instanceof GitHubApiError);
  assert.equal(error.status, 302);
  assert.equal(error.message, 'GitHub API redirected the request (302); redirects are not followed.');
  assert.deepEqual(calls, ['manual']);
});

test('the stage log carries the cause of an opaque fetch failure, without URL or token', () => {
  const opaque = new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
  assert.equal(describeErrorForLog(opaque, 'fallback'), 'fetch failed (causa: unexpected redirect)');

  const leaky = new TypeError('fetch failed', { cause: new Error('connect https://x-access-token:secret@api.github.com/repos/x failed; token ghs_Abc123secret') });
  assert.equal(describeErrorForLog(leaky, 'fallback'), 'fetch failed (causa: connect [url] failed; token [token])');

  assert.equal(describeErrorForLog(new Error('plain failure'), 'fallback'), 'plain failure');
  assert.equal(describeErrorForLog('not an error', 'fallback'), 'fallback');
});

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { loadAgentReviewInputs, type AgentReviewInputs } from './agent-review-inputs.js';
import { computeAgentContextHash } from './agent-evidence.js';

/**
 * DEV-0284: o pacote das entradas que o Code Review leu da API, salvo no artefato do próprio run. O QA roda no mesmo
 * commit e lê o mesmo conjunto; com o pacote, ele relê só o Pull Request para conferir HEAD, base e descrição.
 * O pacote leva apenas o que já vai ao modelo (diff, arquivos, vault, CI); nenhum token ou credencial.
 */
export interface AgentReviewInputsPack {
  version: 1;
  repository: string;
  pullRequestNumber: number;
  headSha: string;
  baseSha: string;
  contextHash: string;
  inputsSha256: string;
  reviewInputs: AgentReviewInputs;
}

export function createReviewInputsPack(
  repository: string,
  pullRequestNumber: number,
  pullRequest: Record<string, unknown>,
  reviewInputs: AgentReviewInputs,
  contextHash: string,
): AgentReviewInputsPack {
  return {
    version: 1,
    repository,
    pullRequestNumber,
    headSha: commitOf(pullRequest.head),
    baseSha: commitOf(pullRequest.base),
    contextHash,
    inputsSha256: sha256(JSON.stringify(reviewInputs)),
    reviewInputs,
  };
}

/**
 * Devolve as entradas do pacote só quando ele é do mesmo PR, do mesmo HEAD e da mesma base que o Pull Request relido
 * agora, está íntegro e a impressão (`contextHash`) recalculada com o PR atual bate com a do Code Review. Qualquer
 * divergência devolve o motivo, e o QA lê tudo da API como antes.
 */
export function acceptReviewInputsPack(
  value: unknown,
  repository: string,
  pullRequestNumber: number,
  pullRequest: Record<string, unknown>,
): { inputs: AgentReviewInputs } | { reason: string } {
  const pack = asRecord(value);
  if (!pack || pack.version !== 1) return { reason: 'versão desconhecida' };
  if (pack.repository !== repository || pack.pullRequestNumber !== pullRequestNumber) return { reason: 'outro Pull Request' };
  const headSha = commitOf(pullRequest.head);
  const baseSha = commitOf(pullRequest.base);
  if (!headSha || pack.headSha !== headSha) return { reason: 'outro HEAD' };
  if (!baseSha || pack.baseSha !== baseSha) return { reason: 'outra base' };
  if (!isReviewInputs(pack.reviewInputs)) return { reason: 'entradas mal formadas' };
  if (pack.inputsSha256 !== sha256(JSON.stringify(pack.reviewInputs))) return { reason: 'entradas alteradas' };
  if (typeof pack.contextHash !== 'string' || !/^[a-f0-9]{64}$/.test(pack.contextHash)
    || computeAgentContextHash(repository, pullRequestNumber, pullRequest, pack.reviewInputs) !== pack.contextHash) {
    return { reason: 'impressão digital diferente' };
  }
  return { inputs: pack.reviewInputs };
}

function isReviewInputs(value: unknown): value is AgentReviewInputs {
  const inputs = asRecord(value);
  const checks = asRecord(inputs?.checks);
  return Boolean(inputs && checks)
    && typeof inputs!.diff === 'string'
    && typeof inputs!.repositoryInstructions === 'string'
    && isStringList(inputs!.changedFiles)
    && isStringList(inputs!.reviewCoverageFiles)
    && Object.values(checks!).every((status) => typeof status === 'string')
    && Array.isArray(inputs!.checkRuns) && inputs!.checkRuns.every((run) => typeof asRecord(run)?.name === 'string')
    && isSnapshotList(inputs!.sourceFiles)
    && isSnapshotList(inputs!.vaultContext)
    && (inputs!.ciConfiguration === undefined || (Array.isArray(inputs!.ciConfiguration)
      && inputs!.ciConfiguration.every((entry) => typeof asRecord(entry)?.path === 'string' && typeof asRecord(entry)?.content === 'string')));
}

function isSnapshotList(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => {
    const snapshot = asRecord(entry);
    return typeof snapshot?.path === 'string' && typeof snapshot.content === 'string'
      && (snapshot.revision === 'head' || snapshot.revision === 'base');
  });
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function commitOf(value: unknown): string {
  const sha = asRecord(value)?.sha;
  return typeof sha === 'string' ? sha.toLowerCase() : '';
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

const loadedInputs = new Map<string, AgentReviewInputs>();

/**
 * DEV-0286: o leitor único das entradas. Na mesma execução, a segunda leitura do mesmo PR, HEAD e base devolve as
 * entradas já lidas; com `REVIEW_INPUTS_PACK_PATH`, usa o pacote do Code Review do mesmo run quando ele passa em
 * `acceptReviewInputsPack`. Sem nenhum dos dois, lê da API como antes. Quem chama continua recalculando o `contextHash`
 * com o Pull Request relido, então mudança de título, descrição, HEAD ou base é detectada do mesmo jeito.
 */
export async function loadReviewInputsReusing(
  fetchImpl: typeof fetch,
  repository: string,
  pullRequestNumber: number,
  pullRequest: Record<string, unknown>,
  token: string,
  log: (message: string) => void = (message) => process.stdout.write(`${message}\n`),
): Promise<AgentReviewInputs> {
  const headSha = commitOf(pullRequest.head);
  const baseSha = commitOf(pullRequest.base);
  const key = `${repository}#${pullRequestNumber}@${headSha}..${baseSha}`;
  const loaded = headSha && baseSha ? loadedInputs.get(key) : undefined;
  if (loaded) return loaded;
  const packPath = process.env.REVIEW_INPUTS_PACK_PATH;
  if (packPath && headSha && baseSha) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(packPath, 'utf8'));
    } catch {
      raw = undefined;
    }
    const accepted = raw === undefined ? { reason: 'pacote indisponível' } : acceptReviewInputsPack(raw, repository, pullRequestNumber, pullRequest);
    if ('inputs' in accepted) {
      log('Entradas do Code Review reaproveitadas no mesmo commit.');
      loadedInputs.set(key, accepted.inputs);
      return accepted.inputs;
    }
    log(`Entradas do Code Review recusadas (${accepted.reason}): leitura da API.`);
  }
  const inputs = await loadAgentReviewInputs(fetchImpl, repository, pullRequestNumber, pullRequest, token);
  if (headSha && baseSha) loadedInputs.set(key, inputs);
  return inputs;
}

/** Só para os testes: esquece as leituras desta execução. */
export function forgetLoadedReviewInputs(): void {
  loadedInputs.clear();
}

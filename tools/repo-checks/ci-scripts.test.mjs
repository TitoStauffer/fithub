import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { execFileSync } from 'node:child_process';

import { changedFiles, classifyChanges, classifyServices, discoverServices, formatOutputs } from './ci-changes.mjs';
import { isNonRootUser } from './check-image-user.mjs';
import { checkFragileAsserts, fitsInAUuid, inspectSource } from './check-fragile-asserts.mjs';
import { checkSkippedTests, inspectReport } from './check-skipped-tests.mjs';
import { checkTestNames, isRetired, nameProblem, selectorProblems, testMethods } from './check-test-names.mjs';

// --- ci-changes ---

test('cada área roda só quando um caminho dela muda', () => {
  assert.deepEqual(classifyChanges(['services/client-service/src/main/java/A.java']), { java: true, apps: false, infra: false });
  assert.deepEqual(classifyChanges(['libs/java-commons/pom.xml']), { java: true, apps: false, infra: false });
  assert.deepEqual(classifyChanges(['pom.xml']), { java: true, apps: false, infra: false });
  assert.deepEqual(classifyChanges(['apps/web/src/App.tsx']), { java: false, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['pnpm-lock.yaml']), { java: false, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['infra/compose/docker-compose.dev.yml']), { java: false, apps: false, infra: true });
  assert.deepEqual(classifyChanges(['.github/workflows/deploy.yml']), { java: false, apps: false, infra: true });
});

// Code Review do PR #187: o teste Java lê o contrato OpenAPI e o teste do api-types lê os Dockerfiles.
// Mudar um desses arquivos precisa ligar a área que o lê, senão o check exigido fica verde sem conferir.
test('contrato OpenAPI liga o Java e Dockerfile de serviço liga os apps', () => {
  assert.deepEqual(classifyChanges(['packages/api-types/openapi/account-service.json']), { java: true, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['services/training-service/Dockerfile']), { java: true, apps: true, infra: false });
  // O resto de packages/ e de services/ continua só na própria área.
  assert.deepEqual(classifyChanges(['packages/api-types/src/index.ts']), { java: false, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['services/training-service/src/main/java/A.java']), { java: true, apps: false, infra: false });
});

// Code Review do PR #421 (DEV-0218): o teste do tema do Keycloak, no job da infra, lê o pacote de tokens.
test('pacote de tokens liga os apps e a infraestrutura', () => {
  assert.deepEqual(classifyChanges(['packages/design-tokens/src/index.ts']), { java: false, apps: true, infra: true });
  assert.deepEqual(classifyChanges(['packages/design-tokens/package.json']), { java: false, apps: true, infra: true });
});

// Code Review do PR #688 (DEV-0355): a landing lê os termos e a política em docs/00-oficial/legal/.
test('documento legal liga os apps', () => {
  assert.deepEqual(classifyChanges(['docs/00-oficial/legal/termos-de-uso.md']), { java: false, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['docs/00-oficial/legal/politica-de-privacidade.md']), { java: false, apps: true, infra: false });
  // O resto do vault continua sem ligar área nenhuma.
  assert.deepEqual(classifyChanges(['docs/00-oficial/PRD.md']), { java: false, apps: false, infra: false });
});

// DEV-0129: a configuração do padrão de código liga a área que ela confere.
test('regras do Checkstyle ligam o Java e a configuração do Prettier liga os apps', () => {
  assert.deepEqual(classifyChanges(['config/checkstyle/checkstyle.xml']), { java: true, apps: false, infra: false });
  assert.deepEqual(classifyChanges(['.editorconfig']), { java: false, apps: true, infra: false });
  assert.deepEqual(classifyChanges(['.prettierrc.json']), { java: false, apps: true, infra: false });
});

test('documentação e ferramentas de revisão não ligam serviços, apps nem infraestrutura', () => {
  assert.deepEqual(classifyChanges(['docs/00-oficial/PRD.md', 'tools/github-reviewer/src/cli.mjs', 'AGENTS.md']),
    { java: false, apps: false, infra: false });
});

test('mudança no próprio CI, nestes scripts ou lista vazia roda tudo', () => {
  const all = { java: true, apps: true, infra: true };
  assert.deepEqual(classifyChanges(['.github/workflows/ci.yml']), all);
  assert.deepEqual(classifyChanges(['tools/repo-checks/ci-changes.mjs']), all);
  assert.deepEqual(classifyChanges([]), all);
  assert.deepEqual(classifyChanges(['', '  ']), all);
});

test('Maven Wrapper e configuração do Maven ligam a área Java', () => {
  assert.equal(classifyChanges(['.mvn/maven.config']).java, true);
  assert.equal(classifyChanges(['mvnw.cmd']).java, true);
});

// Repositório git temporário: base com um commit, `change` monta o commit do HEAD.
function withRepo(setup, change, check) {
  const repo = mkdtempSync(join(tmpdir(), 'ci-changes-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=ci', '-c', 'user.email=ci@example.invalid', ...args], { cwd: repo, encoding: 'utf8' }).trim();
  const write = (path, content) => {
    mkdirSync(join(repo, ...path.split('/').slice(0, -1)), { recursive: true });
    writeFileSync(join(repo, ...path.split('/')), content);
  };
  try {
    git('init', '-q');
    // O padrão do git, explícito: o teste não depende da configuração global de quem roda.
    git('config', 'core.quotePath', 'true');
    setup({ git, write });
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    change({ git, write });
    git('add', '-A');
    git('commit', '-q', '-m', 'change');
    check(changedFiles(base, git('rev-parse', 'HEAD'), { cwd: repo }).filter(Boolean).sort());
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

// Code Review do PR #179: com a detecção de renomeação do git, mover um arquivo de services/ para fora
// das áreas mostrava só o caminho novo, e o Java Services passava sem compilar o serviço que o perdeu.
test('arquivo movido para fora da área ainda liga a área de origem', () => {
  withRepo(
    ({ write }) => write('services/a/Foo.java', 'class Foo {\n  int a = 1;\n  int b = 2;\n}\n'),
    ({ git }) => { git('mv', 'services/a/Foo.java', 'legacy-Foo.java'); },
    (files) => {
      assert.deepEqual(files, ['legacy-Foo.java', 'services/a/Foo.java']);
      assert.equal(classifyChanges(files).java, true);
    },
  );
});

// Code Review do PR #179 (rodada 2): com core.quotePath, o git devolvia
// "services/a/A\303\247\303\243o.java", entre aspas, e o caminho não casava com services/.
test('caminho com acento chega sem aspas nem escapes e liga a área', () => {
  withRepo(
    () => {},
    ({ write }) => write('services/a/V2__criação.sql', 'select 1;\n'),
    (files) => {
      assert.deepEqual(files, ['services/a/V2__criação.sql']);
      assert.equal(classifyChanges(files).java, true);
    },
  );
});

test('SHA fora do formato é recusado antes de chamar o git', () => {
  assert.throws(() => changedFiles('main', 'a'.repeat(40)), /SHA inválido/);
  assert.throws(() => changedFiles('a'.repeat(40), '--output=x'), /SHA inválido/);
});

// --- imagens (DEV-0017) ---

const SERVICES = ['account-service', 'client-service', 'health-service', 'nutrition-service', 'training-service'];

test('só o serviço alterado gera imagem', () => {
  assert.deepEqual(classifyServices(['services/client-service/src/main/java/A.java'], SERVICES), ['client-service']);
  assert.deepEqual(classifyServices(['services/client-service/Dockerfile', 'services/training-service/pom.xml'], SERVICES),
    ['client-service', 'training-service']);
  // Prefixo de outro serviço não conta: services/client-service-x/ não é o client-service.
  assert.deepEqual(classifyServices(['services/client-service-x/A.java'], SERVICES), []);
});

test('documentação, apps e o README de services não geram imagem', () => {
  assert.deepEqual(classifyServices(['docs/00-oficial/PRD.md', 'apps/web/src/App.tsx', 'services/README.md'], SERVICES), []);
});

test('build compartilhado, contexto das imagens, CI ou lista vazia geram todas as imagens', () => {
  for (const files of [['pom.xml'], ['libs/java-commons/pom.xml'], ['.dockerignore'], ['.mvn/maven.config'],
    ['.github/workflows/ci.yml'], ['tools/repo-checks/ci-changes.mjs'], []]) {
    assert.deepEqual(classifyServices(files, SERVICES), SERVICES, JSON.stringify(files));
  }
});

test('serviços com imagem são as pastas de services/ com Dockerfile, e o nome é validado', () => {
  const root = mkdtempSync(join(tmpdir(), 'services-'));
  try {
    mkdirSync(join(root, 'services', 'b-service'), { recursive: true });
    writeFileSync(join(root, 'services', 'b-service', 'Dockerfile'), 'FROM scratch\n');
    mkdirSync(join(root, 'services', 'a-service'), { recursive: true });
    writeFileSync(join(root, 'services', 'a-service', 'Dockerfile'), 'FROM scratch\n');
    mkdirSync(join(root, 'services', 'sem-imagem'), { recursive: true });
    writeFileSync(join(root, 'services', 'README.md'), '# services\n');
    assert.deepEqual(discoverServices(root), ['a-service', 'b-service']);

    mkdirSync(join(root, 'services', 'Mau Nome'), { recursive: true });
    writeFileSync(join(root, 'services', 'Mau Nome', 'Dockerfile'), 'FROM scratch\n');
    assert.throws(() => discoverServices(root), /Nome de serviço inválido/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('os serviços do repositório têm Dockerfile', () => {
  assert.deepEqual(discoverServices(join(import.meta.dirname, '..', '..')), SERVICES);
});

test('imagem que roda como root é recusada', () => {
  for (const user of ['', '  ', 'root', '0', '000', 'root:root', '10001:0', '0:10001', 'fithub:root', undefined]) {
    assert.equal(isNonRootUser(user), false, JSON.stringify(user));
  }
  for (const user of ['10001', '10001:10001', 'fithub', 'fithub:fithub', '1000:1000']) {
    assert.equal(isNonRootUser(user), true, user);
  }
});

test('as saídas seguem o formato do GITHUB_OUTPUT', () => {
  assert.equal(formatOutputs({ java: true, apps: false, infra: false }), 'java=true\napps=false\ninfra=false');
});

// --- check-fragile-asserts (DEV-0273) ---

test('doesNotContain com trecho que cabe num UUID é recusado', () => {
  const source = [
    'assertThat(payload).doesNotContain("165");',
    '        .doesNotContain("012345")',
    '        .doesNotContain("ab-12");',
  ].join('\n');
  assert.deepEqual(inspectSource(source), [
    { line: 1, text: '165' },
    { line: 2, text: '012345' },
    { line: 3, text: 'ab-12' },
  ]);
});

test('o trecho cabe num UUID só com hexadecimal minúsculo e os hífens onde os grupos permitem', () => {
  assert.equal(fitsInAUuid('165'), true);
  assert.equal(fitsInAUuid('55d2fcad-37b7'), true);
  assert.equal(fitsInAUuid('ab-1234-cd'), true);
  assert.equal(fitsInAUuid('abcdef012345'), true);
  assert.equal(fitsInAUuid('1990-11-24'), false);
  assert.equal(fitsInAUuid('abcdef0123456'), false);
  assert.equal(fitsInAUuid('a-b-c-d-e-f'), false);
  assert.equal(fitsInAUuid('ABC'), false);
  assert.equal(fitsInAUuid(''), false);
});

test('doesNotContain com trecho que não aparece num UUID passa', () => {
  const source = [
    '.doesNotContain("HYPERTROPHY")',
    '.doesNotContain("Ana").doesNotContain("null")',
    '.doesNotContain("(id)=(1)").doesNotContain("\\r")',
    '.doesNotContain("ABCD2345")',
    '.doesNotContain("1990-11-24")',
  ].join('\n');
  assert.deepEqual(inspectSource(source), []);
});

test('o check só lê os testes Java e acusa o arquivo e a linha', () => {
  const root = mkdtempSync(join(tmpdir(), 'fragile-'));
  try {
    mkdirSync(join(root, 'svc', 'src', 'test', 'java'), { recursive: true });
    mkdirSync(join(root, 'svc', 'src', 'main', 'java'), { recursive: true });
    mkdirSync(join(root, 'svc', 'target', 'src', 'test'), { recursive: true });
    writeFileSync(join(root, 'svc', 'src', 'test', 'java', 'ATest.java'), 'class A {\n  void t() { x.doesNotContain("165"); }\n}\n');
    writeFileSync(join(root, 'svc', 'src', 'main', 'java', 'B.java'), 'x.doesNotContain("165");\n');
    writeFileSync(join(root, 'svc', 'target', 'src', 'test', 'CTest.java'), 'x.doesNotContain("165");\n');
    const { sources, errors } = checkFragileAsserts([root]);
    assert.equal(sources, 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /ATest\.java:2: doesNotContain\("165"\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('o check sai com erro quando acha asserção frágil', () => {
  const root = mkdtempSync(join(tmpdir(), 'fragile-cli-'));
  try {
    mkdirSync(join(root, 'src', 'test'), { recursive: true });
    writeFileSync(join(root, 'src', 'test', 'ATest.java'), 'x.doesNotContain("165");\n');
    assert.throws(
      () => execFileSync(process.execPath, ['tools/repo-checks/check-fragile-asserts.mjs', root], { stdio: 'pipe' }),
      (error) => error.status === 1,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('os testes Java do repositório não têm asserção frágil', () => {
  const { sources, errors } = checkFragileAsserts(['services', 'libs']);
  assert.ok(sources > 100, 'achou os testes Java');
  assert.deepEqual(errors, []);
});

// --- check-test-names (DEV-0296) ---

test('nome de teste com sublinhado, acento ou palavra em português é recusado', () => {
  assert.equal(nameProblem('aClient_isRefused'), 'tem sublinhado');
  assert.equal(nameProblem('pedidoInválido'), 'tem acento');
  assert.equal(nameProblem('clienteSemVinculoRecebe404'), 'tem palavra em português (cliente, sem, vinculo, recebe)');
  assert.equal(nameProblem('expurgoTiraSoOQuePassouDe6Meses'), 'tem palavra em português (que, de)');
  // Escaparam da lista na primeira versão e foram achados no Code Review do PR #571 (DEV-0243).
  assert.equal(nameProblem('limitesDoPesoSaoAceitos'), 'tem palavra em português (limites, peso, aceitos)');
  assert.equal(nameProblem('pollock3EPollock7DoHomem'), 'tem palavra em português (homem)');
  assert.equal(nameProblem('soAlergiaEIntoleranciaAlertam'), 'tem palavra em português (alergia, intolerancia, alertam)');
});

test('nome de teste em inglês passa, inclusive com palavras que existem nas duas línguas', () => {
  assert.equal(nameProblem('aClientWithoutLinkGets404'), undefined);
  assert.equal(nameProblem('aPersonalSeesTheSeriesSoTheyDoNotRepeat'), undefined);
  assert.equal(nameProblem('countsClientsWhoAteAfterTheEndDay'), undefined);
  assert.equal(nameProblem('anHTTPErrorIsLogged'), undefined);
});

test('os métodos conferidos são os de teste e de ciclo de vida, com a linha', () => {
  const source = [
    'class ATest {',
    '  @BeforeEach',
    '  void prepara() {}',
    '  @ParameterizedTest',
    '  @ValueSource(strings = {"a"})',
    '  void cadaValor(String v) {}',
    '  void auxiliarEmPortugues() {}',
    '}',
  ].join('\n');
  assert.deepEqual(testMethods(source), [
    { name: 'prepara', line: 3 },
    { name: 'cadaValor', line: 6 },
  ]);
});

test('o -Dtest= aceita padrão com *, lista com , e métodos com +', () => {
  const classes = new Map([
    ['FoodApiTest', new Set(['aFoodIsRead', 'aFoodIsArchived'])],
    ['FoodImportTest', new Set(['importsTaco'])],
    ['RecipeTest', new Set(['yields'])],
  ]);
  assert.deepEqual(selectorProblems('Food*Test,RecipeTest', classes), []);
  assert.deepEqual(selectorProblems('FoodApiTest#aFoodIsRead+aFoodIsArchived', classes), []);
  assert.deepEqual(selectorProblems('FoodApiTest#aFood*', classes), []);
});

test('o -Dtest= com classe ou método que não existe é recusado', () => {
  const classes = new Map([['FoodApiTest', new Set(['aFoodIsRead'])]]);
  assert.deepEqual(selectorProblems('MealApiTest', classes), ['classe de teste inexistente: MealApiTest']);
  assert.deepEqual(selectorProblems('FoodApiTest#umAlimentoELido', classes), [
    'método de teste inexistente: FoodApiTest#umAlimentoELido',
  ]);
});

test('o check acusa nome e manifesto, e pula o mutante cujo trecho saiu do código', () => {
  const root = mkdtempSync(join(tmpdir(), 'names-'));
  try {
    const tests = join(root, 'svc', 'src', 'test', 'java');
    mkdirSync(tests, { recursive: true });
    mkdirSync(join(root, 'svc', 'src', 'main', 'java'), { recursive: true });
    mkdirSync(join(root, 'mutations'));
    writeFileSync(join(tests, 'ATest.java'), 'class ATest {\n  @Test\n  void umTesteQueFica() {}\n  @Test\n  void aTestStays() {}\n}\n');
    writeFileSync(join(root, 'svc', 'src', 'main', 'java', 'A.java'), 'if (x < 1) {\n');
    // O que o build gera em target não é conferido.
    mkdirSync(join(root, 'svc', 'target', 'src', 'test'), { recursive: true });
    writeFileSync(join(root, 'svc', 'target', 'src', 'test', 'BTest.java'), '@Test\nvoid outroTeste() {}\n');
    const mutant = (id, find, selector) => ({
      id,
      file: 'svc/src/main/java/A.java',
      find,
      replace: '',
      command: ['mvn', 'test', `-Dtest=${selector}`],
    });
    writeFileSync(
      join(root, 'mutations', 'DEV-0001.json'),
      JSON.stringify({
        mutants: [
          mutant('M1', 'if (x < 1) {', 'ATest#aTestStays'),
          mutant('M2', 'if (x < 1) {', 'ATest#aTestWasRenamed'),
          mutant('M3', 'if (y < 1) {', 'RemovedTest'),
        ],
      }),
    );
    const svc = join(root, 'svc');
    const result = checkTestNames([svc], { manifestsDir: join(root, 'mutations'), sourceRoots: [svc], root });
    assert.equal(result.methods, 2);
    assert.equal(result.selectors, 2);
    assert.equal(result.retired, 1);
    assert.equal(result.errors.length, 2);
    assert.match(result.errors[0], /ATest\.java:3: umTesteQueFica tem palavra em português \(um, que, fica\)/);
    assert.match(result.errors[1], /DEV-0001\.json M2: -Dtest=ATest#aTestWasRenamed: método de teste inexistente/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('o mutante é aposentado só quando o trecho não está mais no arquivo', () => {
  const root = mkdtempSync(join(tmpdir(), 'retired-'));
  try {
    writeFileSync(join(root, 'A.java'), 'if (a) {\r\n  b();\r\n}\r\n');
    assert.equal(isRetired({ file: 'A.java', find: 'if (a) {\n  b();' }, root), false);
    assert.equal(isRetired({ file: 'A.java', find: 'if (c) {' }, root), true);
    assert.equal(isRetired({ file: 'Gone.java', find: 'if (a) {' }, root), true);
    // Mutante sem arquivo ou sem trecho não é aposentado: o -Dtest= dele continua conferido.
    assert.equal(isRetired({ file: 'Gone.java', find: '' }, root), false);
    assert.equal(isRetired({ find: 'if (c) {' }, root), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// A CLI roda com uma pasta de manifestos vazia, para que só a guarda em teste decida a saída.
function runNamesCli(root, dir) {
  mkdirSync(join(root, 'mutations'), { recursive: true });
  const args = ['tools/repo-checks/check-test-names.mjs', '--manifests', join(root, 'mutations'), '--sources', dir, dir];
  try {
    return { status: 0, out: execFileSync(process.execPath, args, { stdio: 'pipe' }).toString() };
  } catch (error) {
    return { status: error.status, out: `${error.stdout}${error.stderr}` };
  }
}

test('a CLI do check de nomes sai com erro quando acha nome em português e passa quando não acha', () => {
  const root = mkdtempSync(join(tmpdir(), 'names-cli-'));
  try {
    const tests = join(root, 'svc', 'src', 'test');
    mkdirSync(tests, { recursive: true });
    writeFileSync(join(tests, 'ATest.java'), '@Test\nvoid clienteRecebe404() {}\n');
    const refused = runNamesCli(root, join(root, 'svc'));
    assert.equal(refused.status, 1);
    assert.match(refused.out, /clienteRecebe404 tem palavra em português \(cliente, recebe\)/);
    writeFileSync(join(tests, 'ATest.java'), '@Test\nvoid aClientGets404() {}\n');
    const accepted = runNamesCli(root, join(root, 'svc'));
    assert.equal(accepted.status, 0, accepted.out);
    assert.match(accepted.out, /Nomes de teste: 1 métodos em 1 arquivos sem português/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a CLI do check de nomes sem pasta mostra o uso e sai com 2', () => {
  const result = (() => {
    try {
      execFileSync(process.execPath, ['tools/repo-checks/check-test-names.mjs'], { stdio: 'pipe' });
      return { status: 0, out: '' };
    } catch (error) {
      return { status: error.status, out: `${error.stdout}${error.stderr}` };
    }
  })();
  assert.equal(result.status, 2);
  assert.match(result.out, /Uso: node tools\/repo-checks\/check-test-names\.mjs/);
});

test('a CLI do check de nomes falha quando a pasta não tem nenhum teste Java', () => {
  const root = mkdtempSync(join(tmpdir(), 'names-empty-'));
  try {
    mkdirSync(join(root, 'svc', 'src', 'main'), { recursive: true });
    // Um teste com nome em português fora de src/test não conta: a pasta continua sem teste.
    writeFileSync(join(root, 'svc', 'src', 'main', 'A.java'), '@Test\nvoid clienteRecebe404() {}\n');
    const result = runNamesCli(root, join(root, 'svc'));
    assert.equal(result.status, 1);
    assert.match(result.out, /Nenhum método de teste Java encontrado sob:/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('o CI roda o check de nomes, e as pastas dele e os -Dtest= dos manifestos do repositório passam', async () => {
  const { readFileSync } = await import('node:fs');
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replace(/\r\n/g, '\n');
  const step = /\n {6}- name: Check test names\n {8}working-directory: \.\n {8}run: node tools\/repo-checks\/check-test-names\.mjs ((?:[\w/-]+ ?)+)\n/.exec(workflow);
  assert.ok(step, 'o job GitHub Reviewer tem o passo Check test names');
  const roots = step[1].trim().split(' ');
  assert.ok(roots.includes('libs'), 'libs está entre as pastas conferidas');
  const result = checkTestNames(roots);
  assert.ok(result.methods > 50, 'achou os testes das pastas do CI');
  assert.ok(result.selectors > 1000, 'conferiu os manifestos');
  assert.deepEqual(result.errors, []);
});

// --- check-skipped-tests ---

const report = (cases) => `<?xml version="1.0"?><testsuite name="s">${cases}</testsuite>`;

test('teste pulado sem a issue na justificativa é recusado', () => {
  const { total, unjustified } = inspectReport(report(
    '<testcase name="ok" classname="a.B"/>'
    + '<testcase name="semMotivo" classname="a.B"><skipped/></testcase>'
    + '<testcase name="semIssue" classname="a.B"><skipped message="instável"/></testcase>'));
  assert.equal(total, 3);
  assert.deepEqual(unjustified, [
    { test: 'a.B.semMotivo', reason: '(sem motivo)' },
    { test: 'a.B.semIssue', reason: 'instável' },
  ]);
});

test('teste pulado com a issue na justificativa passa', () => {
  const { unjustified } = inspectReport(report(
    '<testcase name="t" classname="a.B"><skipped message="depende do realm &quot;fithub&quot; DEV-0024"/></testcase>'));
  assert.deepEqual(unjustified, []);
});

// DEV-0020: o JUnit do Vitest grava só <skipped/>; sem motivo gravado, vale a issue no nome do teste.
// Motivo gravado continua decidindo: issue só no nome não salva um @Disabled("instável").
test('sem motivo gravado, a issue no nome do teste justifica o pulo', () => {
  const { unjustified } = inspectReport(report(
    '<testcase classname="src/a.test.tsx" name="depende do realm DEV-0024"><skipped/></testcase>'
    + '<testcase classname="src/a.test.tsx" name="sem issue"><skipped/></testcase>'
    + '<testcase classname="a.B" name="nome DEV-0024"><skipped message="instável"/></testcase>'));
  assert.deepEqual(unjustified, [
    { test: 'src/a.test.tsx.sem issue', reason: '(sem motivo)' },
    { test: 'a.B.nome DEV-0024', reason: 'instável' },
  ]);
});

test('falha de teste não é confundida com teste pulado', () => {
  const { total, unjustified } = inspectReport(report(
    '<testcase name="t" classname="a.B"><failure message="esperado 1"/></testcase>'));
  assert.equal(total, 1);
  assert.deepEqual(unjustified, []);
});

test('procura relatórios nas pastas do surefire, ignora node_modules e exige ao menos um teste', () => {
  const root = mkdtempSync(join(tmpdir(), 'skipped-'));
  try {
    assert.match(checkSkippedTests([root]).errors[0], /Nenhum teste/);
    assert.deepEqual(checkSkippedTests([root], { allowNone: true }).errors, []);

    mkdirSync(join(root, 'node_modules', 'x', 'surefire-reports'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'x', 'surefire-reports', 'TEST-x.xml'),
      report('<testcase name="t" classname="x"><skipped/></testcase>'));
    mkdirSync(join(root, 'svc', 'target', 'surefire-reports'), { recursive: true });
    writeFileSync(join(root, 'svc', 'target', 'surefire-reports', 'TEST-a.xml'), report('<testcase name="t" classname="a"/>'));
    writeFileSync(join(root, 'svc', 'target', 'outro.xml'), report('<testcase name="t" classname="o"><skipped/></testcase>'));
    assert.deepEqual(checkSkippedTests([root]), { reports: 1, total: 1, errors: [] });

    writeFileSync(join(root, 'svc', 'target', 'surefire-reports', 'TEST-b.xml'),
      report('<testcase name="pulado" classname="b"><skipped message="depois"/></testcase>'));
    assert.deepEqual(checkSkippedTests([root]).errors, ['Teste pulado sem issue na justificativa: b.pulado — depois']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// --- Dockerfiles dos serviços (DEV-0155) ---

test('o build de cada serviço monta o repositório Maven opcional do contexto m2, vazio por padrão', async () => {
  const { readdirSync, readFileSync, existsSync } = await import('node:fs');
  const services = readdirSync('services').filter((name) => existsSync(join('services', name, 'Dockerfile')));
  assert.ok(services.length >= 4);
  for (const service of services) {
    const dockerfile = readFileSync(join('services', service, 'Dockerfile'), 'utf8').replace(/\r\n/g, '\n');
    // Sem --build-context m2=..., vale o estágio vazio, e o docker build local baixa tudo, como antes.
    assert.match(dockerfile, /^FROM scratch AS m2$/m, `${service}: estágio m2 vazio`);
    const run = [
      'RUN --mount=type=bind,from=m2,target=/root/.m2/repository,rw \\',
      // Com o repositório do job, offline: o build da imagem não volta ao Maven Central (DEV-0186).
      '    offline=""; if [ -n "$(ls -A /root/.m2/repository)" ]; then offline="-o -Daether.enhancedLocalRepository.trackingFilename=fithub-offline"; fi; \\',
      `    mvn -B -ntp -q $offline -pl services/${service} -am package -DskipTests`,
    ].join('\n');
    assert.ok(dockerfile.includes(`\n${run}\n`), `${service}: o mvn package usa o repositório do contexto m2`);
  }
});

// DEV-0186: o Publish Images da master baixava tudo do Maven Central de novo e caía no 429.
test('o build das imagens dos serviços no PR e na master recebe o repositório Maven do job', async () => {
  const { readFileSync } = await import('node:fs');
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replace(/\r\n/g, '\n');
  const builds = [...workflow.matchAll(/docker build ([^\n]*\\\n\s*)*?[^\n]*--file "services\/\$service\/Dockerfile"/g)].map((match) => match[0]);
  assert.equal(builds.length, 2, 'um docker build de serviço no PR e um na master');
  for (const build of builds) assert.match(build, /--build-context m2="\$HOME\/\.m2\/repository"/, build);
  const publish = workflow.slice(workflow.indexOf('\n  publish-images:'));
  const setup = publish.indexOf('cache: maven');
  const prepare = publish.indexOf('run: mvn -B -ntp -q package -DskipTests');
  const build = publish.indexOf('docker build --build-context m2=');
  assert.ok(setup > 0 && prepare > setup && build > prepare, 'Publish Images: cache do Maven, package e só depois o docker build');
});

// --- mutantes java em fragmentos (DEV-0363) ---

/** Bloco de um job do ci.yml, do `  <id>:` até o comentário ou o job seguinte. */
function workflowJob(workflow, id) {
  const start = workflow.indexOf(`\n  ${id}:\n`);
  assert.ok(start >= 0, `job ${id} existe`);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}(?:# |[a-z-]+:\n)/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

test('os mutantes java rodam em fragmentos 1..n que cobrem todos, e o Java Services exige o build e todos os fragmentos', async () => {
  const { readFileSync } = await import('node:fs');
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8').replace(/\r\n/g, '\n');

  const mutation = workflowJob(workflow, 'java-mutation');
  assert.match(mutation, /\n {4}name: Java Mutation \(\$\{\{ matrix\.shard \}\}\/\$\{\{ strategy\.job-total \}\}\)\n/);
  // A lista precisa ser exatamente 1..n: repetir ou pular um índice deixaria mutantes sem rodar.
  const shards = /\n {8}shard: \[([\d, ]+)\]\n/.exec(mutation);
  assert.ok(shards, 'matrix com a lista de fragmentos');
  const list = shards[1].split(',').map((value) => Number(value.trim()));
  assert.ok(list.length >= 2, 'mais de um fragmento');
  assert.deepEqual(list, list.map((_, index) => index + 1));
  assert.match(mutation, /\n {6}fail-fast: false\n/, 'todos os fragmentos terminam e relatam');
  assert.match(mutation, /\n {6}SHARD: \$\{\{ matrix\.shard \}\}\n {6}SHARDS: \$\{\{ strategy\.job-total \}\}\n/);
  assert.match(mutation, /node tools\/repo-checks\/mutations\.mjs --area java --shard "\$SHARD\/\$SHARDS" \$manifests\n/);

  // O build não roda mais os mutantes java; só os fragmentos os rodam.
  assert.doesNotMatch(workflowJob(workflow, 'java-build'), /mutations\.mjs/);
  assert.equal(workflow.match(/mutations\.mjs --area java/g).length, 1);

  const services = workflowJob(workflow, 'java-services');
  assert.match(services, /\n {4}name: Java Services\n {4}needs: \[changes, java-build, java-mutation\]\n {4}if: \$\{\{ !cancelled\(\) \}\}\n/);
  for (const [variable, job] of [['CHANGES_RESULT', 'changes'], ['BUILD_RESULT', 'java-build'], ['MUTATION_RESULT', 'java-mutation']]) {
    assert.ok(services.includes(`${variable}: \${{ needs.${job}.result }}`), `${variable} vem de ${job}`);
    assert.ok(services.includes(`[ "$${variable}" = success ]`), `${variable} precisa ser success`);
  }
});

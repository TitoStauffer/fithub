// Guardas do compose de produção, das rotas do Traefik e do workflow de deploy (DEV-0110, ADR-014). Lê o compose
// resolvido pelo próprio Docker Compose, com os marcadores do .env.prod.example. Uso, a partir da raiz:
//   node --test infra/compose/prod.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const COMPOSE = 'infra/compose/docker-compose.prod.yml';
// Quebra de linha normalizada: num clone do Windows, o Git grava os arquivos com CRLF.
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n');
const example = read('infra/compose/.env.prod.example');
const IMAGE_TAG = 'a'.repeat(40);
const SERVICES = { 'account-service': 8081, 'client-service': 8082, 'training-service': 8083, 'nutrition-service': 8084, 'health-service': 8085 };
// Todo segredo do .env.prod.example é obrigatório no compose.
const SECRETS = example
  .split('\n')
  .filter((line) => /^[A-Z_]+=/.test(line))
  .map((line) => line.slice(0, line.indexOf('=')));

// O compose resolvido, num diretório temporário com o .env dado; devolve o JSON ou o erro do Compose.
function compose(envText, env = { FITHUB_IMAGE_TAG: IMAGE_TAG }) {
  const dir = mkdtempSync(join(tmpdir(), 'fithub-prod-'));
  try {
    const envFile = join(dir, '.env');
    writeFileSync(envFile, envText);
    const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !SECRETS.includes(key) && !key.startsWith('FITHUB_')));
    const result = spawnSync('docker', ['compose', '-f', COMPOSE, '--env-file', envFile, 'config', '--format', 'json'], {
      cwd: root,
      env: { ...clean, ...env },
      encoding: 'utf8',
    });
    return { ok: result.status === 0, config: result.status === 0 ? JSON.parse(result.stdout) : null, error: result.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const resolved = compose(example);

test('o compose de produção é válido com o .env de exemplo', () => {
  assert.ok(resolved.ok, resolved.error);
});

test('só o Traefik publica portas públicas (80 e 443); o resto, no máximo em 127.0.0.1', () => {
  for (const [name, service] of Object.entries(resolved.config.services)) {
    for (const port of service.ports ?? []) {
      if (name === 'traefik') {
        assert.ok([80, 443].includes(port.target), `traefik publica a porta ${port.target}`);
      } else {
        assert.equal(port.host_ip, '127.0.0.1', `${name} publica a porta ${port.target} fora do 127.0.0.1`);
      }
    }
  }
  assert.deepEqual(resolved.config.services.traefik.ports.map((port) => port.target).sort(), [443, 80]);
});

test('o Traefik não monta o socket do Docker', () => {
  for (const volume of resolved.config.services.traefik.volumes ?? []) {
    assert.doesNotMatch(volume.source ?? '', /docker\.sock/);
  }
});

test('cada segredo do .env é obrigatório: sem ele, o compose não sobe', () => {
  assert.ok(SECRETS.length >= 12, `poucos segredos no exemplo: ${SECRETS.join(', ')}`);
  for (const secret of SECRETS) {
    const without = example
      .split('\n')
      .filter((line) => !line.startsWith(`${secret}=`))
      .join('\n');
    const result = compose(without);
    assert.equal(result.ok, false, `o compose subiu sem ${secret}`);
    assert.match(result.error, new RegExp(secret), `o erro sem ${secret} não diz qual falta`);
  }
});

// Quem pode receber cada credencial: o dono e o container que cria a credencial (Code Review do PR #322).
const CREDENTIAL_RECEIVERS = {
  // O postgres-databases recria o banco e o usuário que faltam a cada deploy (DEV-0315).
  ACCOUNT_DB_PASSWORD: ['account-service', 'postgres', 'postgres-databases'],
  CLIENT_DB_PASSWORD: ['client-service', 'postgres', 'postgres-databases'],
  TRAINING_DB_PASSWORD: ['postgres', 'postgres-databases', 'training-service'],
  NUTRITION_DB_PASSWORD: ['nutrition-service', 'postgres', 'postgres-databases'],
  HEALTH_DB_PASSWORD: ['health-service', 'postgres', 'postgres-databases'],
  KEYCLOAK_DB_PASSWORD: ['keycloak', 'postgres', 'postgres-databases'],
  POSTGRES_PASSWORD: ['backup', 'postgres', 'postgres-databases'],
  RABBITMQ_ADMIN_PASSWORD: ['rabbitmq', 'rabbitmq-users'],
  ACCOUNT_RABBITMQ_PASSWORD: ['account-service', 'rabbitmq-users'],
  CLIENT_RABBITMQ_PASSWORD: ['client-service', 'rabbitmq-users'],
  TRAINING_RABBITMQ_PASSWORD: ['rabbitmq-users', 'training-service'],
  NUTRITION_RABBITMQ_PASSWORD: ['nutrition-service', 'rabbitmq-users'],
  HEALTH_RABBITMQ_PASSWORD: ['health-service', 'rabbitmq-users'],
  CLIENT_S3_ACCESS_KEY: ['client-service', 'seaweedfs'],
  CLIENT_S3_SECRET_KEY: ['client-service', 'seaweedfs'],
  NUTRITION_S3_ACCESS_KEY: ['nutrition-service', 'seaweedfs'],
  NUTRITION_S3_SECRET_KEY: ['nutrition-service', 'seaweedfs'],
  TRAINING_S3_ACCESS_KEY: ['seaweedfs', 'training-service'],
  TRAINING_S3_SECRET_KEY: ['seaweedfs', 'training-service'],
  FITHUB_ACCOUNT_SERVICE_SECRET: ['account-service', 'keycloak'],
  KEYCLOAK_ADMIN_PASSWORD: ['keycloak'],
  // O mesmo SMTP manda o convite (client-service), a verificação do cadastro (Keycloak, DEV-0176) e o e-mail dos
  // alertas do Grafana (DEV-0192), este desligado até FITHUB_ALERT_EMAIL_ENABLED=true.
  SMTP_PASSWORD: ['client-service', 'keycloak', 'otel-lgtm'],
  // Pagamento da assinatura (DEV-0100): só o account-service fala com o Asaas.
  ASAAS_API_KEY: ['account-service'],
  ASAAS_WEBHOOK_TOKEN: ['account-service'],
};

test('cada credencial chega só ao dono e a quem a cria', () => {
  // Um valor diferente por credencial, para saber quem recebeu qual.
  // O marcador pode vir entre aspas simples, como a chave do Asaas, que começa com $ (DEV-0181).
  const distinct = example.replace(/^([A-Z0-9_]+)=('?)<[a-z-]+>\2$/gm, (_, name, quote) => `${name}=${quote}valor-de-${name.toLowerCase()}${quote}`);
  const { config } = compose(distinct);
  for (const [name, expected] of Object.entries(CREDENTIAL_RECEIVERS)) {
    const value = `valor-de-${name.toLowerCase()}`;
    const receivers = Object.entries(config.services)
      .filter(([, service]) => Object.values(service.environment ?? {}).includes(value))
      .map(([service]) => service)
      .sort();
    assert.deepEqual(receivers, expected, `${name} chegou a ${receivers.join(', ')}`);
  }
  assert.doesNotMatch(read(COMPOSE), /FITHUB_DB_PASSWORD|\$\{RABBITMQ_(USER|PASSWORD)|\$\{S3_(ACCESS|SECRET)_KEY/);
});

test('cada serviço entra no RabbitMQ com o próprio usuário, que só publica na própria exchange', () => {
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].environment.RABBITMQ_USER, name.replace('-service', ''));
  }
  const script = read('infra/compose/rabbitmq/init-users.sh');
  assert.ok(script.includes('--write "^($service\\..*|fithub\\.$service)\\$"'), 'permissão de escrita do serviço');
  assert.ok(script.includes('--tags ""'), 'usuário de serviço sem tag de administração');
  // DEV-0315 (Code Review do PR #639): a lista das exchanges que cada serviço lê ficou sem o health. Cada serviço da
  // lista tem a exchange declarada e lida.
  const exchanges = script.match(/^exchanges='fithub\\\.\(([a-z|]+)\)'$/m);
  assert.ok(exchanges, 'lista das exchanges no init-users.sh');
  const declared = script.match(/^for service in ([a-z ]+); do$/gm).map((line) => line.slice(15, -4).split(' '));
  for (const name of Object.keys(SERVICES)) {
    const short = name.replace('-service', '');
    assert.ok(exchanges[1].split('|').includes(short), `exchange fithub.${short} fora da permissão de leitura`);
    for (const list of declared) assert.ok(list.includes(short), `${short} fora de um laço do init-users.sh`);
  }
  // configure também vale para apagar: só as próprias filas e a própria exchange (DEV-0177).
  assert.ok(script.includes('--configure "^($service\\..*|fithub\\.$service)\\$"'), 'permissão de configurar do serviço');
  assert.ok(
    script.includes('admin declare exchange --name "fithub.$service" --type topic --durable true'),
    'exchanges declaradas pelo administrador',
  );
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].environment.FITHUB_MESSAGING_DECLARE_SOURCE_EXCHANGES, 'false', name);
  }
});

test('o rabbitmq-users declara as filas e os bindings da topologia antes dos serviços', () => {
  // DEV-0271: com o binding pronto antes do consumidor, a republicação na subida do produtor não se perde.
  const script = read('infra/compose/rabbitmq/init-users.sh');
  assert.ok(script.includes('sh /init/declare-topology.sh /init/topology'), 'o script declara a topologia');
  const mounts = resolved.config.services['rabbitmq-users'].volumes.map((volume) => volume.target);
  assert.ok(mounts.includes('/init/declare-topology.sh') && mounts.includes('/init/topology'), mounts.join(', '));
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].depends_on['rabbitmq-users'].condition, 'service_completed_successfully', name);
  }
});

// DEV-0315: o init-databases.sh do postgres só roda com o volume vazio. Sem o job, um serviço novo não teria banco na
// VPS que já tem dados, e o deploy pararia com o serviço sem subir.
test('cada banco é criado também num volume que já existe, antes de os serviços subirem', () => {
  const job = resolved.config.services['postgres-databases'];
  assert.deepEqual(job.entrypoint, ['sh', '/init/init-databases.sh']);
  assert.equal(job.restart, undefined, 'o job roda e termina');
  assert.equal(job.environment.FITHUB_DATABASES, resolved.config.services.postgres.environment.FITHUB_DATABASES);
  assert.equal(job.environment.PGHOST, 'postgres');
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].depends_on['postgres-databases'].condition, 'service_completed_successfully', name);
    assert.match(job.environment.FITHUB_DATABASES, new RegExp(`(^| )${name.replace('-service', '')}( |$)`), name);
  }
  // Idempotente: o banco e o usuário só são criados quando faltam.
  const script = read('infra/compose/postgres/init-databases.sh');
  assert.match(script, /WHERE NOT EXISTS \(SELECT FROM pg_roles WHERE rolname = :'name'\)\n\\gexec/);
  assert.match(script, /WHERE NOT EXISTS \(SELECT FROM pg_database WHERE datname = :'name'\)\n\\gexec/);
});

test('cada identidade S3 só tem o bucket do seu serviço', () => {
  const script = read('infra/compose/seaweedfs/start.sh');
  assert.ok(script.includes('\n  identity client-service "$client_key" "$client_secret" fithub-photos\n'));
  assert.ok(script.includes('\n  identity nutrition-service "$nutrition_key" "$nutrition_secret" fithub-meal-photos\n'));
  assert.ok(script.includes('\n  identity training-service "$training_key" "$training_secret" fithub-exercise-media\n'));
  assert.equal((script.match(/\n {2}identity /g) ?? []).length, 3);
  assert.ok(script.includes('[ "$training_key" != "$client_key" ] && [ "$training_key" != "$nutrition_key" ]'));
  // Sem credencial, só ler um objeto das mídias de exercício (DEV-0206): sem List, ninguém baixa o bucket inteiro.
  assert.ok(script.includes(`printf '{"name":"anonymous","actions":["Read:%s"]}' "$1"`));
  assert.deepEqual(script.match(/\n {2}anonymous_read .*/g), ['\n  anonymous_read fithub-exercise-media']);
  const dev = read('infra/compose/seaweedfs/start-dev.sh');
  assert.ok(dev.includes('{"name":"anonymous","actions":["Read:fithub-exercise-media"]}'), 'leitura anônima local');
  assert.equal((dev.match(/"name":"anonymous"/g) ?? []).length, 1);
  // Só o gateway S3 atende a rede; o filer, o master e o volume ficam no loopback, sem credencial a conferir.
  assert.ok(script.includes('-ip=127.0.0.1 -ip.bind=127.0.0.1 -s3.ip.bind=0.0.0.0'), 'SeaweedFS fora do loopback');
});

test('o console do Keycloak abre pelo túnel SSH, não pelo domínio público', () => {
  assert.equal(resolved.config.services.keycloak.environment.KC_HOSTNAME_ADMIN, 'http://localhost:8080/auth');
});

test('o realm de produção recebe o endereço da web e o SMTP de produção (DEV-0176)', () => {
  const keycloak = resolved.config.services.keycloak.environment;
  assert.equal(keycloak.FITHUB_WEB_URL, 'https://<dominio>');
  assert.equal(keycloak.FITHUB_SMTP_AUTH, 'true');
  assert.equal(keycloak.FITHUB_SMTP_STARTTLS, 'true');
  assert.equal(keycloak.FITHUB_SMTP_HOST, '<host-smtp>');
  assert.equal(resolved.config.services.web.image, `ghcr.io/titostauffer/fithub-web:${IMAGE_TAG}`);
  assert.equal(resolved.config.services.web.ports, undefined);
});

test('as métricas de sucesso saem para o otel-lgtm, e o painel está montado (DEV-0113)', () => {
  for (const name of Object.keys(SERVICES)) {
    const environment = resolved.config.services[name].environment;
    assert.equal(environment.MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED, 'true', name);
    assert.equal(environment.MANAGEMENT_OTLP_METRICS_EXPORT_URL, 'http://otel-lgtm:4318/v1/metrics', name);
  }
  const targets = resolved.config.services['otel-lgtm'].volumes.map((volume) => volume.target);
  assert.ok(targets.includes('/otel-lgtm/grafana/conf/provisioning/dashboards/fithub.yaml'));
  assert.ok(targets.includes('/otel-lgtm/fithub-metricas.json'));
});

// DEV-0257: sem a importação, o lançamento sairia sem alimentos; o wger fica desligado até a decisão do Tito.
test('a produção importa a TACO na subida e deixa o catálogo do wger desligado (DEV-0257)', () => {
  assert.equal(resolved.config.services['nutrition-service'].environment.FITHUB_FOODS_IMPORT_ENABLED, 'true');
  assert.notEqual(resolved.config.services['training-service'].environment.FITHUB_EXERCISES_IMPORT_ENABLED, 'true');
});

// DEV-0207: a importação do exercises-dataset só roda quando pedida, e a mídia (GIFs da Gym visual) só sobe para o bucket
// público quando ligada à parte, depois da licença por escrito (DEV-0205, ADR-018). O compose de produção não liga
// nenhuma das duas: o roteiro do infra/README.md as liga por um override, só na execução.
test('a importação do exercises-dataset e a mídia dela ficam desligadas por padrão (DEV-0207)', () => {
  const yml = read('services/training-service/src/main/resources/application.yml');
  assert.ok(yml.includes('enabled: ${FITHUB_EXERCISES_DATASET_ENABLED:false}'), 'importação desligada por padrão');
  assert.ok(yml.includes('media-enabled: ${FITHUB_EXERCISES_MEDIA_ENABLED:false}'), 'mídia desligada por padrão');
  const training = resolved.config.services['training-service'].environment;
  for (const name of ['FITHUB_EXERCISES_DATASET_ENABLED', 'FITHUB_EXERCISES_MEDIA_ENABLED', 'FITHUB_EXERCISES_IMPORT_ENABLED']) {
    assert.notEqual(training[name], 'true', `${name} ligada no compose de produção`);
  }
});

// DEV-0192: as regras de alerta sobem com o otel-lgtm e são avaliadas sempre; o e-mail só sai quando o .env liga.
test('os alertas estão montados no Grafana, com o e-mail desligado por padrão (DEV-0192)', () => {
  const lgtm = resolved.config.services['otel-lgtm'];
  const mount = lgtm.volumes.find((volume) => volume.target === '/otel-lgtm/grafana/conf/provisioning/alerting/fithub.yaml');
  assert.ok(mount, 'as regras de alerta não estão montadas');
  assert.match(mount.source.replaceAll('\\', '/'), /infra\/observability\/grafana\/fithub-alertas\.yaml$/);
  assert.equal(lgtm.environment.GF_SMTP_ENABLED, 'false');
  assert.equal(lgtm.environment.FITHUB_ALERT_EMAIL, 'alertas@fithub.invalid');
  assert.equal(lgtm.environment.GF_SMTP_STARTTLS_POLICY, 'MandatoryStartTLS');
  // O Grafana valida o remetente na subida mesmo com o SMTP desligado, e não sobe com endereço sem domínio de topo
  // (o smoke do PR #374 caiu com nao-responda@teste-smoke): o padrão é próprio e válido, sem depender de outro campo.
  assert.equal(lgtm.environment.GF_SMTP_FROM_ADDRESS, 'alertas@fithub.invalid');
  assert.match(lgtm.environment.GF_SMTP_FROM_ADDRESS, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/);

  const on = compose(
    `${example}\nFITHUB_ALERT_EMAIL_ENABLED=true\nFITHUB_ALERT_EMAIL=quem@exemplo.com\nFITHUB_ALERT_EMAIL_FROM=alertas@exemplo.com\n`,
  );
  assert.ok(on.ok, on.error);
  assert.equal(on.config.services['otel-lgtm'].environment.GF_SMTP_ENABLED, 'true');
  assert.equal(on.config.services['otel-lgtm'].environment.FITHUB_ALERT_EMAIL, 'quem@exemplo.com');
  assert.equal(on.config.services['otel-lgtm'].environment.GF_SMTP_FROM_ADDRESS, 'alertas@exemplo.com');
});

// As regras não apontam pessoa (DEV-0192): as do Loki só contam linhas por serviço, as do Prometheus só agregam por
// serviço, e o texto do alerta só cita o serviço. O webhook do Asaas pega também a primeira falha de uma série nova.
test('as regras de alerta só agregam por serviço e não copiam a linha de log (DEV-0192)', () => {
  const alerts = read('infra/observability/grafana/fithub-alertas.yaml');
  // Só a seção das regras: o destino (contactPoints) também tem "- uid:".
  const rules = alerts.slice(0, alerts.indexOf('\ncontactPoints:')).split(/\n {6}- uid: /).slice(1);
  const uids = rules.map((rule) => rule.slice(0, rule.indexOf('\n')));
  assert.deepEqual(uids, ['fithub-service-down', 'fithub-http-5xx', 'fithub-asaas-webhook', 'fithub-consumer-dlq', 'fithub-log-error']);
  for (const [index, rule] of rules.entries()) {
    const uid = uids[index];
    const expr = rule.match(/expr: >-\n((?: {16}.*\n)+)/)[1].replace(/\s+/g, ' ').trim();
    if (/datasourceUid: loki\n/.test(rule)) {
      assert.match(expr, /^sum by \(service_name\) \(count_over_time\(/, uid);
      assert.doesNotMatch(expr, /\bby \((?!service_name\))/, uid);
    } else {
      assert.match(rule, /datasourceUid: prometheus\n/, uid);
      const aggregations = [...expr.matchAll(/\b(?:sum|group) by \(([^)]*)\)/g)].map((match) => match[1]);
      assert.ok(aggregations.length > 0, uid);
      assert.deepEqual([...new Set(aggregations)], ['job'], uid);
    }
    const summary = rule.match(/summary: "(.*)"\n/)[1];
    const labels = [...summary.matchAll(/\$labels\.([a-z_]+)/g)].map((match) => match[1]);
    assert.ok(labels.every((label) => ['job', 'service_name'].includes(label)), `${uid}: ${labels.join(', ')}`);
    assert.doesNotMatch(summary, /\$values?\b/, uid);
  }
  const webhook = rules[uids.indexOf('fithub-asaas-webhook')].replace(/\s+/g, ' ');
  // Sem o "> 0", a série sem aumento ocupa o lado esquerdo do "or" e esconde a primeira falha.
  assert.match(webhook, /status=~"5\.\."\}\[15m\]\)\) > 0 or sum by \(job\) \(/);
  assert.match(webhook, /unless http_server_requests_milliseconds_count\{uri="\/webhooks\/asaas", status=~"5\.\."\} offset 15m/);
});

test('a web fica em /, com a menor prioridade: /api, /auth e os buckets nunca caem nela', () => {
  const dynamic = read('infra/traefik/dynamic.yml');
  const router = dynamic.match(/\n {4}web:\n([\s\S]*?)\n {4}[a-z]+:\n|\n {4}web:\n([\s\S]*?)\n\n/);
  assert.ok(router, 'sem a rota da web');
  const body = router[1] ?? router[2];
  assert.match(body, /rule: Host\(`\{\{ env "FITHUB_DOMAIN" \}\}`\)\n/);
  assert.match(body, /priority: 1\n/);
  assert.match(dynamic, /url: "http:\/\/web:8080"/);
  // A web e o Keycloak podem ser embutidos pela própria origem (iframes do keycloak-js); as APIs e os buckets
  // continuam com DENY.
  assert.match(body, /middlewares: \[same-origin-headers\]\n/);
  const keycloak = dynamic.match(/\n {4}keycloak:\n([\s\S]*?)\n {4}[a-z]+:\n/)[1];
  assert.match(keycloak, /middlewares: \[same-origin-headers\]\n/);
  const photos = dynamic.match(/\n {4}photos:\n([\s\S]*?)\n {4}[a-z]+:\n/)[1];
  assert.match(photos, /middlewares: \[security-headers\]\n/);
  const webHeaders = dynamic.match(/\n {4}same-origin-headers:\n([\s\S]*?)\n\n/)[1];
  assert.match(webHeaders, /customFrameOptionsValue: SAMEORIGIN\n/);
  assert.doesNotMatch(webHeaders, /frameDeny/);
  assert.match(webHeaders, /stsSeconds: 31536000\n/);
  assert.match(dynamic, /\n {4}security-headers:\n[\s\S]*?frameDeny: true\n/);
});

test('a tag da imagem dos serviços é obrigatória e vem do disparo do deploy', () => {
  assert.equal(compose(example, {}).ok, false);
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].image, `ghcr.io/titostauffer/fithub-${name}:${IMAGE_TAG}`);
  }
});

test('o .env de exemplo só tem marcadores, nenhum valor real', () => {
  const allowed = new Set(['SMTP_PORT=587']);
  for (const line of example.split('\n').filter((candidate) => /^[A-Z_]+=/.test(candidate))) {
    if (allowed.has(line)) continue;
    assert.match(line.slice(line.indexOf('=') + 1), /<[a-z-]+>/, `valor que não é marcador: ${line}`);
  }
});

// DEV-0181: a chave do Asaas começa com $. Sem aspas simples no .env, o compose a lê como variável e a entrega vazia.
test('a chave do Asaas fica entre aspas simples no modelo e chega inteira, com o $, ao account-service', () => {
  assert.match(example, /^ASAAS_API_KEY='<[a-z-]+>'$/m);
  const withKey = (line) => compose(example.replace(/^ASAAS_API_KEY=.*$/m, () => line));
  // A saída do `compose config` escreve o $ literal como $$; o container recebe um $ só.
  const quoted = withKey("ASAAS_API_KEY='$aact_chave_de_teste'");
  assert.equal(quoted.config.services['account-service'].environment.ASAAS_API_KEY, '$$aact_chave_de_teste');
  // Sem as aspas, a chave vira uma variável vazia, e o compose de produção nem sobe (a chave é obrigatória).
  assert.equal(withKey('ASAAS_API_KEY=$aact_chave_de_teste').ok, false);
});

// DEV-0181: as contas de teste, o retorno do Expo Go e os dados de exemplo são só do ambiente local
// (docker-compose.app.yml e infra/dev-seed); nada disso chega à produção.
test('a produção não tem o seed do ambiente local nem a senha das contas de teste', () => {
  for (const [name, service] of Object.entries(resolved.config.services)) {
    assert.notEqual(name, 'seed');
    const mounts = (service.volumes ?? []).map((volume) => volume.source ?? '');
    assert.ok(!mounts.some((source) => source.includes('dev-seed')), `${name} monta o seed local`);
    assert.equal(service.environment?.FITHUB_SEED_PASSWORD, undefined, `${name} recebe a senha de teste`);
  }
});

// DEV-0267: o ambiente local manda e-mail ao Mailpit por padrão e ao SMTP real só quando o compose/.env define.
test('o ambiente local usa o Mailpit por padrão e o SMTP do .env quando definido (DEV-0267)', () => {
  const local = (envText) => {
    const dir = mkdtempSync(join(tmpdir(), 'fithub-local-'));
    try {
      const envFile = join(dir, '.env');
      writeFileSync(envFile, envText);
      const result = spawnSync(
        'docker',
        ['compose', '-f', 'infra/compose/docker-compose.dev.yml', '-f', 'infra/compose/docker-compose.app.yml', '--env-file', envFile, 'config', '--format', 'json'],
        { cwd: root, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('FITHUB_'))) },
      );
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout).services;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const padrao = local('');
  assert.equal(padrao['client-service'].environment.MAIL_HOST, 'mailpit');
  assert.equal(padrao['client-service'].environment.SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH, 'false');
  assert.equal(padrao.keycloak.environment.FITHUB_SMTP_HOST, 'mailpit');
  assert.equal(padrao.seed.environment.FITHUB_DEV_SMTP_HOST, 'mailpit');

  const real = local('FITHUB_DEV_SMTP_HOST=smtp.exemplo.test\nFITHUB_DEV_SMTP_PORT=587\nFITHUB_DEV_SMTP_STARTTLS=true\nFITHUB_DEV_SMTP_AUTH=true\nFITHUB_DEV_SMTP_USERNAME=envio@exemplo.test\nFITHUB_DEV_SMTP_PASSWORD=x\n');
  const client = real['client-service'].environment;
  assert.equal(client.MAIL_HOST, 'smtp.exemplo.test');
  assert.equal(client.MAIL_PORT, '587');
  assert.equal(client.SPRING_MAIL_USERNAME, 'envio@exemplo.test');
  assert.equal(client.SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH, 'true');
  assert.equal(client.SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE, 'true');
  assert.equal(real.keycloak.environment.FITHUB_SMTP_HOST, 'smtp.exemplo.test');
  assert.equal(real.keycloak.environment.FITHUB_SMTP_STARTTLS, 'true');
  assert.equal(real.seed.environment.FITHUB_DEV_SMTP_HOST, 'smtp.exemplo.test');
});

// DEV-0181, Code Review do PR #361: o override do ambiente local passa variáveis aos serviços pelo nome; se um nome mudar
// no application.yml, o compose continua válido e o ambiente para de funcionar. As SPRING_* valem pelo relaxed binding.
test('o override do ambiente local só passa aos serviços variáveis que eles leem', () => {
  const result = spawnSync(
    'docker',
    ['compose', '-f', 'infra/compose/docker-compose.dev.yml', '-f', 'infra/compose/docker-compose.app.yml', 'config', '--format', 'json'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
  const services = JSON.parse(result.stdout).services;
  // DEV-0257: no ambiente local, a TACO entra na subida. O wger foi aposentado pelo exercises-dataset (DEV-0207): ligado,
  // ele desarquivaria o que a importação do conjunto arquivou.
  assert.equal(services['nutrition-service'].environment.FITHUB_FOODS_IMPORT_ENABLED, 'true');
  assert.notEqual(services['training-service'].environment.FITHUB_EXERCISES_IMPORT_ENABLED, 'true');
  for (const service of Object.keys(SERVICES)) {
    const yml = read(`services/${service}/src/main/resources/application.yml`);
    for (const name of Object.keys(services[service].environment ?? {})) {
      if (name.startsWith('SPRING_')) continue;
      assert.ok(yml.includes(`\${${name}:`) || yml.includes(`\${${name}}`), `${service}: ${name} não aparece no application.yml`);
    }
  }
});

// DEV-0181, Code Review do PR #361: a borda local pode ficar aberta na rede (FITHUB_BIND=0.0.0.0), então, como a de
// produção, publica do Keycloak só o realm fithub e os recursos das telas, sem o console nem o realm master.
test('a borda local publica do Keycloak só o realm fithub e os recursos', () => {
  const edge = read('infra/compose/edge/nginx.conf');
  const keycloakRoutes = [...edge.matchAll(/location ([^{]*)\{([^}]*)\}/g)].filter(([, , body]) => body.includes('$keycloak'));
  assert.deepEqual(keycloakRoutes.map(([, route]) => route.trim()), ['~ ^/auth/(realms/fithub/|resources/)']);
  assert.match(edge, /location \/auth\/ \{\s*return 404;\s*\}/);
  const app = read('infra/compose/docker-compose.app.yml');
  assert.match(app, /"127\.0\.0\.1:\$\{FITHUB_KEYCLOAK_ADMIN_PORT:-8090\}:8080"/, 'o console abre só no PC');
});

// O compose local resolvido com os arquivos e o .env dados, sem as variáveis FITHUB_ do ambiente de quem roda.
function localCompose(files, envText = '') {
  const dir = mkdtempSync(join(tmpdir(), 'fithub-local-'));
  try {
    const envFile = join(dir, '.env');
    writeFileSync(envFile, envText);
    const result = spawnSync(
      'docker',
      ['compose', ...files.flatMap((file) => ['-f', `infra/compose/${file}`]), '--env-file', envFile, 'config', '--format', 'json'],
      { cwd: root, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('FITHUB_'))) },
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).services;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// DEV-0338: o init-databases.sh do postgres só roda com o volume vazio, e o health-service (DEV-0315) reiniciava em loop
// num volume antigo, sem o banco. O compose local roda o mesmo script a cada subida, como o postgres-databases de
// produção, também sem o sistema inteiro (quem roda os serviços pela IDE sobe só o docker-compose.dev.yml).
test('o ambiente local cria o banco que falta num volume que já existe, antes do Keycloak e dos serviços', () => {
  const dev = localCompose(['docker-compose.dev.yml']);
  const job = dev['postgres-databases'];
  assert.deepEqual(job.entrypoint, ['sh', '/init/init-databases.sh']);
  assert.equal(job.restart, undefined, 'o job roda e termina');
  assert.equal(job.environment.PGHOST, 'postgres');
  assert.equal(job.environment.FITHUB_DATABASES, dev.postgres.environment.FITHUB_DATABASES);
  assert.equal(job.environment.FITHUB_DB_PASSWORD, dev.postgres.environment.FITHUB_DB_PASSWORD);
  assert.deepEqual(job.volumes.map((volume) => volume.target), ['/init/init-databases.sh']);
  assert.match(job.volumes[0].source.replace(/\\/g, '/'), /infra\/compose\/postgres\/init-databases\.sh$/);
  assert.equal(dev.keycloak.depends_on['postgres-databases'].condition, 'service_completed_successfully');

  const app = localCompose(['docker-compose.dev.yml', 'docker-compose.app.yml']);
  for (const name of Object.keys(SERVICES)) {
    assert.equal(app[name].depends_on['postgres-databases']?.condition, 'service_completed_successfully', name);
    assert.match(app['postgres-databases'].environment.FITHUB_DATABASES, new RegExp(`(^| )${name.replace('-service', '')}( |$)`), name);
  }
});

// DEV-0338: o seed reescreve os endereços dos clients locais a partir do realm versionado (infra/dev-seed/clients.mjs),
// que ele lê montado só para leitura.
test('o seed lê o realm versionado, só para leitura', () => {
  const seed = localCompose(['docker-compose.dev.yml', 'docker-compose.app.yml']).seed;
  const realm = seed.volumes.find((volume) => volume.target === '/keycloak/realm-fithub.json');
  assert.ok(realm, 'o realm versionado não está montado no seed');
  assert.equal(realm.read_only, true);
  assert.match(realm.source.replace(/\\/g, '/'), /infra\/keycloak\/realm-fithub\.json$/);
});

// DEV-0338, decisão do Tito em 12/12/2026: os GIFs da Gym visual entram só no ambiente local dele, para validar o produto.
// O compose local repassa a importação ao training-service, desligada por padrão; a produção segue sem a mídia (o teste
// da DEV-0207, acima).
test('a importação local do exercises-dataset e dos GIFs fica desligada por padrão e liga pelo compose/.env', () => {
  const padrao = localCompose(['docker-compose.dev.yml', 'docker-compose.app.yml'])['training-service'];
  assert.equal(padrao.environment.FITHUB_EXERCISES_DATASET_ENABLED, 'false');
  assert.equal(padrao.environment.FITHUB_EXERCISES_MEDIA_ENABLED, 'false');
  assert.equal(padrao.environment.FITHUB_EXERCISES_DATASET_DIR, '/dataset');
  const vazio = padrao.volumes.find((volume) => volume.target === '/dataset');
  assert.deepEqual([vazio.type, vazio.source, vazio.read_only], ['volume', 'exercises-dataset-empty', true]);

  const ligado = localCompose(
    ['docker-compose.dev.yml', 'docker-compose.app.yml'],
    'FITHUB_EXERCISES_DATASET_PATH=C:/Users/teste/exercises-dataset\nFITHUB_EXERCISES_DATASET_ENABLED=true\nFITHUB_EXERCISES_MEDIA_ENABLED=true\n',
  )['training-service'];
  assert.equal(ligado.environment.FITHUB_EXERCISES_DATASET_ENABLED, 'true');
  assert.equal(ligado.environment.FITHUB_EXERCISES_MEDIA_ENABLED, 'true');
  const clone = ligado.volumes.find((volume) => volume.target === '/dataset');
  assert.deepEqual([clone.type, clone.source, clone.read_only], ['bind', 'C:/Users/teste/exercises-dataset', true]);
});

test('toda imagem tem versão fixa, nunca latest', () => {
  for (const [name, service] of Object.entries(resolved.config.services)) {
    assert.match(service.image, /:[^:/]+$/, `${name} sem versão`);
    assert.doesNotMatch(service.image, /:latest$/, `${name} com latest`);
  }
});

test('cada rota do Traefik vai para o serviço certo, só em HTTPS', () => {
  const dynamic = read('infra/traefik/dynamic.yml');
  for (const [name, port] of Object.entries(SERVICES)) {
    const short = name.replace('-service', '');
    const router = dynamic.match(new RegExp(`\\n    ${short}:\\n([\\s\\S]*?)\\n    [a-z]+:\\n`));
    assert.ok(router, `sem a rota ${short}`);
    assert.match(router[1], new RegExp(`PathPrefix\\(\`/api/${short}\`\\)`));
    assert.match(router[1], new RegExp(`middlewares: \\[strip-api-${short}, security-headers\\]`));
    assert.match(dynamic, new RegExp(`prefixes: \\["/api/${short}"\\]`));
    assert.match(dynamic, new RegExp(`url: "http://${name}:${port}"`));
  }
  assert.doesNotMatch(dynamic, /entryPoints: \[web\]/);
  assert.equal(dynamic.match(/entryPoints: \[websecure]/g).length, 9);
});

test('as mídias de exercício saem sem credencial, só um GIF pelo nome, com cache longo (DEV-0206)', () => {
  const dynamic = read('infra/traefik/dynamic.yml');
  const router = dynamic.match(/\n {4}exercise-media:\n([\s\S]*?)\n\n/)[1];
  // Só GET e HEAD de um objeto com nome de UUID: a raiz do bucket (a listagem) e a escrita não chegam ao S3.
  assert.ok(
    router.includes('PathRegexp(`^/fithub-exercise-media/[0-9a-f-]{36}\\.gif$`) && (Method(`GET`) || Method(`HEAD`))'),
    router,
  );
  assert.doesNotMatch(dynamic, /PathPrefix\(`\/fithub-exercise-media/);
  assert.match(router, /middlewares: \[exercise-media-headers\]\n/);
  assert.match(router, /service: seaweedfs$/);
  const headers = dynamic.match(/\n {4}exercise-media-headers:\n([\s\S]*?)\n\n/)[1];
  assert.match(headers, /\n {10}Cache-Control: "public, max-age=31536000, immutable"$/);
  assert.match(headers, /frameDeny: true\n/);
  assert.match(headers, /contentTypeNosniff: true\n/);
  // A borda local (nginx) segue a mesma regra.
  const nginx = read('infra/compose/edge/nginx.conf');
  // A regex com "{36}" só vale entre aspas: sem elas, o nginx lê o "{" como início de bloco e não sobe.
  const local = nginx.match(/location ~ "\^\/fithub-exercise-media\/\[0-9a-f-\]\{36\}\\\.gif\$" \{\n([\s\S]*?)\n {4}\}\n/);
  assert.ok(local, 'sem a rota local das mídias de exercício');
  assert.match(local[1], /limit_except GET \{\n {12}deny all;\n {8}\}/);
  // Sem "always": um 404 ou 5xx passageiro não fica um ano em cache.
  assert.match(local[1], /\n {8}add_header Cache-Control "public, max-age=31536000, immutable";$/m);
  assert.doesNotMatch(nginx, /location ~ \^\/\(fithub-photos\|fithub-meal-photos\|fithub-exercise-media/);
});

test('a borda do Keycloak tem só o realm fithub e os recursos, sem o console de administração', () => {
  const dynamic = read('infra/traefik/dynamic.yml');
  const rule = dynamic.match(/\n    keycloak:\n      rule: (.*)\n/)[1];
  const prefixes = [...rule.matchAll(/PathPrefix\(`([^`]*)`\)/g)].map((match) => match[1]);
  assert.deepEqual(prefixes, ['/auth/realms/fithub/', '/auth/resources/']);
});

test('backup diário agendado, com retenção de 30 dias', () => {
  const backup = resolved.config.services.backup;
  assert.deepEqual(backup.command, ['sh', '/scripts/cron-entrypoint.sh']);
  assert.equal(backup.environment.BACKUP_RETENTION_DAYS, '30');
  assert.equal(backup.environment.BACKUP_SCHEDULE, '0 3 * * *');
});

// Limite de memória (DEV-0211): sem ele, a JVM dos serviços (MaxRAMPercentage=75) calcula o heap sobre a VPS
// inteira, e qualquer container sob carga derruba os outros.
const MiB = 1024 * 1024;
const memoryLimits = () =>
  Object.entries(resolved.config.services)
    .filter(([, service]) => service.restart === 'unless-stopped')
    .map(([name, service]) => [name, Number(service.mem_limit ?? 0)]);

test('todo container de longa duração tem limite de memória (DEV-0211)', () => {
  const limits = memoryLimits();
  const infra = ['backup', 'keycloak', 'otel-lgtm', 'postgres', 'rabbitmq', 'seaweedfs', 'traefik', 'web'];
  assert.deepEqual(limits.map(([name]) => name).sort(), [...infra, ...Object.keys(SERVICES)].sort());
  assert.deepEqual(
    limits.filter(([, bytes]) => !(bytes > 0)).map(([name]) => name),
    [],
  );
});

test('o limite dos serviços Java comporta o heap (75%) e a memória fora dele (DEV-0211)', () => {
  for (const name of Object.keys(SERVICES)) {
    assert.match(read(`services/${name}/Dockerfile`), /-XX:MaxRAMPercentage=75/, name);
    assert.ok(Number(resolved.config.services[name].mem_limit) >= 768 * MiB, `${name}: limite abaixo de 768 MiB`);
  }
});

test('a soma dos limites cabe na VPS recomendada, de 16 GB, com 2 GB para o sistema (DEV-0211)', () => {
  const total = memoryLimits().reduce((sum, [, bytes]) => sum + bytes, 0);
  assert.ok(total <= 14 * 1024 * MiB, `soma dos limites: ${Math.round(total / MiB)} MiB`);
});

test('logs e traces com retenção de 30 dias (ADR-012)', () => {
  for (const name of Object.keys(SERVICES)) {
    assert.equal(resolved.config.services[name].environment.LOGGING_LOGBACK_ROLLINGPOLICY_MAX_HISTORY, '30', name);
  }
  const loki = read('infra/observability/loki-config.yaml');
  assert.match(loki, /\nlimits_config:\n  retention_period: 720h\n/);
  assert.match(loki, /\n  retention_enabled: true\n/);
  // Tempo 3: o backend-scheduler agenda a retenção e o backend-worker aplica.
  const tempo = read('infra/observability/tempo-config.yaml');
  assert.match(tempo, /\nbackend_scheduler:\n  provider:\n    compaction:\n      compaction:\n        block_retention: 720h\n/);
  assert.match(tempo, /\nbackend_worker:\n  compaction:\n    block_retention: 720h\n/);
});

test('o workflow de deploy é só manual, só leitura e confere o host', () => {
  const workflow = read('.github/workflows/deploy.yml');
  assert.match(workflow, /\non:\n  workflow_dispatch:\n/);
  assert.doesNotMatch(workflow, /\n  (push|pull_request|pull_request_target|schedule|workflow_run):/);
  assert.match(workflow, /\npermissions:\n  contents: read\n\n/);
  assert.match(workflow, /StrictHostKeyChecking yes/);
  assert.doesNotMatch(workflow, /StrictHostKeyChecking (no|accept-new)/);
  assert.match(workflow, /\^\[0-9a-f\]\{40\}\$/);
  for (const uses of workflow.matchAll(/uses: (\S+)/g)) {
    assert.match(uses[1], /@[0-9a-f]{40}$/, `ação sem SHA fixo: ${uses[1]}`);
  }
});


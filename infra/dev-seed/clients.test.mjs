// Guardas dos endereços que o seed grava nos clients do realm local (DEV-0338). Uso, a partir da raiz:
//   node --test infra/dev-seed/clients.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { addressesChanged, localMobileClient, localWebClient, resolveDefaults, versionedClient } from './clients.mjs';

const realm = JSON.parse(readFileSync(new URL('../keycloak/realm-fithub.json', import.meta.url), 'utf8'));
const versionedWeb = versionedClient(realm, 'fithub-web');
const versionedMobile = versionedClient(realm, 'fithub-mobile');
const OLD = 'http://192.168.15.6:8000';
const CURRENT = 'http://192.168.15.7:8000';
const logoutUris = (client) => client.attributes['post.logout.redirect.uris'].split('##').sort();

// O realm local como ficou no PC do Tito em 12/12/2026: importado com o IP antigo, e o seed antigo só acrescentava.
const staleWeb = {
  id: 'web-id',
  clientId: 'fithub-web',
  rootUrl: OLD,
  baseUrl: '/',
  redirectUris: [`${OLD}/*`, `${CURRENT}/*`],
  webOrigins: [OLD, CURRENT],
  attributes: { 'post.logout.redirect.uris': `${OLD}/*`, 'pkce.code.challenge.method': 'S256' },
};

test('o marcador do realm versionado vira o padrão do desenvolvimento', () => {
  assert.equal(resolveDefaults('${FITHUB_WEB_URL:http://localhost:5173}/*'), 'http://localhost:5173/*');
  assert.equal(resolveDefaults('fithub://auth'), 'fithub://auth');
});

test('a web troca o IP antigo pelo atual em todos os endereços, sem acumular', () => {
  const web = localWebClient(staleWeb, versionedWeb, CURRENT);
  assert.equal(web.rootUrl, CURRENT);
  assert.equal(web.baseUrl, '/');
  assert.deepEqual([...web.redirectUris].sort(), ['http://localhost:5173/*', `${CURRENT}/*`].sort());
  assert.deepEqual([...web.webOrigins].sort(), ['http://localhost:5173', CURRENT].sort());
  assert.deepEqual(logoutUris(web), ['http://localhost:5173/*', `${CURRENT}/*`].sort());
  const everything = JSON.stringify(web);
  assert.ok(!everything.includes('192.168.15.6'), everything);
  // O resto do client fica como está no Keycloak.
  assert.equal(web.id, 'web-id');
  assert.equal(web.attributes['pkce.code.challenge.method'], 'S256');
});

test('a web volta ao endereço antigo se o IP voltar, e repetir não muda nada', () => {
  const current = localWebClient(staleWeb, versionedWeb, CURRENT);
  assert.equal(addressesChanged(current, localWebClient(current, versionedWeb, CURRENT)), false);
  const back = localWebClient(current, versionedWeb, OLD);
  assert.ok(addressesChanged(current, back));
  assert.ok(!JSON.stringify(back).includes('192.168.15.7'));
  assert.ok(addressesChanged(staleWeb, current), 'o client velho precisa ser regravado');
});

test('o app mantém o fithub://auth do realm versionado e o exp:// do Expo Go, sem repetir', () => {
  const stale = {
    id: 'mobile-id',
    clientId: 'fithub-mobile',
    redirectUris: ['fithub://auth', 'exp://*'],
    attributes: { 'post.logout.redirect.uris': 'fithub://auth##exp://*' },
  };
  const mobile = localMobileClient(stale, versionedMobile);
  assert.deepEqual([...mobile.redirectUris].sort(), ['exp://*', 'fithub://auth']);
  assert.deepEqual(logoutUris(mobile), ['exp://*', 'fithub://auth']);
  assert.equal(addressesChanged(stale, mobile), false);
  // Num realm recém-importado, sem o Expo Go, o seed acrescenta o exp://.
  const fresh = { ...stale, redirectUris: ['fithub://auth'], attributes: { 'post.logout.redirect.uris': 'fithub://auth' } };
  assert.ok(addressesChanged(fresh, localMobileClient(fresh, versionedMobile)));
});

test('o seed lê o realm versionado sem alterá-lo: lá a web fica no marcador e o app sem o exp://', () => {
  localWebClient(staleWeb, versionedWeb, CURRENT);
  assert.deepEqual(versionedWeb.redirectUris, ['${FITHUB_WEB_URL:http://localhost:5173}/*']);
  assert.deepEqual(versionedMobile.redirectUris, ['fithub://auth']);
  assert.throws(() => versionedClient(realm, 'nao-existe'), /nao-existe/);
});

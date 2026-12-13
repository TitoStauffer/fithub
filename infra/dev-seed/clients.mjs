// Endereços dos clients do realm local, recalculados a cada rodada do seed (DEV-0338). O realm é importado uma vez só,
// com o endereço do PC daquele dia; quando o IP muda, o Keycloak continuaria mandando o "Voltar para o aplicativo" e o
// retorno do logout para o IP antigo. Por isso o seed não acrescenta: reescreve cada lista a partir do realm versionado
// (com o padrão de cada marcador, como http://localhost:5173) e do endereço atual da borda, e o IP antigo sai.

/** Troca cada marcador ${NOME:padrão} do realm versionado pelo padrão, o valor do desenvolvimento. */
export function resolveDefaults(value) {
  return value.replace(/\$\{[A-Z0-9_]+:([^}]*)\}/g, '$1');
}

const unique = (values) => [...new Set(values)];
const resolveList = (values = []) => values.map(resolveDefaults);
const splitUris = (value) => (value ? value.split('##').filter(Boolean) : []);
const postLogout = (client) => resolveList(splitUris(client.attributes?.['post.logout.redirect.uris']));

/** O client do realm versionado pelo clientId. */
export function versionedClient(realm, clientId) {
  const client = realm.clients?.find((candidate) => candidate.clientId === clientId);
  if (!client) throw new Error(`o realm versionado não tem o client ${clientId}`);
  return client;
}

/** A web servida pela borda: o endereço atual da borda e os do realm versionado, sem nenhum endereço antigo. */
export function localWebClient(current, versioned, publicUrl) {
  return {
    ...current,
    rootUrl: publicUrl,
    baseUrl: resolveDefaults(versioned.baseUrl ?? '/'),
    redirectUris: unique([...resolveList(versioned.redirectUris), `${publicUrl}/*`]),
    webOrigins: unique([...resolveList(versioned.webOrigins), publicUrl]),
    attributes: {
      ...current.attributes,
      'post.logout.redirect.uris': unique([...postLogout(versioned), `${publicUrl}/*`]).join('##'),
    },
  };
}

// Expo Go: volta do login por exp://<IP do PC>:8081/--/... O curinga não depende do IP e vale só neste realm local; o
// realm versionado continua só com fithub://auth (realm.test.mjs).
const EXPO_GO = 'exp://*';

/** O app: o fithub://auth do realm versionado e o retorno do Expo Go. */
export function localMobileClient(current, versioned) {
  return {
    ...current,
    redirectUris: unique([...resolveList(versioned.redirectUris), EXPO_GO]),
    attributes: {
      ...current.attributes,
      'post.logout.redirect.uris': unique([...postLogout(versioned), EXPO_GO]).join('##'),
    },
  };
}

/** Se o Keycloak precisa da atualização: compara só os endereços que o seed reescreve. */
export function addressesChanged(current, desired) {
  const pick = (client) =>
    JSON.stringify([
      client.rootUrl ?? '',
      client.baseUrl ?? '',
      [...(client.redirectUris ?? [])].sort(),
      [...(client.webOrigins ?? [])].sort(),
      splitUris(client.attributes?.['post.logout.redirect.uris']).sort(),
    ]);
  return pick(current) !== pick(desired);
}

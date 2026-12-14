import type { AccountServiceComponents, ClientServiceComponents } from '@fithub/api-types';

import { problem } from '@/lib/api';
import type { ApiFetch } from '@/lib/http';

/** Números do account-service (DEV-0329): profissionais, assinaturas por plano e a evolução mensal. */
export type AccountMetrics = AccountServiceComponents['schemas']['AdminMetrics'];
export type AccountMonth = AccountServiceComponents['schemas']['AdminMonth'];
/** Números do client-service (DEV-0329): clientes, ativos, vínculos e clientes novos por mês. */
export type ClientMetrics = ClientServiceComponents['schemas']['AdminMetrics'];

async function read<T>(apiFetch: ApiFetch, url: string): Promise<T> {
    const response = await apiFetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as T;
}

/** Cada serviço responde pelo que é dele; a tela junta os dois, sem chamada entre serviços (ADR-021). */
export function fetchAccountMetrics(apiFetch: ApiFetch, baseUrl: string): Promise<AccountMetrics> {
    return read<AccountMetrics>(apiFetch, `${baseUrl}/admin/metrics`);
}

export function fetchClientMetrics(apiFetch: ApiFetch, baseUrl: string): Promise<ClientMetrics> {
    return read<ClientMetrics>(apiFetch, `${baseUrl}/admin/metrics`);
}

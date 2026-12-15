import type { AccountServiceComponents } from '@fithub/api-types';

import { problem } from '@/lib/api';
import type { ApiFetch } from '@/lib/http';

/** O catálogo dos planos no admin (DEV-0331): os números em vigor, a partir de quando o preço vale e as trocas. */
export type PlanCatalog = AccountServiceComponents['schemas']['AdminPlanCatalog'];
/** Os números dos três planos do profissional, como a API lê e grava. */
export type PlanCatalogTerms = AccountServiceComponents['schemas']['AdminPlanCatalogTerms'];
export type PlanCatalogChange = AccountServiceComponents['schemas']['AdminPlanCatalogChange'];

async function send(apiFetch: ApiFetch, url: string, init?: RequestInit): Promise<PlanCatalog> {
    const response = await apiFetch(url, {
        ...init,
        headers: { Accept: 'application/json', ...init?.headers },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as PlanCatalog;
}

export function fetchPlanCatalog(apiFetch: ApiFetch, baseUrl: string): Promise<PlanCatalog> {
    return send(apiFetch, `${baseUrl}/admin/plan-catalog`);
}

/** Troca o catálogo inteiro; a resposta é a mesma do `GET`, com a troca já no histórico. */
export function changePlanCatalog(
    apiFetch: ApiFetch,
    baseUrl: string,
    plans: PlanCatalogTerms,
): Promise<PlanCatalog> {
    return send(apiFetch, `${baseUrl}/admin/plan-catalog`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(plans),
    });
}

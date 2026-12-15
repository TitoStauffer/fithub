import type { AccountServiceComponents } from '@fithub/api-types';

import { problem } from '@/lib/api';
import type { ApiFetch } from '@/lib/http';

/** O bloqueio da conta pelo admin (DEV-0334), do account-service. */
export type AccountBlock = AccountServiceComponents['schemas']['AdminAccountBlock'];

/** O maior motivo que a API aceita. */
export const MAX_BLOCK_REASON = 200;

async function read(apiFetch: ApiFetch, url: string, init?: RequestInit): Promise<AccountBlock> {
    const response = await apiFetch(url, {
        ...init,
        headers: { Accept: 'application/json', ...init?.headers },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as AccountBlock;
}

const blockUrl = (baseUrl: string, id: string, action: 'block' | 'unblock') =>
    `${baseUrl}/admin/accounts/${encodeURIComponent(id)}/${action}`;

/** Se a conta está bloqueada, com o motivo. */
export function fetchAccountBlock(apiFetch: ApiFetch, baseUrl: string, id: string): Promise<AccountBlock> {
    return read(apiFetch, blockUrl(baseUrl, id, 'block'));
}

/**
 * Bloqueia (desativa o login e encerra as sessões) ou desbloqueia a conta, com o motivo, que vai para a auditoria do
 * admin.
 */
export function changeAccountBlock(
    apiFetch: ApiFetch,
    baseUrl: string,
    id: string,
    action: 'block' | 'unblock',
    reason: string,
): Promise<AccountBlock> {
    return read(apiFetch, blockUrl(baseUrl, id, action), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
    });
}

import type { AccountServiceComponents, ClientServiceComponents } from '@fithub/api-types';

import { problem } from '@/lib/api';
import type { ApiFetch } from '@/lib/http';

/** Uma conta no resultado da busca (DEV-0330), do client-service: nome, e-mail e papéis. */
export type AccountSummary = ClientServiceComponents['schemas']['AdminAccountSummary'];
/** A parte do client-service no detalhe: nome, e-mail, papéis, vínculos, plano do cliente e último acesso. */
export type AccountDetail = ClientServiceComponents['schemas']['AdminAccount'];
export type AccountLink = ClientServiceComponents['schemas']['AdminAccountLink'];
/** A parte do account-service no detalhe: assinatura do profissional, Plus pago e cobranças. */
export type AccountBilling = AccountServiceComponents['schemas']['AdminAccountBilling'];
export type AccountPayment = AccountServiceComponents['schemas']['AdminPayment'];
/** Os filtros da lista de contas (DEV-0354), no corpo do POST do client-service. */
export type AccountListRequest = ClientServiceComponents['schemas']['AdminAccountListRequest'];
/** Uma página da lista, do client-service: nome, e-mail, papéis, plano, criação e último acesso. */
export type AccountList = ClientServiceComponents['schemas']['AdminAccountList'];
export type ListedAccount = ClientServiceComponents['schemas']['AdminListedAccount'];
/** O plano em vigor, a próxima cobrança e o atraso de uma conta da lista, do account-service. */
export type ListedBilling = AccountServiceComponents['schemas']['AdminListedBilling'];
/** O Plus de cortesia do cliente (DEV-0333), do client-service. */
export type PlusCourtesy = ClientServiceComponents['schemas']['AdminPlusCourtesy'];
/** Um convite por e-mail pendente do profissional (DEV-0364), do client-service. */
export type PendingInvitation = ClientServiceComponents['schemas']['AdminPendingInvitation'];
/** O convite reenviado, com a validade nova, e se o e-mail saiu. */
export type ResentInvitation = ClientServiceComponents['schemas']['AdminInvitationResent'];

async function read<T>(apiFetch: ApiFetch, url: string, init?: RequestInit): Promise<T> {
    const response = await apiFetch(url, {
        ...init,
        headers: { Accept: 'application/json', ...init?.headers },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as T;
}

/**
 * Busca por e-mail exato ou trecho do nome. O termo vai no corpo de um POST, para o e-mail e o nome não ficarem na URL
 * (logs de acesso e histórico do navegador).
 */
export function searchAccounts(
    apiFetch: ApiFetch,
    baseUrl: string,
    query: string,
): Promise<AccountSummary[]> {
    return read<AccountSummary[]>(apiFetch, `${baseUrl}/admin/accounts/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
    });
}

/** Cada serviço responde pelo que é dele; a tela junta os dois, sem chamada entre serviços (ADR-021). */
export function fetchAccountDetail(apiFetch: ApiFetch, baseUrl: string, id: string): Promise<AccountDetail> {
    return read<AccountDetail>(apiFetch, `${baseUrl}/admin/accounts/${encodeURIComponent(id)}`);
}

export function fetchAccountBilling(
    apiFetch: ApiFetch,
    baseUrl: string,
    id: string,
): Promise<AccountBilling> {
    return read<AccountBilling>(apiFetch, `${baseUrl}/admin/accounts/${encodeURIComponent(id)}`);
}

/** Uma página da lista. Os filtros vão no corpo, como a busca (DEV-0330). */
export function listAccounts(
    apiFetch: ApiFetch,
    baseUrl: string,
    request: AccountListRequest,
): Promise<AccountList> {
    return read<AccountList>(apiFetch, `${baseUrl}/admin/accounts/list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
    });
}

/** O plano e a cobrança das contas de uma página da lista (até 50), de uma vez. */
export function fetchAccountsBilling(
    apiFetch: ApiFetch,
    baseUrl: string,
    accountIds: string[],
): Promise<ListedBilling[]> {
    return read<ListedBilling[]>(apiFetch, `${baseUrl}/admin/accounts/billing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountIds }),
    });
}

/** Concede (ou troca) o Plus de cortesia até o último dia escolhido, com o motivo; sem cobrança (DEV-0333). */
export function grantPlusCourtesy(
    apiFetch: ApiFetch,
    baseUrl: string,
    id: string,
    request: { until: string; reason: string },
): Promise<PlusCourtesy> {
    return read<PlusCourtesy>(apiFetch, `${baseUrl}/admin/accounts/${encodeURIComponent(id)}/plus-courtesy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
    });
}

/** Encerra agora a cortesia que vale, com o motivo. */
export function endPlusCourtesy(
    apiFetch: ApiFetch,
    baseUrl: string,
    id: string,
    reason: string,
): Promise<PlusCourtesy> {
    return read<PlusCourtesy>(
        apiFetch,
        `${baseUrl}/admin/accounts/${encodeURIComponent(id)}/plus-courtesy/end`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason }),
        },
    );
}

/**
 * Reenvia o convite pendente do profissional com o motivo (DEV-0364): o mesmo convite ganha link e código novos e mais
 * 7 dias, e o link anterior deixa de valer.
 */
export function resendInvitation(
    apiFetch: ApiFetch,
    baseUrl: string,
    accountId: string,
    invitationId: string,
    reason: string,
): Promise<ResentInvitation> {
    return read<ResentInvitation>(
        apiFetch,
        `${baseUrl}/admin/accounts/${encodeURIComponent(accountId)}/invitations/${encodeURIComponent(invitationId)}/resend`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason }),
        },
    );
}

/** Hoje no calendário de São Paulo ("2026-11-23"), o mesmo dia que a API usa para conferir a data da cortesia. */
export function todayInSaoPaulo(now: Date = new Date()): string {
    return now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** O mesmo dia 12 meses depois, o limite da cortesia; 29/02 vira 28/02, como no Java (`plusMonths(12)`). */
export function twelveMonthsAfter(day: string): string {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number];
    const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${year + 1}-${pad(month)}-${pad(Math.min(date, lastDay))}`;
}

export const PROFESSIONAL_TYPE_LABELS: Record<string, string> = {
    PERSONAL_TRAINER: 'Personal',
    NUTRITIONIST: 'Nutricionista',
};

/** Os papéis da conta, como o client-service os conhece: cliente e o tipo de profissional. */
export function rolesOf(account: { client?: boolean; professionalType?: string }): string {
    const roles = [
        account.client ? 'Cliente' : null,
        account.professionalType ? (PROFESSIONAL_TYPE_LABELS[account.professionalType] ?? null) : null,
    ].filter((role): role is string => role !== null);
    return roles.length > 0 ? roles.join(' e ') : '—';
}

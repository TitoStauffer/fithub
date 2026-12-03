import type { AccountServiceComponents, AccountServicePaths } from '@fithub/api-types';

import type { ApiFetch } from './http';

/** Rotas do account-service, tipadas a partir do OpenAPI (packages/api-types, DEV-0022). */
export type AccountApi = AccountServicePaths;
export type Professional = AccountServiceComponents['schemas']['Professional'];
export type ProfessionalRegistrationRequest =
    AccountServiceComponents['schemas']['ProfessionalRegistrationRequest'];

/** Erro da API em Problem Details (RFC 9457), com os campos inválidos quando houver. */
export class ApiProblemError extends Error {
    readonly status: number;
    readonly fieldErrors: Record<string, string>;

    constructor(status: number, detail: string, fieldErrors: Record<string, string>) {
        super(detail);
        this.name = 'ApiProblemError';
        this.status = status;
        this.fieldErrors = fieldErrors;
    }
}

/** Lê a resposta de erro em Problem Details; usado também pelo cliente do client-service. */
export async function problem(response: Response): Promise<ApiProblemError> {
    const body = (await response.json().catch(() => ({}))) as {
        detail?: unknown;
        errors?: unknown;
    };
    const fieldErrors: Record<string, string> = {};
    if (Array.isArray(body.errors)) {
        for (const item of body.errors as { field?: unknown; message?: unknown }[]) {
            if (typeof item.field === 'string' && typeof item.message === 'string')
                fieldErrors[item.field] = item.message;
        }
    }
    const detail =
        typeof body.detail === 'string' ? body.detail : 'Não foi possível concluir. Tente de novo.';
    return new ApiProblemError(response.status, detail, fieldErrors);
}

/** Cadastro de profissional da conta autenticada (DEV-0029); `null` quando ainda não há (o TanStack Query não aceita `undefined`). */
export async function fetchMyProfessional(apiFetch: ApiFetch, baseUrl: string): Promise<Professional | null> {
    const response = await apiFetch(`${baseUrl}/professionals/me`, {
        headers: { Accept: 'application/json' },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw await problem(response);
    return (await response.json()) as Professional;
}

/** Cadastra a conta autenticada como profissional. 201 cria; 200 se o mesmo cadastro já existia. */
export async function registerProfessional(
    apiFetch: ApiFetch,
    baseUrl: string,
    request: ProfessionalRegistrationRequest,
): Promise<Professional> {
    const response = await apiFetch(`${baseUrl}/professionals/me`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as Professional;
}

type AccountSchemas = AccountServiceComponents['schemas'];

/** A oferta para quem assina hoje (DEV-0102); o account-service sempre manda os quatro campos. */
export type SubscriptionOffer = Required<NonNullable<AccountSchemas['Subscription']['offer']>>;

/** Assinatura do profissional (DEV-0099), com todos os campos que a API sempre manda; `paidUntil` nulo sem pagamento. */
export type Subscription = Required<Omit<AccountSchemas['Subscription'], 'offer' | 'paidUntil'>> & {
    paidUntil: string | null;
    offer: SubscriptionOffer;
};
export type SubscriptionCheckout = Required<AccountSchemas['SubscriptionCheckout']>;

/** A assinatura do profissional da conta autenticada. */
export async function fetchMySubscription(apiFetch: ApiFetch, baseUrl: string): Promise<Subscription> {
    const response = await apiFetch(`${baseUrl}/professionals/me/subscription`, {
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as Subscription;
}

/** Cria (ou reaproveita) o checkout do Asaas e devolve o link de pagamento (DEV-0100). */
export async function startSubscriptionCheckout(
    apiFetch: ApiFetch,
    baseUrl: string,
): Promise<SubscriptionCheckout> {
    const response = await apiFetch(`${baseUrl}/professionals/me/subscription/checkout`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as SubscriptionCheckout;
}

/** Registro de profissional na fila do admin (DEV-0231, DEV-0269). */
export type AdminProfessional = AccountSchemas['AdminProfessional'];
/** O resultado da conferência na consulta pública do conselho. */
export type RegistrationReview = 'VERIFIED' | 'REJECTED';

/** A fila de registros a conferir (situação DECLARED), do cadastro mais antigo para o mais novo; só para o papel admin. */
export async function fetchRegistrationsToReview(
    apiFetch: ApiFetch,
    baseUrl: string,
): Promise<AdminProfessional[]> {
    const response = await apiFetch(`${baseUrl}/admin/professionals?situation=DECLARED`, {
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as AdminProfessional[];
}

/** Marca o registro como conferido (VERIFIED) ou não (REJECTED). */
export async function reviewRegistration(
    apiFetch: ApiFetch,
    baseUrl: string,
    professionalId: string,
    situation: RegistrationReview,
): Promise<AdminProfessional> {
    const response = await apiFetch(
        `${baseUrl}/admin/professionals/${encodeURIComponent(professionalId)}/registration`,
        {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({ situation }),
        },
    );
    if (!response.ok) throw await problem(response);
    return (await response.json()) as AdminProfessional;
}

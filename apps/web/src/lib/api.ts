import type { AccountServiceComponents, AccountServicePaths } from '@fithub/api-types';

import type { ApiFetch } from './http';

/** Rotas do account-service, tipadas a partir do OpenAPI (packages/api-types, DEV-0022). */
export type AccountApi = AccountServicePaths;
export type Professional = AccountServiceComponents['schemas']['Professional'];
export type ProfessionalRegistrationRequest =
    AccountServiceComponents['schemas']['ProfessionalRegistrationRequest'];

/**
 * Erro da API em Problem Details (RFC 9457), com os campos inválidos quando houver e o `reason` dos bloqueios de regra
 * (DEV-0341), ou `null` quando a resposta não traz um (servidor de antes dele, 400 ou 404).
 */
export class ApiProblemError extends Error {
    readonly status: number;
    readonly fieldErrors: Record<string, string>;
    readonly reason: string | null;

    constructor(
        status: number,
        detail: string,
        fieldErrors: Record<string, string>,
        reason: string | null = null,
    ) {
        super(detail);
        this.name = 'ApiProblemError';
        this.status = status;
        this.fieldErrors = fieldErrors;
        this.reason = reason;
    }
}

/** Lê a resposta de erro em Problem Details; usado também pelo cliente do client-service. */
export async function problem(response: Response): Promise<ApiProblemError> {
    const body = (await response.json().catch(() => ({}))) as {
        detail?: unknown;
        errors?: unknown;
        reason?: unknown;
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
    const reason = typeof body.reason === 'string' ? body.reason : null;
    return new ApiProblemError(response.status, detail, fieldErrors, reason);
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

/** Os planos do profissional (DEV-0230), do mais barato ao mais caro. */
export type ProfessionalPlan = AccountSchemas['PlanChangeRequest']['plan'];
/** Um plano do catálogo, com o preço mensal e o limite de clientes ativos (DEV-0301); limite nulo é sem limite. */
export type PlanOption = { plan: ProfessionalPlan; price: number; maxActiveClients: number | null };

/**
 * Assinatura do profissional (DEV-0099), com todos os campos que a API sempre manda; `paidUntil` nulo sem pagamento.
 * `billingPlan` é o plano que a assinatura do Asaas cobra (DEV-0301): nulo sem assinatura ou depois do cancelamento.
 * A `offer` ficou obsoleta com o catálogo e não é lida.
 */
export type Subscription = Required<
    Omit<AccountSchemas['Subscription'], 'offer' | 'paidUntil' | 'plans' | 'billingPlan'>
> & {
    paidUntil: string | null;
    plans: PlanOption[];
    billingPlan: ProfessionalPlan | null;
};
export type SubscriptionCheckout = Required<AccountSchemas['SubscriptionCheckout']>;
/** A troca de plano (DEV-0300): quando o plano pedido passa a valer. */
export type PlanChange = Required<AccountSchemas['PlanChange']>;

/** A assinatura do profissional da conta autenticada. */
export async function fetchMySubscription(apiFetch: ApiFetch, baseUrl: string): Promise<Subscription> {
    const response = await apiFetch(`${baseUrl}/professionals/me/subscription`, {
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as Subscription;
}

/** Cria (ou reaproveita) o checkout do Asaas do plano pago escolhido e devolve o link de pagamento (DEV-0232). */
export async function startSubscriptionCheckout(
    apiFetch: ApiFetch,
    baseUrl: string,
    plan: ProfessionalPlan,
): Promise<SubscriptionCheckout> {
    const response = await apiFetch(`${baseUrl}/professionals/me/subscription/checkout`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as SubscriptionCheckout;
}

/** Troca o plano da assinatura (DEV-0300): subir vale na hora; descer ou voltar ao Início, no fim do período pago. */
export async function changeSubscriptionPlan(
    apiFetch: ApiFetch,
    baseUrl: string,
    plan: ProfessionalPlan,
): Promise<PlanChange> {
    const response = await apiFetch(`${baseUrl}/professionals/me/subscription/plan`, {
        method: 'PUT',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as PlanChange;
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

/** O ciclo do Plus do cliente: mensal ou anual (DEV-0302). */
export type PlusCycle = AccountSchemas['PlusPrice']['cycle'] & string;

/** O Plus pago do cliente (DEV-0302): até quando, se vale agora, o ciclo que renova e os preços. */
export type ClientPlus = Required<
    Omit<AccountSchemas['ClientPlus'], 'paidUntil' | 'renewingCycle' | 'prices'>
> & {
    paidUntil: string | null;
    renewingCycle: PlusCycle | null;
    prices: { cycle: PlusCycle; price: number }[];
};

export type PlusCheckout = { checkoutUrl: string; cycle: PlusCycle; value: number };

const PLUS_URL = '/clients/me/plus';

/** O estado do Plus pago da conta (DEV-0302). */
export async function fetchMyPlus(apiFetch: ApiFetch, baseUrl: string): Promise<ClientPlus> {
    const response = await apiFetch(`${baseUrl}${PLUS_URL}`, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as ClientPlus;
}

/** Cria (ou reaproveita) o checkout do Plus no Asaas, mensal ou anual, e devolve o link de pagamento (DEV-0302). */
export async function startPlusCheckout(
    apiFetch: ApiFetch,
    baseUrl: string,
    cycle: PlusCycle,
): Promise<PlusCheckout> {
    const response = await apiFetch(`${baseUrl}${PLUS_URL}/checkout`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ cycle }),
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as PlusCheckout;
}

/** Cancela a assinatura do Plus no Asaas; o período pago continua (DEV-0302). Devolve o estado novo. */
export async function cancelPlus(apiFetch: ApiFetch, baseUrl: string): Promise<ClientPlus> {
    const response = await apiFetch(`${baseUrl}${PLUS_URL}/subscription`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw await problem(response);
    return (await response.json()) as ClientPlus;
}

import type { HealthServiceComponents } from '@fithub/api-types';

import { problem } from './api';
import { AccessEndedError } from './clientApi';
import type { ApiFetch } from './http';

type Schemas = HealthServiceComponents['schemas'];

export type HealthSummary = Schemas['HealthSummary'];
export type HealthSummaryTotals = Schemas['HealthSummaryTotals'];
export type HealthAlert = Schemas['HealthAlert'];
export type HealthAlertType = NonNullable<HealthAlert['type']>;
/** Os períodos do resumo de saúde (DEV-0319): os últimos 7 dias, os últimos 30 dias e 12 blocos de 7 dias. */
export type HealthPeriod = HealthSummary['period'] & string;

/** Por que o health-service recusou o resumo com 403. */
export type HealthProblemKind = 'NOT_SHARED' | 'FREE_PLAN_LIMIT';

/** O código estável do bloqueio de regra no Problem Details do health-service (DEV-0341). */
export type HealthProblemReason = NonNullable<Schemas['Problem']['reason']>;

/** Os códigos que viram um motivo da tela; os outros (como o TERMS_OUTDATED do aceite) não são do painel. */
const KIND_BY_REASON: ReadonlyMap<string, HealthProblemKind> = new Map<
    HealthProblemReason,
    HealthProblemKind
>([
    ['HEALTH_CONSENT_REQUIRED', 'NOT_SHARED'],
    ['FREE_PLAN_LIMIT', 'FREE_PLAN_LIMIT'],
]);

/**
 * O motivo do 403 do painel de saúde, lido do Problem Details. Decide pelo `reason` (DEV-0341); o `title` ("Dados de
 * saúde não liberados" e "Limite do plano grátis") fica só para a resposta de um servidor de antes dele. O nutrition-service
 * usa o mesmo `FREE_PLAN_LIMIT` no limite do grátis da proteína e da adesão.
 */
export function healthProblemKind(body: { reason?: unknown; title?: unknown }): HealthProblemKind | null {
    if (typeof body.reason === 'string') return KIND_BY_REASON.get(body.reason) ?? null;
    if (body.title === 'Dados de saúde não liberados') return 'NOT_SHARED';
    if (body.title === 'Limite do plano grátis') return 'FREE_PLAN_LIMIT';
    return null;
}

/** O 403 do resumo de saúde com o motivo e a explicação da API (`detail`), para a tela dizer o que aconteceu. */
export class HealthAccessError extends Error {
    readonly kind: HealthProblemKind;

    constructor(kind: HealthProblemKind, detail: string) {
        super(detail);
        this.name = 'HealthAccessError';
        this.kind = kind;
    }
}

/** Leituras do health-service pelo profissional (DEV-0326). */
export function healthApi(apiFetch: ApiFetch, baseUrl: string) {
    return {
        /**
         * O resumo de saúde do cliente vinculado no período (DEV-0319). Sem vínculo ativo, o acesso acabou (404); sem o
         * aceite ou além do limite do grátis, {@link HealthAccessError} (403).
         */
        async clientSummary(clientId: string, period: HealthPeriod): Promise<HealthSummary> {
            const response = await apiFetch(
                `${baseUrl}/clients/${encodeURIComponent(clientId)}/health/summary?period=${encodeURIComponent(period)}`,
                { headers: { Accept: 'application/json' } },
            );
            if (response.status === 404) throw new AccessEndedError();
            if (response.status === 403) {
                const body = (await response
                    .clone()
                    .json()
                    .catch(() => ({}))) as { reason?: unknown; title?: unknown };
                const kind = healthProblemKind(body);
                if (kind) throw new HealthAccessError(kind, (await problem(response)).message);
            }
            if (!response.ok) throw await problem(response);
            return (await response.json()) as HealthSummary;
        },
    };
}

export type HealthApi = ReturnType<typeof healthApi>;

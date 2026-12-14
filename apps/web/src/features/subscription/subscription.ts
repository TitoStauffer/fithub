import { ApiProblemError, type ProfessionalPlan, type Subscription } from '@/lib/api';

export const subscriptionKey = ['professional', 'subscription'] as const;

/** Preço em reais. */
export const MONEY = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** Data curta no fuso de São Paulo, como no resto da web. */
export const DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** A ordem dos planos, do mais barato ao mais caro: subir é ir para a direita (DEV-0300). */
const ORDER: ProfessionalPlan[] = ['START', 'PROFESSIONAL', 'UNLIMITED'];

export const PLAN_NAMES: Record<ProfessionalPlan, string> = {
    START: 'Início',
    PROFESSIONAL: 'Profissional',
    UNLIMITED: 'Ilimitado',
};

/**
 * Quantos ativos o plano permite, em texto, com o termo da profissão (`terms` de `professionalTerms`, DEV-0356):
 * "com até 3 alunos ativos", "sem limite de pacientes ativos".
 */
export function limitText(max: number | null, terms: { one: string; many: string }): string {
    if (max == null) return `sem limite de ${terms.many} ativos`;
    if (max === 0) return `sem ${terms.many} ativos`;
    return max === 1 ? `com até 1 ${terms.one} ativo` : `com até ${max} ${terms.many} ativos`;
}

/**
 * Quando a troca para `target` vale, pela regra da DEV-0300: subir vale na hora; descer ou voltar ao Início vale no fim
 * do período pago. Sem período pago (a assinatura ainda não pagou), tudo vale na hora. Devolve a data, ou nulo para
 * "agora". Quem decide é o servidor, que devolve o `effectiveAt`; esta conta só avisa antes de confirmar.
 */
export function changeTakesEffect(subscription: Subscription, target: ProfessionalPlan): Date | null {
    const current = subscription.billingPlan ?? subscription.plan;
    const down = ORDER.indexOf(target) < ORDER.indexOf(current);
    // ACTIVE sempre vem com o paidUntil (DEV-0099).
    const paid = subscription.status === 'ACTIVE';
    return down && paid ? new Date(subscription.paidUntil as string) : null;
}

/** Os códigos do bloqueio da assinatura nos editores de ficha e de plano alimentar (DEV-0341, DEV-0345). */
const SUBSCRIPTION_REASONS: ReadonlySet<string> = new Set(['SUBSCRIPTION_EXPIRED', 'ACTIVE_CLIENT_LIMIT']);

/**
 * O 403 de criar, editar ou publicar ficha e plano alimentar que vem da assinatura vencida (BR-14) ou do limite de
 * clientes do plano (DEV-0230). Decide pelo `reason` (DEV-0345): outro 403 de regra não é da assinatura. Sem `reason`
 * (servidor de antes dele), vale o status, como antes: nos editores a rota já exige o papel, então o 403 era da
 * assinatura (Code Review do PR #286).
 */
export function isSubscriptionExpired(error: unknown): error is ApiProblemError {
    if (!(error instanceof ApiProblemError) || error.status !== 403) return false;
    return error.reason === null || SUBSCRIPTION_REASONS.has(error.reason);
}

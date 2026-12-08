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

/** Quantos clientes ativos o plano permite, em texto. */
export function limitText(max: number | null): string {
    if (max == null) return 'sem limite de clientes ativos';
    if (max === 0) return 'sem clientes ativos';
    return max === 1 ? 'com até 1 cliente ativo' : `com até ${max} clientes ativos`;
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

/**
 * O 403 de criar, editar ou publicar ficha e plano alimentar: nos editores, a rota já exige o papel, então a recusa é
 * da assinatura (BR-14, Code Review do PR #286); desde a DEV-0230, do limite de clientes do plano.
 */
export function isSubscriptionExpired(error: unknown): error is ApiProblemError {
    return error instanceof ApiProblemError && error.status === 403;
}

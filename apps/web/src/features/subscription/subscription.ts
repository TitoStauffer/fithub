import { ApiProblemError, type SubscriptionOffer } from '@/lib/api';

export const subscriptionKey = ['professional', 'subscription'] as const;

const MONEY = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
/** Data curta no fuso de São Paulo, como no resto da web. */
export const DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** O texto do preço da oferta atual (PRD seção 9.2): o de lançamento nos primeiros meses, quando vale. */
export function offerText(offer: SubscriptionOffer): string {
    const regular = MONEY.format(offer.regularValue);
    if (!offer.launchPrice) return `${regular} por mês.`;
    const months = offer.launchMonths === 1 ? '1º mês' : `${offer.launchMonths} primeiros meses`;
    return `${MONEY.format(offer.value)} por mês nos ${months}, depois ${regular} por mês.`;
}

/**
 * O 403 de criar, editar ou publicar ficha e plano alimentar: nos editores, a rota já exige o papel, então a recusa é
 * da assinatura (BR-14, Code Review do PR #286); desde a DEV-0230, do limite de clientes do plano.
 */
export function isSubscriptionExpired(error: unknown): error is ApiProblemError {
    return error instanceof ApiProblemError && error.status === 403;
}

import { isoDay } from '@/features/clients/followUp';

/** O primeiro dia da semana que termina hoje (7 dias contando hoje), em yyyy-mm-dd no fuso do aparelho. */
export function weekStart(now: Date): string {
    return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
}

/**
 * Média das adesões da semana (DEV-0259): só entram os clientes com percentual (com ficha ou plano publicado no período);
 * sem nenhum, não há média.
 */
export function averagePercent(values: (number | null | undefined)[]): {
    percent: number | undefined;
    count: number;
} {
    const known = values.filter((value): value is number => typeof value === 'number');
    if (known.length === 0) return { percent: undefined, count: 0 };
    return { percent: known.reduce((sum, value) => sum + value, 0) / known.length, count: known.length };
}

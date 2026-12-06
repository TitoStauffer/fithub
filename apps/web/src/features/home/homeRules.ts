import { isoDay } from '@/features/clients/followUp';

/** O primeiro dia da semana que termina hoje (7 dias contando hoje), em yyyy-mm-dd no fuso do aparelho. */
export function weekStart(now: Date): string {
    return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
}

/**
 * O percentual de cada cliente nas listas de adesão em lote (DEV-0287), na ordem das listas: vale o primeiro que tiver
 * percentual, e quem não tem em nenhuma fica de fora (sem ficha ou plano no período).
 */
export function adherenceByClient(lists: { clientId?: string; percent?: number }[][]): Map<string, number> {
    const percents = new Map<string, number>();
    for (const list of lists) {
        for (const item of list) {
            if (item.clientId === undefined || item.percent === undefined || percents.has(item.clientId))
                continue;
            percents.set(item.clientId, item.percent);
        }
    }
    return percents;
}

/** Um item por cliente, na ordem da lista: o primeiro vínculo de cada `clientId` (DEV-0259). */
export function uniqueClients<T extends { clientId?: string }>(links: T[]): T[] {
    const seen = new Set<string | undefined>();
    return links.filter((link) => {
        if (seen.has(link.clientId)) return false;
        seen.add(link.clientId);
        return true;
    });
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

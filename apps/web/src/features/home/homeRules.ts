import { isoDay } from '@/features/clients/followUp';
import { AccessEndedError } from '@/lib/clientApi';

/**
 * A adesão do cliente num serviço: o percentual, ou null sem ele (sem ficha ou plano na semana, ou sem vínculo naquele
 * serviço, que responde 404). Null porque a query não aceita undefined como dado; outro erro continua sendo falha.
 */
export async function linkedPercent(
    read: () => Promise<{ adherence?: { percent?: number } }>,
): Promise<number | null> {
    try {
        return (await read()).adherence?.percent ?? null;
    } catch (error) {
        if (error instanceof AccessEndedError) return null;
        throw error;
    }
}

/** O primeiro dia da semana que termina hoje (7 dias contando hoje), em yyyy-mm-dd no fuso do aparelho. */
export function weekStart(now: Date): string {
    return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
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

import { ORIGINS } from '@/features/assessments/assessmentForm';
import type { BodySeries, BodySeriesPoint } from '@/lib/clientApi';
import { measureText } from '@/lib/number';

import { formatDay } from './progressPeriod';

/** Chave da série corporal do cliente no cache, a mesma do gráfico (DEV-0093) e dos cartões (DEV-0265). */
export const bodySeriesKey = (clientId: string) =>
    ['professional', 'client', clientId, 'body-series'] as const;

/** Um cartão do resumo: o valor e a linha de contexto embaixo. */
export interface SummaryCard {
    value: string;
    detail: string;
}

const measured = (points: BodySeriesPoint[]) =>
    points
        .filter(
            (point): point is { date: string; value: number } =>
                point.date !== undefined && point.value !== undefined,
        )
        .sort((a, b) => a.date.localeCompare(b.date));

/** Diferença com sinal e uma casa, com o menos tipográfico: "−1,5" ou "+0,8". */
function signed(delta: number): string {
    const rounded = Math.round(delta * 10) / 10;
    if (rounded === 0) return '0';
    return `${rounded > 0 ? '+' : '−'}${measureText(Math.abs(rounded))}`;
}

/**
 * Cartão do peso (DEV-0265): a última medida e, com duas ou mais medidas desde `from`, a variação entre a primeira e a
 * última do período; com uma só, a data dela. Sem medida, nada.
 */
export function weightCard(points: BodySeriesPoint[], from: string, weeks: number): SummaryCard | undefined {
    const all = measured(points);
    const last = all.at(-1);
    if (!last) return undefined;
    const inPeriod = all.filter((point) => point.date >= from);
    const first = inPeriod[0];
    const detail =
        inPeriod.length >= 2 && first
            ? `${signed(last.value - first.value)} kg em ${weeks} semanas`
            : `Medido em ${formatDay(last.date)}`;
    return { value: `${measureText(last.value)} kg`, detail };
}

/** O peso no painel de saúde da nutricionista (DEV-0327): só a última medida e a data dela. Sem medida, nada. */
export function lastWeightCard(points: BodySeriesPoint[]): SummaryCard | undefined {
    const last = measured(points).at(-1);
    return last
        ? { value: `${measureText(last.value)} kg`, detail: `Medido em ${formatDay(last.date)}` }
        : undefined;
}

/**
 * Cartão do % de gordura (DEV-0265): a medida mais recente entre os métodos e, como o % não mistura métodos (BR-12), a
 * variação só dentro da série desse método, no período.
 */
export function bodyFatCard(series: BodySeries['bodyFat'], from: string): SummaryCard | undefined {
    let latest: { origin: string; points: { date: string; value: number }[] } | undefined;
    for (const item of series ?? []) {
        const points = measured(item.points ?? []);
        const last = points.at(-1);
        if (last && (!latest || last.date > (latest.points.at(-1)?.date ?? ''))) {
            latest = { origin: item.origin ?? '', points };
        }
    }
    const last = latest?.points.at(-1);
    if (!latest || !last) return undefined;
    const method = ORIGINS[latest.origin] ?? latest.origin;
    const inPeriod = latest.points.filter((point) => point.date >= from);
    const first = inPeriod[0];
    const points = first ? Math.abs(Math.round((last.value - first.value) * 10) / 10) : 0;
    const change =
        inPeriod.length >= 2 && first
            ? `${signed(last.value - first.value)} ${points === 1 ? 'ponto' : 'pontos'} no período`
            : `medido em ${formatDay(last.date)}`;
    return { value: `${measureText(last.value)}%`, detail: `${method} · ${change}` };
}

/** O primeiro dia do mês de `now`, em yyyy-mm-dd no fuso do aparelho (treinos no mês, DEV-0265). */
export function monthStart(now: Date): string {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Busca de recordes pelo nome do exercício, sem diferença de maiúscula e de acento. */
export function matchesExercise(name: string | undefined, query: string): boolean {
    const plain = (text: string) =>
        text
            .normalize('NFD')
            .replace(/\p{Diacritic}/gu, '')
            .toLowerCase()
            .trim();
    return plain(name ?? '').includes(plain(query));
}

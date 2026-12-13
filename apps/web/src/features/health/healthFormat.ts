import { formatDay } from '@/features/progress/progressPeriod';
import type { HealthAlert, HealthSummary, HealthSummaryTotals } from '@/lib/healthApi';

const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const KILOMETERS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const RELATIVE = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'always' });
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export function formatNumber(value: number): string {
    return NUMBER.format(value);
}

/** Minutos de sono como "7 h 30 min". */
export function formatSleep(minutes: number): string {
    const rounded = Math.round(minutes);
    return `${Math.floor(rounded / 60)} h ${rounded % 60} min`;
}

/** Metros como quilômetros, com uma casa: "5,2 km". */
export function formatDistance(meters: number): string {
    return `${KILOMETERS.format(meters / 1000)} km`;
}

function formatBpm(value: number): string {
    return `${formatNumber(value)} bpm`;
}

/** A soma dos minutos das atividades; a lista ausente é falta de dado, e a vazia é um dia sem atividade (zero). */
function activityMinutes(list: { minutes?: number }[] | undefined): number | undefined {
    return list?.reduce((sum, activity) => sum + (activity.minutes ?? 0), 0);
}

/**
 * O nome em português de cada tipo de atividade. O health-service aceita qualquer tipo em minúsculas, dígitos e
 * sublinhado (`HealthDayRules`), como o app o normaliza a partir do Health Connect (`EXERCISE_TYPE_*`) e do Apple Saúde
 * (`HKWorkoutActivityType`). A lista cobre os tipos mais comuns dos dois; o resto vira "Outra atividade".
 */
const ACTIVITY_NAMES = new Map<string, string>([
    ['running', 'Corrida'],
    ['running_treadmill', 'Corrida na esteira'],
    ['walking', 'Caminhada'],
    ['hiking', 'Trilha'],
    ['cycling', 'Ciclismo'],
    ['biking', 'Ciclismo'],
    ['biking_stationary', 'Bicicleta ergométrica'],
    ['swimming', 'Natação'],
    ['swimming_pool', 'Natação'],
    ['swimming_open_water', 'Natação'],
    ['strength_training', 'Musculação'],
    ['weightlifting', 'Musculação'],
    ['traditional_strength_training', 'Musculação'],
    ['functional_strength_training', 'Treino funcional'],
    ['high_intensity_interval_training', 'HIIT'],
    ['calisthenics', 'Calistenia'],
    ['cross_training', 'Cross training'],
    ['elliptical', 'Elíptico'],
    ['rowing', 'Remo'],
    ['rowing_machine', 'Remo ergométrico'],
    ['stair_climbing', 'Escada'],
    ['stair_climbing_machine', 'Escada ergométrica'],
    ['yoga', 'Ioga'],
    ['pilates', 'Pilates'],
    ['stretching', 'Alongamento'],
    ['flexibility', 'Alongamento'],
    ['dancing', 'Dança'],
    ['boxing', 'Boxe'],
    ['martial_arts', 'Artes marciais'],
    ['soccer', 'Futebol'],
    ['basketball', 'Basquete'],
    ['volleyball', 'Vôlei'],
    ['tennis', 'Tênis'],
]);

/** O nome do tipo de atividade em português; tipo sem tradução é "Outra atividade", nunca o código em inglês. */
export function activityName(type: string | undefined): string {
    return ACTIVITY_NAMES.get(type ?? '') ?? 'Outra atividade';
}

/**
 * As médias de minutos por tipo de atividade, com o nome em português, da maior para a menor. Tipos com o mesmo nome
 * (por exemplo, os sem tradução) somam numa linha só.
 */
export function activitiesByName(summary: HealthSummary): { name: string; minutes: number }[] {
    const byName = new Map<string, number>();
    for (const activity of summary.averages?.activities ?? []) {
        const name = activityName(activity.type);
        byName.set(name, (byName.get(name) ?? 0) + (activity.minutes ?? 0));
    }
    return [...byName].map(([name, minutes]) => ({ name, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/** A mínima e a máxima da frequência cardíaca do período, ou nada quando não vieram. */
export function heartRateRange(summary: HealthSummary): string | undefined {
    const { minimum, maximum } = summary.averages?.heartRate ?? {};
    if (minimum === undefined && maximum === undefined) return undefined;
    return `Mínima ${amount(minimum, formatBpm)} · máxima ${amount(maximum, formatBpm)}`;
}

/** Uma métrica do painel: de onde vem a média do período e o valor de cada dia (ou bloco), e como escrever. */
export interface HealthMetric {
    key: string;
    label: string;
    /** Como a média se lê depois do valor: "por dia", "por noite" ou "no período". */
    per: string;
    average: (summary: HealthSummary) => number | undefined;
    value: (total: HealthSummaryTotals) => number | undefined;
    format: (value: number) => string;
    /** Uma linha a mais no cartão, como a mínima e a máxima da frequência cardíaca. */
    extra?: (summary: HealthSummary) => string | undefined;
}

/**
 * As métricas do painel do personal (DEV-0326; distância e frequência cardíaca na DEV-0343), na ordem da tela. Nada de nutrição: as calorias são as gastas em
 * atividade, lidas do aparelho (BR-03).
 */
export const HEALTH_METRICS: HealthMetric[] = [
    {
        key: 'steps',
        label: 'Passos',
        per: 'por dia',
        average: (summary) => summary.averages?.steps,
        value: (total) => total.steps,
        format: (value) => `${formatNumber(value)} passos`,
    },
    {
        key: 'distance',
        label: 'Distância',
        per: 'por dia',
        average: (summary) => summary.averages?.distanceMeters,
        value: (total) => total.distanceMeters,
        format: formatDistance,
    },
    {
        key: 'sleep',
        label: 'Sono',
        per: 'por noite',
        average: (summary) => summary.averages?.sleep?.totalMinutes,
        value: (total) => total.sleep?.totalMinutes,
        format: formatSleep,
    },
    {
        key: 'activeCalories',
        label: 'Calorias ativas',
        per: 'por dia',
        average: (summary) => summary.averages?.activeCalories,
        value: (total) => total.activeCalories,
        format: (value) => `${formatNumber(value)} kcal`,
    },
    {
        key: 'activities',
        label: 'Atividades',
        per: 'por dia',
        average: (summary) => activityMinutes(summary.averages?.activities),
        value: (total) => activityMinutes(total.activities),
        format: (value) => `${formatNumber(value)} min`,
    },
    {
        key: 'heartRate',
        label: 'Frequência cardíaca',
        per: 'no período',
        average: (summary) => summary.averages?.heartRate?.average,
        value: (total) => total.heartRate?.average,
        format: formatBpm,
        extra: heartRateRange,
    },
    {
        key: 'restingHeartRate',
        label: 'FC de repouso',
        per: 'no período',
        average: (summary) => summary.averages?.heartRate?.resting,
        value: (total) => total.heartRate?.resting,
        format: formatBpm,
    },
];

/** O bloco do gráfico: um dia na semana e no mês, 7 dias corridos nas 12 semanas. */
export type HealthBlock = 'dia' | 'semana';

export function healthBlock(summary: HealthSummary): HealthBlock {
    return summary.grouping === 'WEEK' ? 'semana' : 'dia';
}

/** Quando foi o dia ou o bloco: "em 03/12" ou "de 01/12 a 07/12". */
export function blockWhen(total: HealthSummaryTotals, block: HealthBlock): string {
    const from = formatDay(total.from).slice(0, 5);
    return block === 'semana' ? `de ${from} a ${formatDay(total.to).slice(0, 5)}` : `em ${from}`;
}

/**
 * O resumo em texto de um gráfico, para quem não vê as barras: a média do período, o maior dia (ou semana) e quantos
 * ficaram sem dado. Dia sem a métrica não conta como zero.
 */
export function chartSummary(metric: HealthMetric, summary: HealthSummary, block: HealthBlock): string {
    const average = metric.average(summary);
    const withData = (summary.totals ?? []).filter((total) => metric.value(total) !== undefined);
    const missing = (summary.totals ?? []).length - withData.length;
    const top = withData.reduce<HealthSummaryTotals | undefined>(
        (best, total) => (best && (metric.value(best) ?? 0) >= (metric.value(total) ?? 0) ? best : total),
        undefined,
    );
    if (average === undefined || !top) return 'Sem dado no período.';
    const gaps = missing > 0 ? ` ${block === 'semana' ? 'Semanas' : 'Dias'} sem dado: ${missing}.` : '';
    return (
        `Média de ${metric.format(average)} ${metric.per}; ` +
        `maior ${block}: ${metric.format(metric.value(top) ?? 0)} ${blockWhen(top, block)}.${gaps}`
    );
}

/** "Atualizado há …" a partir do último envio do app, ou que o cliente ainda não sincronizou. */
export function syncText(lastSyncedAt: string | undefined, now: Date): string {
    if (!lastSyncedAt) return 'O cliente ainda não sincronizou.';
    const minutes = Math.max(1, Math.floor((now.getTime() - new Date(lastSyncedAt).getTime()) / MINUTE_MS));
    if (minutes < 60) return `Atualizado ${RELATIVE.format(-minutes, 'minute')}.`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Atualizado ${RELATIVE.format(-hours, 'hour')}.`;
    return `Atualizado ${RELATIVE.format(-Math.floor(hours / 24), 'day')}.`;
}

/** O valor do aviso; o contrato sempre o manda fora do DATA_STALE, e a falta vira um traço, nunca zero. */
function amount(value: number | undefined, format: (value: number) => string): string {
    return value === undefined ? '—' : format(value);
}

/**
 * O texto de cada aviso por regra (DEV-0320), em tom de conversa, sem alarme: são dados de saúde, não diagnóstico.
 * Tipo que a web ainda não conhece fica de fora (`null`).
 */
export function alertText(alert: HealthAlert, lastSyncedAt: string | undefined, now: Date): string | null {
    switch (alert.type) {
        case 'SLEEP_BELOW_NORMAL':
            return (
                `Sono abaixo do normal: ${amount(alert.current, formatSleep)} por noite nos últimos 3 dias ` +
                `(normal: ${amount(alert.baseline, formatSleep)}).`
            );
        case 'ACTIVITY_BELOW_NORMAL':
            return (
                `Menos passos que o normal: ${amount(alert.current, formatNumber)} por dia na última semana ` +
                `(normal: ${amount(alert.baseline, formatNumber)}).`
            );
        case 'RESTING_HEART_RATE_HIGH':
            return (
                `Frequência cardíaca de repouso acima do normal: ${amount(alert.current, formatNumber)} bpm nos ` +
                `últimos 3 dias (normal: ${amount(alert.baseline, formatNumber)} bpm).`
            );
        case 'DATA_STALE':
            return lastSyncedAt
                ? `Sem dados há ${Math.floor((now.getTime() - new Date(lastSyncedAt).getTime()) / DAY_MS)} dias. ` +
                      'Vale perguntar ao cliente se o app continua sincronizando.'
                : 'Sem dados recentes. Vale perguntar ao cliente se o app continua sincronizando.';
        default:
            return null;
    }
}

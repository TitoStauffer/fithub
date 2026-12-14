import type { HealthAlert, HealthSummary, HealthSummaryTotals } from '../../lib/api';

/** Um número do cartão "Seu dia": o rótulo, o valor como aparece e como o leitor de tela o diz. */
export interface DayTile {
    key: string;
    label: string;
    value: string;
    spoken: string;
}

/** Inteiro com o milhar do português: "8.210". */
export const integer = (value: number) => Math.round(value).toLocaleString('pt-BR');

/** Metros em quilômetros com uma casa: "5,2". */
export const kilometers = (meters: number) =>
    (meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Minutos de sono em horas e minutos. */
function sleepParts(minutes: number): { hours: number; rest: number } {
    const rounded = Math.round(minutes);
    return { hours: Math.floor(rounded / 60), rest: rounded % 60 };
}

/** "7 h 30 min". */
export function sleepText(minutes: number): string {
    const { hours, rest } = sleepParts(minutes);
    return `${hours} h ${rest} min`;
}

/** "7 horas e 30 minutos", para o leitor de tela, que lê "h" e "min" letra por letra. */
export function sleepSpoken(minutes: number): string {
    const { hours, rest } = sleepParts(minutes);
    return `${hours} ${hours === 1 ? 'hora' : 'horas'} e ${rest} ${rest === 1 ? 'minuto' : 'minutos'}`;
}

type MetricKey = 'steps' | 'distance' | 'calories' | 'sleep' | 'restingHeartRate';

/** As métricas que o cartão sabe mostrar; quais entram, e em que ordem, fica em {@link dayTiles}. */
const METRICS: Record<
    MetricKey,
    {
        label: string;
        /** O rótulo por extenso, para o leitor de tela. */
        spokenLabel: string;
        read: (day: HealthSummaryTotals) => number | undefined;
        show: (value: number) => string;
        say: (value: number) => string;
    }
> = {
    steps: {
        label: 'Passos',
        spokenLabel: 'Passos',
        read: (day) => day.steps,
        show: integer,
        say: integer,
    },
    distance: {
        label: 'Distância',
        spokenLabel: 'Distância',
        read: (day) => day.distanceMeters,
        show: (meters) => `${kilometers(meters)} km`,
        say: (meters) => `${kilometers(meters)} quilômetros`,
    },
    calories: {
        label: 'Calorias ativas',
        spokenLabel: 'Calorias ativas',
        read: (day) => day.activeCalories,
        show: (kcal) => `${integer(kcal)} kcal`,
        say: (kcal) => `${integer(kcal)} quilocalorias`,
    },
    sleep: {
        label: 'Sono',
        spokenLabel: 'Sono',
        read: (day) => day.sleep?.totalMinutes,
        show: sleepText,
        say: sleepSpoken,
    },
    restingHeartRate: {
        label: 'FC repouso',
        spokenLabel: 'Frequência cardíaca de repouso',
        read: (day) => day.heartRate?.resting,
        show: (bpm) => `${integer(bpm)} bpm`,
        say: (bpm) => `${integer(bpm)} batimentos por minuto`,
    },
};

/** A grade 2×2 do esboço aprovado (DEV-0323), com relógio. A distância fica de fora. */
const WATCH_GRID: readonly MetricKey[] = ['steps', 'sleep', 'calories', 'restingHeartRate'];
/** Só com o celular: passos e distância, o que o celular mede sozinho. */
const PHONE_GRID: readonly MetricKey[] = ['steps', 'distance'];

/** O dia de hoje no resumo da semana: o último item, que a API garante ser hoje em São Paulo (DEV-0319). */
export function todayOf(summary: HealthSummary): HealthSummaryTotals {
    const totals = summary.totals ?? [];
    return totals[totals.length - 1] ?? {};
}

/**
 * Os números do dia, na ordem do esboço. Só as métricas que vieram: a sem dado sai do cartão, sem zero nem traço no
 * lugar (PRD FR-66).
 */
export function dayTiles(day: HealthSummaryTotals): DayTile[] {
    const grid = onlyPhone(day) ? PHONE_GRID : WATCH_GRID;
    return grid.flatMap((key) => {
        const { label, spokenLabel, read, show, say } = METRICS[key];
        const value = read(day);
        if (value === undefined) return [];
        return [{ key, label, value: show(value), spoken: `${spokenLabel}, ${say(value)}` }];
    });
}

/**
 * Só o celular, sem relógio: há passos ou distância e nada de sono nem de coração (nenhuma FC, nem a média). A grade vira
 * passos e distância, com o texto do relógio. O dia vazio não é "só celular": nele não há nada a explicar.
 */
export function onlyPhone(day: HealthSummaryTotals): boolean {
    const fromPhone = day.steps !== undefined || day.distanceMeters !== undefined;
    return fromPhone && day.sleep === undefined && day.heartRate === undefined;
}

/** O valor do aviso; o contrato o manda fora do DATA_STALE, e a falta vira um traço, nunca zero. */
function amount(value: number | undefined, format: (value: number) => string): string {
    return value === undefined ? '—' : format(value);
}

/**
 * O texto de cada aviso por regra (DEV-0320) para o próprio cliente, em tom de conversa e sem alarme: é um dado, não um
 * diagnóstico. Tipo que o app ainda não conhece fica de fora (`null`).
 */
export function alertText(alert: HealthAlert, platformName: string): string | null {
    switch (alert.type) {
        case 'SLEEP_BELOW_NORMAL':
            return (
                `Você dormiu menos que o normal nos últimos 3 dias: ${amount(alert.current, sleepText)} por noite ` +
                `(o normal é ${amount(alert.baseline, sleepText)}).`
            );
        case 'ACTIVITY_BELOW_NORMAL':
            return (
                `Você andou menos que o normal na última semana: ${amount(alert.current, integer)} passos por dia ` +
                `(o normal é ${amount(alert.baseline, integer)}).`
            );
        case 'RESTING_HEART_RATE_HIGH':
            return (
                `Sua frequência cardíaca de repouso está acima do normal nos últimos 3 dias: ` +
                `${amount(alert.current, integer)} bpm (o normal é ${amount(alert.baseline, integer)} bpm).`
            );
        case 'DATA_STALE':
            return `Seus dados não chegam ao FitHub há 3 dias ou mais. Toque em "Atualizar" ou confira a conexão com o ${platformName}.`;
        default:
            return null;
    }
}

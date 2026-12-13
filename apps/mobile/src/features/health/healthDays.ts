import type { HealthDayInput } from '../../lib/api';

/**
 * A soma das amostras do app de saúde em totais por dia (DEV-0322, ADR-019, item 3), sem módulo nativo: a
 * `HealthPlatform` lê, e estas funções somam. O dia é o do calendário do aparelho (o fuso dele), e cada valor sai dentro
 * das regras do health-service (`HealthDayRules`), porque um dia fora delas recusa o lote inteiro.
 */

/** O que o servidor aceita (`HealthDayRules`): passos até 200 mil; sono, estágios e atividades até 24 h; FC de 20 a 250. */
export const MAX_STEPS = 200_000;
export const MINUTES_IN_DAY = 24 * 60;
export const MIN_HEART_RATE = 20;
export const MAX_HEART_RATE = 250;

/** Dias por chamada do `PUT /me/health/days` (DEV-0318). */
export const MAX_DAYS_PER_BATCH = 31;
/** A primeira conexão lê os últimos 30 dias (FR-67); cada sincronização seguinte relê os últimos 7. */
export const FIRST_SYNC_DAYS = 30;
export const NEXT_SYNC_DAYS = 7;

/** Intervalo sem amostra que separa duas sessões de sono (um cochilo à tarde não é a noite anterior). */
const SLEEP_SESSION_GAP_MS = 60 * 60_000;

export type SleepStage = 'asleep' | 'light' | 'deep' | 'rem' | 'awake';

/** Um trecho de sono como o app de saúde o registra: `asleep` é o sono sem estágio (o HealthKit antigo, o Android sem fases). */
export interface SleepSegment {
    start: Date;
    end: Date;
    stage: SleepStage;
}

/** Uma atividade registrada, com o tipo como o app de saúde o chama (`traditionalStrengthTraining`, `RUNNING`). */
export interface WorkoutSample {
    start: Date;
    end: Date;
    type: string;
    /** A duração ativa, sem as pausas, quando o app de saúde a informa; sem ela, vale do início ao fim. */
    seconds?: number;
}

/**
 * Totais já agregados por dia pelo próprio app de saúde, que tira a duplicidade entre o celular e o relógio. Um dia pode
 * vir em mais de uma entrada (no iPhone, a distância a pé e a de bicicleta): os totais se somam.
 */
export interface DailyEntry {
    /** O dia no calendário do aparelho, `AAAA-MM-DD`. */
    date: string;
    steps?: number;
    distanceMeters?: number;
    activeCalories?: number;
    heartRate?: { average?: number; minimum?: number; maximum?: number };
    restingHeartRate?: number;
}

/** O que a `HealthPlatform` lê de um intervalo. */
export interface HealthReading {
    daily: DailyEntry[];
    sleep: SleepSegment[];
    workouts: WorkoutSample[];
}

function pad(value: number): string {
    return String(value).padStart(2, '0');
}

/** O dia de um instante no calendário do aparelho, `AAAA-MM-DD`. */
export function localDateKey(instant: Date): string {
    return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`;
}

/** A meia-noite do aparelho no começo do dia `AAAA-MM-DD`. */
export function startOfLocalDay(date: string): Date {
    const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
}

/** Quantos dias de calendário separam dois instantes, no fuso do aparelho (sem contar horas de verão). */
function calendarDaysBetween(from: Date, to: Date): number {
    const utc = (instant: Date) => Date.UTC(instant.getFullYear(), instant.getMonth(), instant.getDate());
    return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/**
 * Quantos dias a sincronização lê, terminando hoje: 30 na primeira, 7 nas seguintes. Se o último envio bem-sucedido foi
 * há mais de 7 dias (sem rede, app fechado), a leitura volta até o dia dele, até 30, para nada ficar de fora.
 */
export function syncWindowDays(now: Date, lastSyncedAt: Date | undefined): number {
    if (lastSyncedAt === undefined) return FIRST_SYNC_DAYS;
    const sinceLast = calendarDaysBetween(lastSyncedAt, now) + 1;
    return Math.min(FIRST_SYNC_DAYS, Math.max(NEXT_SYNC_DAYS, sinceLast));
}

/** Os dias da janela, do mais antigo a hoje, no calendário do aparelho. */
export function windowDates(now: Date, days: number): string[] {
    return Array.from({ length: days }, (_, index) =>
        localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index))),
    );
}

/** Os lotes do envio, cada um com até 31 dias. */
export function batches<T>(items: readonly T[], size: number = MAX_DAYS_PER_BATCH): T[][] {
    const result: T[][] = [];
    for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
    return result;
}

/** Nomes do app de saúde que a tabela da web (`healthFormat.ts`, `ACTIVITY_NAMES`) conhece por outro nome. */
const ACTIVITY_ALIASES: Record<string, string> = {
    dance: 'dancing',
    cardio_dance: 'dancing',
    social_dance: 'dancing',
    stairs: 'stair_climbing',
    other_workout: 'other',
};

/**
 * O tipo de atividade no formato do health-service (`^[a-z][a-z0-9_]{0,63}$`), o mesmo da tabela da web: o HealthKit
 * (`traditionalStrengthTraining`) e o Health Connect (`STRENGTH_TRAINING`, ou `EXERCISE_TYPE_STRENGTH_TRAINING`) viram
 * minúsculas com sublinhado. O que não vira um nome válido é `other`.
 */
export function normalizeActivityType(raw: string): string {
    const snake = raw
        .trim()
        .replace(/^EXERCISE_TYPE_/i, '')
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    const named = ACTIVITY_ALIASES[snake] ?? snake;
    const type = named.slice(0, 64).replace(/_+$/, '');
    return /^[a-z][a-z0-9_]{0,63}$/.test(type) ? type : 'other';
}

/** Minutos da união dos trechos: dois aparelhos que registram a mesma noite não contam o sono duas vezes. */
function unionMinutes(segments: readonly { start: Date; end: Date }[]): number {
    const sorted = [...segments].sort((a, b) => a.start.getTime() - b.start.getTime());
    let total = 0;
    let start: number | undefined;
    let end = 0;
    for (const segment of sorted) {
        const from = segment.start.getTime();
        const to = segment.end.getTime();
        if (start === undefined || from > end) {
            if (start !== undefined) total += end - start;
            start = from;
            end = to;
        } else {
            end = Math.max(end, to);
        }
    }
    if (start !== undefined) total += end - start;
    return total / 60_000;
}

/** Junta os trechos em sessões: um trecho que começa até 1 h depois do fim da sessão continua nela. */
function sleepSessions(segments: readonly SleepSegment[]): SleepSegment[][] {
    const sorted = [...segments]
        .filter((segment) => segment.end > segment.start)
        .sort((a, b) => a.start.getTime() - b.start.getTime());
    const sessions: SleepSegment[][] = [];
    let currentEnd = 0;
    for (const segment of sorted) {
        const current = sessions.at(-1);
        if (current && segment.start.getTime() <= currentEnd + SLEEP_SESSION_GAP_MS) {
            current.push(segment);
            currentEnd = Math.max(currentEnd, segment.end.getTime());
        } else {
            sessions.push([segment]);
            currentEnd = segment.end.getTime();
        }
    }
    return sessions;
}

type SleepTotals = { total: number; light?: number; deep?: number; rem?: number; awake?: number };

/**
 * O sono de cada dia. Regra (DEV-0322; o ADR-019 e o health-service não definem outra): a sessão inteira vai para o dia
 * em que a pessoa acorda, o dia do fim da sessão, mesmo quando ela começou antes da meia-noite. O total é o tempo
 * dormindo (todos os estágios menos "acordado"); cada estágio só aparece no dia em que veio.
 */
function sleepByDay(segments: readonly SleepSegment[], dayOf: DayOf): Map<string, SleepTotals> {
    const days = new Map<string, SleepTotals>();
    for (const session of sleepSessions(segments)) {
        const asleep = session.filter((segment) => segment.stage !== 'awake');
        if (asleep.length === 0) continue;
        const end = Math.max(...session.map((segment) => segment.end.getTime()));
        const date = dayOf(new Date(end));
        const day = days.get(date) ?? { total: 0 };
        day.total += unionMinutes(asleep);
        for (const stage of ['light', 'deep', 'rem', 'awake'] as const) {
            const ofStage = session.filter((segment) => segment.stage === stage);
            if (ofStage.length > 0) day[stage] = (day[stage] ?? 0) + unionMinutes(ofStage);
        }
        days.set(date, day);
    }
    return days;
}

function minutes(value: number): number {
    return Math.min(MINUTES_IN_DAY, Math.round(value));
}

/**
 * Um valor de FC fora de 20 a 250 é erro de leitura do sensor: fica de fora, e o resto do dia vai. Sem valor, NaN ou
 * infinito também caem fora da faixa.
 */
function beats(value: number | undefined): number | undefined {
    const rounded = Math.round(value ?? Number.NaN);
    return rounded >= MIN_HEART_RATE && rounded <= MAX_HEART_RATE ? rounded : undefined;
}

/** Soma um total do app de saúde; sem valor (vira NaN), NaN, infinito ou negativo fica de fora. */
function add(current: number | undefined, value: number | undefined): number | undefined {
    const amount = value ?? Number.NaN;
    if (!Number.isFinite(amount) || amount < 0) return current;
    return (current ?? 0) + amount;
}

type HeartRate = NonNullable<HealthDayInput['heartRate']>;

/** O dia de um instante; o padrão é o calendário do aparelho, e o teste passa outro fuso. */
export type DayOf = (instant: Date) => string;

/**
 * Os totais de cada dia da janela, só dos dias com alguma métrica e só com as métricas que vieram: dia sem dado não vai
 * (e não vira zero), e métrica ausente não apaga a guardada (DEV-0318).
 */
export function buildHealthDays(
    reading: HealthReading,
    dates: readonly string[],
    dayOf: DayOf = localDateKey,
): HealthDayInput[] {
    const window = new Set(dates);
    const days = new Map<string, HealthDayInput>();
    const entryFor = (date: string): HealthDayInput => {
        const found = days.get(date);
        if (found) return found;
        const created: HealthDayInput = { date };
        days.set(date, created);
        return created;
    };

    for (const entry of reading.daily) {
        if (!window.has(entry.date)) continue;
        const day = entryFor(entry.date);
        day.steps = add(day.steps, entry.steps);
        day.distanceMeters = add(day.distanceMeters, entry.distanceMeters);
        day.activeCalories = add(day.activeCalories, entry.activeCalories);
        const heartRate: HeartRate = {
            ...day.heartRate,
            ...definedOnly({
                average: beats(entry.heartRate?.average),
                minimum: beats(entry.heartRate?.minimum),
                maximum: beats(entry.heartRate?.maximum),
                resting: beats(entry.restingHeartRate),
            }),
        };
        if (Object.keys(heartRate).length > 0) day.heartRate = heartRate;
    }

    for (const [wakeDate, sleep] of sleepByDay(reading.sleep, dayOf)) {
        if (!window.has(wakeDate)) continue;
        entryFor(wakeDate).sleep = {
            totalMinutes: minutes(sleep.total),
            ...definedOnly({
                lightMinutes: sleep.light === undefined ? undefined : minutes(sleep.light),
                deepMinutes: sleep.deep === undefined ? undefined : minutes(sleep.deep),
                remMinutes: sleep.rem === undefined ? undefined : minutes(sleep.rem),
                awakeMinutes: sleep.awake === undefined ? undefined : minutes(sleep.awake),
            }),
        };
    }

    // A atividade vai para o dia em que começou. Só dia com atividade leva a lista: o HealthKit não diz se a leitura das
    // atividades foi negada, então a lista vazia afirmaria "nenhuma atividade" sem saber.
    const activities = new Map<string, Map<string, { seconds: number; sessions: number }>>();
    for (const workout of reading.workouts) {
        const date = dayOf(workout.start);
        if (!window.has(date)) continue; // atividade fora da janela
        const seconds = workout.seconds ?? (workout.end.getTime() - workout.start.getTime()) / 1000;
        const byType = activities.get(date) ?? new Map<string, { seconds: number; sessions: number }>();
        const type = normalizeActivityType(workout.type);
        const total = byType.get(type) ?? { seconds: 0, sessions: 0 };
        byType.set(type, { seconds: total.seconds + Math.max(0, seconds), sessions: total.sessions + 1 });
        activities.set(date, byType);
    }
    for (const [date, byType] of activities) {
        entryFor(date).activities = [...byType.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([type, total]) => ({
                type,
                minutes: minutes(total.seconds / 60),
                sessions: total.sessions,
            }));
    }

    return [...days.values()]
        .map(roundTotals)
        .filter((day) => Object.keys(day).length > 1)
        .sort((a, b) => a.date.localeCompare(b.date));
}

/** Arredonda os totais e tira as métricas que não vieram. */
function roundTotals(day: HealthDayInput): HealthDayInput {
    return definedOnly({
        ...day,
        steps: day.steps === undefined ? undefined : Math.min(MAX_STEPS, Math.round(day.steps)),
        distanceMeters: day.distanceMeters === undefined ? undefined : Math.round(day.distanceMeters),
        activeCalories: day.activeCalories === undefined ? undefined : Math.round(day.activeCalories),
    }) as HealthDayInput;
}

/** Tira as chaves sem valor: métrica ausente não vai no JSON (nunca `null`, nunca zero). */
function definedOnly<T extends object>(value: T): Partial<T> {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

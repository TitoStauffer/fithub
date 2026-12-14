import type { QueryStatisticsResponse } from '@kingstinct/react-native-healthkit';
import { Linking, Platform } from 'react-native';
import type { AggregateResult, RecordResult } from 'react-native-health-connect';

import {
    localDateKey,
    startOfLocalDay,
    type DailyEntry,
    type HealthReading,
    type SleepSegment,
    type SleepStage,
    type WorkoutSample,
} from './healthDays';

/**
 * Estado da conexão com o app de saúde do aparelho (DEV-0321):
 * - `connected`: o FitHub tem permissão para ler;
 * - `notConnected`: a permissão ainda não foi pedida (ou o aparelho não diz se foi negada);
 * - `denied`: a pessoa recusou o pedido; só os ajustes do aparelho mudam isso;
 * - `unavailable`: o aparelho não tem o app de saúde, ou o app roda sem os módulos nativos (Expo Go, Jest).
 */
export type HealthConnection = 'connected' | 'notConnected' | 'denied' | 'unavailable';

/**
 * A única porta do app para o módulo nativo de saúde: a tela fala com esta interface, e o teste a simula. Só leitura,
 * nunca escrita no app de saúde (FR-66).
 */
export interface HealthPlatform {
    /** O nome do app de saúde que a pessoa conhece: "Apple Saúde" ou "Health Connect". */
    readonly name: string;
    /**
     * Se o app de saúde conta que a leitura foi recusada. O Health Connect conta; o HealthKit não (privacidade da Apple),
     * e ali `connected` só quer dizer que o pedido já foi respondido.
     */
    readonly reportsDenial: boolean;
    /** O estado atual, sem pedir nada. Nunca rejeita: qualquer falha do módulo vira `unavailable`. */
    status(): Promise<HealthConnection>;
    /** Pede a permissão de leitura e devolve o estado depois da resposta da pessoa. */
    requestPermission(): Promise<Exclude<HealthConnection, 'notConnected'>>;
    /** Abre os ajustes onde a pessoa libera ou tira a permissão. */
    openSettings(): Promise<void>;
    /**
     * Lê do app de saúde o intervalo de `from` até `to` (DEV-0322): os totais por dia já agregados por ele (sem a
     * duplicidade entre o celular e o relógio), os trechos de sono e as atividades. Uma métrica sem permissão vem vazia;
     * a leitura só rejeita quando nenhuma métrica pôde ser lida.
     */
    read(range: { from: Date; to: Date }): Promise<HealthReading>;
}

/**
 * As métricas do E15 (PRD FR-66, ADR-019 item 3), em leitura: passos, distância, calorias ativas, sono, atividades e a
 * frequência cardíaca, com a de repouso. O `app.json` declara as mesmas permissões (teste da configuração do app).
 */
export const HEALTH_CONNECT_READ_RECORDS = [
    'Steps',
    'Distance',
    'ActiveCaloriesBurned',
    'SleepSession',
    'ExerciseSession',
    'HeartRate',
    'RestingHeartRate',
] as const;

/**
 * Os mesmos tipos no HealthKit, só em leitura (`toRead`), sem `toShare`. A distância no iPhone vem em dois tipos, a pé e
 * de bicicleta, que a sincronização soma (DEV-0322): a `Distance` do Health Connect já traz as duas.
 */
export const HEALTHKIT_READ_TYPES = [
    'HKQuantityTypeIdentifierStepCount',
    'HKQuantityTypeIdentifierDistanceWalkingRunning',
    'HKQuantityTypeIdentifierDistanceCycling',
    'HKQuantityTypeIdentifierActiveEnergyBurned',
    'HKCategoryTypeIdentifierSleepAnalysis',
    'HKWorkoutTypeIdentifier',
    'HKQuantityTypeIdentifierHeartRate',
    'HKQuantityTypeIdentifierRestingHeartRate',
] as const;

/**
 * Leitura tolerante por métrica: a métrica sem permissão (o Health Connect recusa com erro; o HealthKit devolve vazio)
 * não derruba as outras. Se nenhuma pôde ser lida, o módulo falhou e a leitura rejeita com o primeiro erro.
 */
function tolerantReads() {
    const errors: unknown[] = [];
    let total = 0;
    return {
        wrap: <T>(task: Promise<T[]>): Promise<T[]> => {
            total += 1;
            return task.catch((error: unknown) => {
                errors.push(error);
                return [];
            });
        },
        // Toda leitura embrulha todas as métricas: `total` nunca é zero na checagem.
        check: () => {
            if (errors.length === total) throw errors[0];
        },
    };
}

// Os módulos nativos são carregados só na hora do uso, por `require` dentro de uma função assíncrona: no Expo Go e no Jest
// eles não existem, o carregamento falha como promessa rejeitada, e a tela mostra "indisponível no aparelho" em vez de
// quebrar o app. (O `import()` dinâmico não serve: o Jest do projeto não o suporta.)

/** Apple Saúde (HealthKit), pelo `@kingstinct/react-native-healthkit`. */
export function appleHealthPlatform(
    openAppSettings: () => Promise<void> = () => Linking.openSettings(),
): HealthPlatform {
    const load = async (): Promise<typeof import('@kingstinct/react-native-healthkit')> =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- carregado só no uso (comentário acima)
        require('@kingstinct/react-native-healthkit');
    const read = { toRead: HEALTHKIT_READ_TYPES };
    // O HealthKit não conta se a leitura foi negada (privacidade da Apple): depois do pedido, ele só diz que não precisa
    // pedir de novo. Por isso, no iPhone, a tela mostra conectado depois do pedido e oferece os ajustes para mudar.
    const current = async (): Promise<HealthConnection> => {
        const healthKit = await load();
        if (!healthKit.isHealthDataAvailable()) return 'unavailable';
        const request = await healthKit.getRequestStatusForAuthorization(read);
        return request === healthKit.AuthorizationRequestStatus.unnecessary ? 'connected' : 'notConnected';
    };
    return {
        name: 'Apple Saúde',
        reportsDenial: false,
        status: () => current().catch(() => 'unavailable' as const),
        requestPermission: async () => {
            if ((await current()) === 'unavailable') return 'unavailable';
            await (await load()).requestAuthorization(read);
            return (await current()) === 'connected' ? 'connected' : 'denied';
        },
        openSettings: openAppSettings,
        read: async ({ from, to }) => {
            const healthKit = await load();
            const reads = tolerantReads();
            const filter = { date: { startDate: from, endDate: to } };
            // Um total por dia, com o dia começando à meia-noite do aparelho; dia sem amostra vem sem o valor.
            const daily = (
                query: Promise<readonly QueryStatisticsResponse[]>,
                pick: (statistics: QueryStatisticsResponse) => Omit<DailyEntry, 'date'> | undefined,
            ): Promise<DailyEntry[]> =>
                reads.wrap(
                    query.then((buckets) =>
                        buckets.flatMap((bucket) => {
                            const values = pick(bucket);
                            return values && bucket.startDate
                                ? [{ date: localDateKey(bucket.startDate), ...values }]
                                : [];
                        }),
                    ),
                );
            const anchor = startOfLocalDay(localDateKey(from));
            const sum = (
                identifier:
                    | 'HKQuantityTypeIdentifierStepCount'
                    | 'HKQuantityTypeIdentifierDistanceWalkingRunning'
                    | 'HKQuantityTypeIdentifierDistanceCycling'
                    | 'HKQuantityTypeIdentifierActiveEnergyBurned',
                unit: 'count' | 'm' | 'kcal',
                key: 'steps' | 'distanceMeters' | 'activeCalories',
            ) =>
                daily(
                    healthKit.queryStatisticsCollectionForQuantity(
                        identifier,
                        ['cumulativeSum'],
                        anchor,
                        { day: 1 },
                        { filter, unit },
                    ),
                    (statistics) =>
                        statistics.sumQuantity ? { [key]: statistics.sumQuantity.quantity } : undefined,
                );
            const [steps, walking, cycling, calories, heartRate, resting, sleep, workouts] =
                await Promise.all([
                    sum('HKQuantityTypeIdentifierStepCount', 'count', 'steps'),
                    sum('HKQuantityTypeIdentifierDistanceWalkingRunning', 'm', 'distanceMeters'),
                    sum('HKQuantityTypeIdentifierDistanceCycling', 'm', 'distanceMeters'),
                    sum('HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal', 'activeCalories'),
                    daily(
                        healthKit.queryStatisticsCollectionForQuantity(
                            'HKQuantityTypeIdentifierHeartRate',
                            ['discreteAverage', 'discreteMin', 'discreteMax'],
                            anchor,
                            { day: 1 },
                            { filter, unit: 'count/min' },
                        ),
                        (statistics) =>
                            statistics.averageQuantity
                                ? {
                                      heartRate: {
                                          average: statistics.averageQuantity.quantity,
                                          minimum: statistics.minimumQuantity?.quantity,
                                          maximum: statistics.maximumQuantity?.quantity,
                                      },
                                  }
                                : undefined,
                    ),
                    daily(
                        healthKit.queryStatisticsCollectionForQuantity(
                            'HKQuantityTypeIdentifierRestingHeartRate',
                            ['discreteAverage'],
                            anchor,
                            { day: 1 },
                            { filter, unit: 'count/min' },
                        ),
                        (statistics) =>
                            statistics.averageQuantity
                                ? { restingHeartRate: statistics.averageQuantity.quantity }
                                : undefined,
                    ),
                    reads.wrap(
                        healthKit
                            .queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
                                limit: 0,
                                filter,
                            })
                            .then((samples) =>
                                samples.flatMap((sample): SleepSegment[] => {
                                    const stage = HEALTHKIT_SLEEP_STAGES[sample.value as number];
                                    return stage
                                        ? [{ start: sample.startDate, end: sample.endDate, stage }]
                                        : [];
                                }),
                            ),
                    ),
                    reads.wrap(
                        healthKit.queryWorkoutSamples({ limit: 0, filter }).then((list) =>
                            list.map((workout): WorkoutSample => ({
                                start: workout.startDate,
                                end: workout.endDate,
                                type: healthKit.WorkoutActivityType[workout.workoutActivityType] ?? 'other',
                                seconds:
                                    workout.duration?.unit === 's' ? workout.duration.quantity : undefined,
                            })),
                        ),
                    ),
                ]);
            reads.check();
            return {
                daily: [...steps, ...walking, ...cycling, ...calories, ...heartRate, ...resting],
                sleep,
                workouts,
            };
        },
    };
}

/**
 * Os valores do sono no HealthKit (`CategoryValueSleepAnalysis`): "na cama" (0) não é sono e fica de fora; o "dormindo"
 * sem estágio (1) conta no total; "núcleo" (3) é o sono leve.
 */
const HEALTHKIT_SLEEP_STAGES: Record<number, SleepStage | undefined> = {
    1: 'asleep',
    2: 'awake',
    3: 'light',
    4: 'deep',
    5: 'rem',
};

/** Os estágios do Health Connect (`SleepStageType`): "fora da cama" (3) fica de fora; o desconhecido conta como sono. */
const HEALTH_CONNECT_SLEEP_STAGES: Record<number, SleepStage | undefined> = {
    0: 'asleep',
    1: 'awake',
    2: 'asleep',
    4: 'light',
    5: 'deep',
    6: 'rem',
};

/** Health Connect, pelo `react-native-health-connect`. */
export function healthConnectPlatform(): HealthPlatform {
    const load = async (): Promise<typeof import('react-native-health-connect')> =>
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- carregado só no uso (comentário acima)
        require('react-native-health-connect');
    const permissions = HEALTH_CONNECT_READ_RECORDS.map((recordType) => ({
        accessType: 'read' as const,
        recordType,
    }));
    const anyReadGranted = (granted: readonly { accessType: string; recordType?: string }[]) =>
        granted.some(
            (permission) =>
                permission.accessType === 'read' &&
                (HEALTH_CONNECT_READ_RECORDS as readonly string[]).includes(permission.recordType ?? ''),
        );
    // Sem o Health Connect instalado, ou numa versão que pede atualização, o aparelho não tem o que ler.
    const ready = async () => {
        const healthConnect = await load();
        const sdk = await healthConnect.getSdkStatus();
        if (sdk !== healthConnect.SdkAvailabilityStatus.SDK_AVAILABLE) return undefined;
        return (await healthConnect.initialize()) ? healthConnect : undefined;
    };
    return {
        name: 'Health Connect',
        reportsDenial: true,
        status: async () => {
            try {
                const healthConnect = await ready();
                if (!healthConnect) return 'unavailable';
                return anyReadGranted(await healthConnect.getGrantedPermissions())
                    ? 'connected'
                    : 'notConnected';
            } catch {
                return 'unavailable';
            }
        },
        requestPermission: async () => {
            const healthConnect = await ready();
            if (healthConnect === undefined) return 'unavailable';
            // Depois de duas recusas, o Android nem mostra o pedido e devolve a lista vazia: fica negado.
            return anyReadGranted(await healthConnect.requestPermission(permissions))
                ? 'connected'
                : 'denied';
        },
        openSettings: async () => (await load()).openHealthConnectSettings(),
        read: async ({ from, to }) => {
            const healthConnect = await ready();
            if (healthConnect === undefined) throw new Error('O Health Connect não está disponível.');
            const reads = tolerantReads();
            const timeRangeFilter = {
                operator: 'between' as const,
                startTime: from.toISOString(),
                endTime: to.toISOString(),
            };
            // Um total por dia do calendário do aparelho (o Health Connect agrupa pela hora local); o dia sem nenhuma
            // origem de dado não tem o valor, mesmo que o total venha zero.
            const daily = <
                T extends 'Steps' | 'Distance' | 'ActiveCaloriesBurned' | 'HeartRate' | 'RestingHeartRate',
            >(
                recordType: T,
                pick: (result: AggregateResult<T>) => Omit<DailyEntry, 'date'>,
            ): Promise<DailyEntry[]> =>
                reads.wrap(
                    healthConnect
                        .aggregateGroupByPeriod({
                            recordType,
                            timeRangeFilter,
                            timeRangeSlicer: { period: 'DAYS', length: 1 },
                        })
                        .then((groups) =>
                            groups.flatMap((group) =>
                                (group.result.dataOrigins ?? []).length > 0
                                    ? [{ date: group.startTime.slice(0, 10), ...pick(group.result) }]
                                    : [],
                            ),
                        ),
                );
            // As leituras de registros vêm em páginas.
            const all = async <T extends 'SleepSession' | 'ExerciseSession'>(recordType: T) => {
                const records: RecordResult<T>[] = [];
                let pageToken: string | undefined;
                do {
                    const page = await healthConnect.readRecords(recordType, { timeRangeFilter, pageToken });
                    records.push(...page.records);
                    pageToken = page.pageToken || undefined;
                } while (pageToken);
                return records;
            };
            const exerciseName = (code: number) =>
                Object.entries(healthConnect.ExerciseType).find(([, value]) => value === code)?.[0] ??
                'other';
            const [steps, distance, calories, heartRate, resting, sleep, workouts] = await Promise.all([
                daily('Steps', (result) => ({ steps: result.COUNT_TOTAL })),
                daily('Distance', (result) => ({ distanceMeters: result.DISTANCE?.inMeters })),
                daily('ActiveCaloriesBurned', (result) => ({
                    activeCalories: result.ACTIVE_CALORIES_TOTAL?.inKilocalories,
                })),
                daily('HeartRate', (result) => ({
                    heartRate: { average: result.BPM_AVG, minimum: result.BPM_MIN, maximum: result.BPM_MAX },
                })),
                daily('RestingHeartRate', (result) => ({ restingHeartRate: result.BPM_AVG })),
                reads.wrap(
                    all('SleepSession').then((sessions) =>
                        sessions.flatMap((session): SleepSegment[] =>
                            session.stages && session.stages.length > 0
                                ? session.stages.flatMap((stage): SleepSegment[] => {
                                      const kind = HEALTH_CONNECT_SLEEP_STAGES[stage.stage];
                                      return kind
                                          ? [
                                                {
                                                    start: new Date(stage.startTime),
                                                    end: new Date(stage.endTime),
                                                    stage: kind,
                                                },
                                            ]
                                          : [];
                                  })
                                : // Sessão sem estágios: o aparelho só registrou o sono inteiro.
                                  [
                                      {
                                          start: new Date(session.startTime),
                                          end: new Date(session.endTime),
                                          stage: 'asleep',
                                      },
                                  ],
                        ),
                    ),
                ),
                reads.wrap(
                    all('ExerciseSession').then((sessions) =>
                        sessions.map((session): WorkoutSample => ({
                            start: new Date(session.startTime),
                            end: new Date(session.endTime),
                            type: exerciseName(session.exerciseType),
                        })),
                    ),
                ),
            ]);
            reads.check();
            return { daily: [...steps, ...distance, ...calories, ...heartRate, ...resting], sleep, workouts };
        },
    };
}

/** Plataforma sem app de saúde (web): sempre indisponível. */
const unavailablePlatform: HealthPlatform = {
    name: 'app de saúde',
    reportsDenial: true,
    status: async () => 'unavailable',
    requestPermission: async () => 'unavailable',
    openSettings: () => Linking.openSettings(),
    read: async () => {
        throw new Error('Este aparelho não tem app de saúde.');
    },
};

/** O app de saúde do aparelho em que o app roda. */
export function nativeHealthPlatform(os: string = Platform.OS): HealthPlatform {
    if (os === 'ios') return appleHealthPlatform();
    if (os === 'android') return healthConnectPlatform();
    return unavailablePlatform;
}

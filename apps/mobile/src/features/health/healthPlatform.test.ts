import {
    appleHealthPlatform,
    healthConnectPlatform,
    HEALTH_CONNECT_READ_RECORDS,
    HEALTHKIT_READ_TYPES,
} from './healthPlatform';

// Os módulos nativos simulados: a camada traduz as respostas deles nos estados da tela (DEV-0321).
const mockHealthConnect = {
    SdkAvailabilityStatus: {
        SDK_UNAVAILABLE: 1,
        SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
        SDK_AVAILABLE: 3,
    },
    getSdkStatus: jest.fn(),
    initialize: jest.fn(),
    getGrantedPermissions: jest.fn(),
    requestPermission: jest.fn(),
    openHealthConnectSettings: jest.fn(),
    ExerciseType: { OTHER_WORKOUT: 0, RUNNING: 56, STRENGTH_TRAINING: 70 },
    aggregateGroupByPeriod: jest.fn(),
    readRecords: jest.fn(),
};
jest.mock('react-native-health-connect', () => mockHealthConnect);

const mockHealthKit = {
    AuthorizationRequestStatus: { unknown: 0, shouldRequest: 1, unnecessary: 2 },
    isHealthDataAvailable: jest.fn(),
    getRequestStatusForAuthorization: jest.fn(),
    requestAuthorization: jest.fn(),
    // O enum numérico do TypeScript, com o nome pelo número, como o módulo o exporta.
    WorkoutActivityType: { 37: 'running', 50: 'traditionalStrengthTraining', running: 37 } as Record<
        number | string,
        string | number
    >,
    queryStatisticsCollectionForQuantity: jest.fn(),
    queryCategorySamples: jest.fn(),
    queryWorkoutSamples: jest.fn(),
};
jest.mock('@kingstinct/react-native-healthkit', () => mockHealthKit);

const READ = (recordType: string) => ({ accessType: 'read', recordType });

describe('Health Connect', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHealthConnect.getSdkStatus.mockResolvedValue(3);
        mockHealthConnect.initialize.mockResolvedValue(true);
        mockHealthConnect.getGrantedPermissions.mockResolvedValue([]);
        mockHealthConnect.requestPermission.mockResolvedValue([]);
    });

    it('sem leitura liberada, está não conectado; com uma leitura das métricas, conectado', async () => {
        const platform = healthConnectPlatform();
        await expect(platform.status()).resolves.toBe('notConnected');

        mockHealthConnect.getGrantedPermissions.mockResolvedValue([READ('HeartRate')]);
        await expect(platform.status()).resolves.toBe('connected');
    });

    it('uma permissão de escrita, ou de outra métrica, não conta como conectado', async () => {
        mockHealthConnect.getGrantedPermissions.mockResolvedValue([
            { accessType: 'write', recordType: 'Steps' },
            READ('Weight'),
        ]);

        await expect(healthConnectPlatform().status()).resolves.toBe('notConnected');
    });

    it.each([1, 2])(
        'sem o Health Connect pronto (estado %i do SDK), está indisponível e não pede nada',
        async (sdk) => {
            mockHealthConnect.getSdkStatus.mockResolvedValue(sdk);
            const platform = healthConnectPlatform();

            await expect(platform.status()).resolves.toBe('unavailable');
            await expect(platform.requestPermission()).resolves.toBe('unavailable');
            expect(mockHealthConnect.requestPermission).not.toHaveBeenCalled();
        },
    );

    it('se o Health Connect não inicia, está indisponível e não pede nada', async () => {
        mockHealthConnect.initialize.mockResolvedValue(false);
        const platform = healthConnectPlatform();

        await expect(platform.status()).resolves.toBe('unavailable');
        await expect(platform.requestPermission()).resolves.toBe('unavailable');
        expect(mockHealthConnect.requestPermission).not.toHaveBeenCalled();
    });

    it('uma falha do módulo na leitura do estado vira indisponível', async () => {
        mockHealthConnect.getGrantedPermissions.mockRejectedValue(new Error('SecurityException'));

        await expect(healthConnectPlatform().status()).resolves.toBe('unavailable');
    });

    it('pede só a leitura de cada métrica do E15', async () => {
        await healthConnectPlatform().requestPermission();

        expect(mockHealthConnect.requestPermission).toHaveBeenCalledWith(
            HEALTH_CONNECT_READ_RECORDS.map((recordType) => READ(recordType)),
        );
    });

    it('a resposta ao pedido sem nenhuma leitura é negado; com alguma, conectado', async () => {
        const platform = healthConnectPlatform();
        await expect(platform.requestPermission()).resolves.toBe('denied');

        mockHealthConnect.requestPermission.mockResolvedValue([READ('Steps')]);
        await expect(platform.requestPermission()).resolves.toBe('connected');
    });

    it('os ajustes abrem o Health Connect', async () => {
        await healthConnectPlatform().openSettings();

        expect(mockHealthConnect.openHealthConnectSettings).toHaveBeenCalledTimes(1);
    });
});

describe('Apple Saúde', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockHealthKit.isHealthDataAvailable.mockReturnValue(true);
        mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(1);
        mockHealthKit.requestAuthorization.mockResolvedValue(true);
    });

    it('antes do pedido, está não conectado; depois dele, conectado', async () => {
        const platform = appleHealthPlatform();
        await expect(platform.status()).resolves.toBe('notConnected');

        mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(2);
        await expect(platform.status()).resolves.toBe('connected');
    });

    it('sem o HealthKit no aparelho, está indisponível e não pede nada', async () => {
        mockHealthKit.isHealthDataAvailable.mockReturnValue(false);
        const platform = appleHealthPlatform();

        await expect(platform.status()).resolves.toBe('unavailable');
        await expect(platform.requestPermission()).resolves.toBe('unavailable');
        expect(mockHealthKit.requestAuthorization).not.toHaveBeenCalled();
    });

    it('uma falha do módulo na leitura do estado vira indisponível', async () => {
        mockHealthKit.getRequestStatusForAuthorization.mockRejectedValue(new Error('nitro'));

        await expect(appleHealthPlatform().status()).resolves.toBe('unavailable');
    });

    it('pede só a leitura (sem escrita) e, respondido o pedido, fica conectado', async () => {
        mockHealthKit.requestAuthorization.mockImplementation(async () => {
            mockHealthKit.getRequestStatusForAuthorization.mockResolvedValue(2);
            return true;
        });

        await expect(appleHealthPlatform().requestPermission()).resolves.toBe('connected');
        expect(mockHealthKit.requestAuthorization).toHaveBeenCalledWith({ toRead: HEALTHKIT_READ_TYPES });
    });

    it('se o pedido não foi respondido, fica negado', async () => {
        await expect(appleHealthPlatform().requestPermission()).resolves.toBe('denied');
    });

    it('não conta a recusa: a tela não afirma permissão no iPhone', () => {
        expect(appleHealthPlatform().reportsDenial).toBe(false);
        expect(healthConnectPlatform().reportsDenial).toBe(true);
    });

    it('os ajustes abrem os do app', async () => {
        const openAppSettings = jest.fn(async () => undefined);

        await appleHealthPlatform(openAppSettings).openSettings();

        expect(openAppSettings).toHaveBeenCalledTimes(1);
    });
});

// DEV-0322: a leitura de um intervalo. O app de saúde agrega cada dia (sem a duplicidade do celular com o relógio), e a
// camada traduz a resposta dele em totais, trechos de sono e atividades.
const FROM = new Date(2026, 11, 6);
const TO = new Date(2026, 11, 13, 10, 0);

describe('Health Connect: leitura', () => {
    type Group = { startTime: string; endTime: string; result: Record<string, unknown> };
    const group = (
        day: string,
        result: Record<string, unknown>,
        origins = ['com.google.android.apps.fitness'],
    ) => ({
        startTime: `${day}T00:00`,
        endTime: `${day}T23:59:59.999`,
        result: { dataOrigins: origins, ...result },
    });
    const aggregates: Record<string, Group[] | Error> = {};

    beforeEach(() => {
        jest.clearAllMocks();
        mockHealthConnect.getSdkStatus.mockResolvedValue(3);
        mockHealthConnect.initialize.mockResolvedValue(true);
        for (const key of Object.keys(aggregates)) delete aggregates[key];
        mockHealthConnect.aggregateGroupByPeriod.mockImplementation(
            async ({ recordType }: { recordType: string }) => {
                const found = aggregates[recordType] ?? [];
                if (found instanceof Error) throw found;
                return found;
            },
        );
        mockHealthConnect.readRecords.mockResolvedValue({ records: [] });
    });

    it('lê os totais por dia do calendário do aparelho, e o dia sem origem de dado fica sem o valor', async () => {
        aggregates.Steps = [
            group('2026-12-12', { COUNT_TOTAL: 8000 }),
            group('2026-12-13', { COUNT_TOTAL: 0 }, []),
            // Sem a lista de origens: também fica sem o valor, e não derruba os outros dias.
            {
                startTime: '2026-12-11T00:00',
                endTime: '2026-12-11T23:59:59.999',
                result: { COUNT_TOTAL: 10 },
            },
        ];
        aggregates.Distance = [group('2026-12-12', { DISTANCE: { inMeters: 5200 } })];
        aggregates.ActiveCaloriesBurned = [
            group('2026-12-12', { ACTIVE_CALORIES_TOTAL: { inKilocalories: 310 } }),
        ];
        aggregates.HeartRate = [group('2026-12-12', { BPM_AVG: 72, BPM_MIN: 50, BPM_MAX: 160 })];
        aggregates.RestingHeartRate = [group('2026-12-12', { BPM_AVG: 58 })];

        const reading = await healthConnectPlatform().read({ from: FROM, to: TO });

        expect(reading.daily).toEqual([
            { date: '2026-12-12', steps: 8000 },
            { date: '2026-12-12', distanceMeters: 5200 },
            { date: '2026-12-12', activeCalories: 310 },
            { date: '2026-12-12', heartRate: { average: 72, minimum: 50, maximum: 160 } },
            { date: '2026-12-12', restingHeartRate: 58 },
        ]);
        expect(mockHealthConnect.aggregateGroupByPeriod).toHaveBeenCalledWith({
            recordType: 'Steps',
            timeRangeFilter: {
                operator: 'between',
                startTime: FROM.toISOString(),
                endTime: TO.toISOString(),
            },
            timeRangeSlicer: { period: 'DAYS', length: 1 },
        });
    });

    it('traduz os estágios do sono, sem o "fora da cama", e a sessão sem estágios (ou com a lista vazia) é sono inteiro', async () => {
        mockHealthConnect.readRecords.mockImplementation(async (recordType: string) =>
            recordType === 'SleepSession'
                ? {
                      records: [
                          {
                              startTime: '2026-12-12T02:00:00Z',
                              endTime: '2026-12-12T10:00:00Z',
                              stages: [
                                  {
                                      startTime: '2026-12-12T02:00:00Z',
                                      endTime: '2026-12-12T04:00:00Z',
                                      stage: 4,
                                  },
                                  {
                                      startTime: '2026-12-12T04:00:00Z',
                                      endTime: '2026-12-12T05:00:00Z',
                                      stage: 5,
                                  },
                                  {
                                      startTime: '2026-12-12T05:00:00Z',
                                      endTime: '2026-12-12T06:00:00Z',
                                      stage: 6,
                                  },
                                  {
                                      startTime: '2026-12-12T06:00:00Z',
                                      endTime: '2026-12-12T06:10:00Z',
                                      stage: 1,
                                  },
                                  {
                                      startTime: '2026-12-12T06:10:00Z',
                                      endTime: '2026-12-12T06:20:00Z',
                                      stage: 3,
                                  },
                              ],
                          },
                          { startTime: '2026-12-12T17:00:00Z', endTime: '2026-12-12T17:30:00Z' },
                          { startTime: '2026-12-12T20:00:00Z', endTime: '2026-12-12T20:20:00Z', stages: [] },
                      ],
                  }
                : { records: [] },
        );

        const { sleep } = await healthConnectPlatform().read({ from: FROM, to: TO });

        expect(sleep.map((segment) => segment.stage)).toEqual([
            'light',
            'deep',
            'rem',
            'awake',
            'asleep',
            'asleep',
        ]);
        expect(sleep[4]).toEqual({
            start: new Date('2026-12-12T17:00:00Z'),
            end: new Date('2026-12-12T17:30:00Z'),
            stage: 'asleep',
        });
        expect(sleep[5]).toEqual({
            start: new Date('2026-12-12T20:00:00Z'),
            end: new Date('2026-12-12T20:20:00Z'),
            stage: 'asleep',
        });
    });

    it('as atividades vêm com o nome do tipo, de todas as páginas', async () => {
        mockHealthConnect.readRecords.mockImplementation(
            async (recordType: string, { pageToken }: { pageToken?: string }) => {
                if (recordType !== 'ExerciseSession') return { records: [] };
                return pageToken === 'p2'
                    ? {
                          records: [
                              {
                                  startTime: '2026-12-12T20:00:00Z',
                                  endTime: '2026-12-12T21:00:00Z',
                                  exerciseType: 70,
                              },
                          ],
                      }
                    : {
                          records: [
                              {
                                  startTime: '2026-12-12T09:00:00Z',
                                  endTime: '2026-12-12T09:30:00Z',
                                  exerciseType: 56,
                              },
                              {
                                  startTime: '2026-12-12T10:00:00Z',
                                  endTime: '2026-12-12T10:30:00Z',
                                  exerciseType: 999,
                              },
                          ],
                          pageToken: 'p2',
                      };
            },
        );

        const { workouts } = await healthConnectPlatform().read({ from: FROM, to: TO });

        expect(workouts.map((workout) => workout.type)).toEqual(['RUNNING', 'other', 'STRENGTH_TRAINING']);
        expect(workouts[0]).toEqual({
            start: new Date('2026-12-12T09:00:00Z'),
            end: new Date('2026-12-12T09:30:00Z'),
            type: 'RUNNING',
        });
    });

    it('a métrica sem permissão vem vazia e não derruba as outras', async () => {
        aggregates.Steps = [group('2026-12-12', { COUNT_TOTAL: 8000 })];
        aggregates.HeartRate = new Error('SecurityException');

        const reading = await healthConnectPlatform().read({ from: FROM, to: TO });

        expect(reading.daily).toEqual([{ date: '2026-12-12', steps: 8000 }]);
    });

    it('se nenhuma métrica pôde ser lida, a leitura falha', async () => {
        mockHealthConnect.aggregateGroupByPeriod.mockRejectedValue(new Error('SecurityException'));
        mockHealthConnect.readRecords.mockRejectedValue(new Error('SecurityException'));

        await expect(healthConnectPlatform().read({ from: FROM, to: TO })).rejects.toThrow(
            'SecurityException',
        );
    });

    it('sem o Health Connect pronto, a leitura falha', async () => {
        mockHealthConnect.getSdkStatus.mockResolvedValue(1);

        await expect(healthConnectPlatform().read({ from: FROM, to: TO })).rejects.toThrow();
        expect(mockHealthConnect.aggregateGroupByPeriod).not.toHaveBeenCalled();
    });
});

describe('Apple Saúde: leitura', () => {
    type Bucket = { startDate?: Date; sumQuantity?: object; averageQuantity?: object };
    const quantity = (value: number, unit: string) => ({ quantity: value, unit });
    const statistics: Record<string, Bucket[]> = {};

    beforeEach(() => {
        jest.clearAllMocks();
        for (const key of Object.keys(statistics)) delete statistics[key];
        mockHealthKit.queryStatisticsCollectionForQuantity.mockImplementation(
            async (identifier: string) => statistics[identifier] ?? [],
        );
        mockHealthKit.queryCategorySamples.mockResolvedValue([]);
        mockHealthKit.queryWorkoutSamples.mockResolvedValue([]);
    });

    it('lê os totais por dia, começando à meia-noite do aparelho, com a distância a pé e de bicicleta', async () => {
        const day = new Date(2026, 11, 12);
        statistics.HKQuantityTypeIdentifierStepCount = [
            { startDate: day, sumQuantity: quantity(8000, 'count') },
            { startDate: new Date(2026, 11, 13) },
            // Sem o dia: fica de fora, e não derruba os outros dias.
            { sumQuantity: quantity(300, 'count') },
        ];
        statistics.HKQuantityTypeIdentifierDistanceWalkingRunning = [
            { startDate: day, sumQuantity: quantity(4200, 'm') },
        ];
        statistics.HKQuantityTypeIdentifierDistanceCycling = [
            { startDate: day, sumQuantity: quantity(15000, 'm') },
        ];
        statistics.HKQuantityTypeIdentifierHeartRate = [
            {
                startDate: day,
                averageQuantity: quantity(72, 'count/min'),
                minimumQuantity: quantity(50, 'count/min'),
                maximumQuantity: quantity(160, 'count/min'),
            } as Bucket,
        ];
        statistics.HKQuantityTypeIdentifierRestingHeartRate = [
            { startDate: day, averageQuantity: quantity(58, 'count/min') },
        ];

        const reading = await appleHealthPlatform().read({ from: FROM, to: TO });

        expect(reading.daily).toEqual([
            { date: '2026-12-12', steps: 8000 },
            { date: '2026-12-12', distanceMeters: 4200 },
            { date: '2026-12-12', distanceMeters: 15000 },
            { date: '2026-12-12', heartRate: { average: 72, minimum: 50, maximum: 160 } },
            { date: '2026-12-12', restingHeartRate: 58 },
        ]);
        expect(mockHealthKit.queryStatisticsCollectionForQuantity).toHaveBeenCalledWith(
            'HKQuantityTypeIdentifierDistanceCycling',
            ['cumulativeSum'],
            new Date(2026, 11, 6),
            { day: 1 },
            { filter: { date: { startDate: FROM, endDate: TO } }, unit: 'm' },
        );
    });

    it('traduz o sono sem o "na cama", e as atividades com o nome do tipo e a duração ativa', async () => {
        const start = new Date('2026-12-12T02:00:00Z');
        const end = new Date('2026-12-12T03:00:00Z');
        mockHealthKit.queryCategorySamples.mockResolvedValue([
            { startDate: start, endDate: end, value: 0 },
            { startDate: start, endDate: end, value: 1 },
            { startDate: start, endDate: end, value: 2 },
            { startDate: start, endDate: end, value: 3 },
            { startDate: start, endDate: end, value: 4 },
            { startDate: start, endDate: end, value: 5 },
        ]);
        mockHealthKit.queryWorkoutSamples.mockResolvedValue([
            { startDate: start, endDate: end, workoutActivityType: 50, duration: quantity(2400, 's') },
            { startDate: start, endDate: end, workoutActivityType: 3000 },
            // Duração em outra unidade não passa por segundos: a soma usa o início e o fim.
            { startDate: start, endDate: end, workoutActivityType: 37, duration: quantity(40, 'min') },
        ]);

        const { sleep, workouts } = await appleHealthPlatform().read({ from: FROM, to: TO });

        expect(sleep.map((segment) => segment.stage)).toEqual(['asleep', 'awake', 'light', 'deep', 'rem']);
        expect(workouts).toEqual([
            { start, end, type: 'traditionalStrengthTraining', seconds: 2400 },
            { start, end, type: 'other', seconds: undefined },
            { start, end, type: 'running', seconds: undefined },
        ]);
    });

    it('se nenhuma métrica pôde ser lida, a leitura falha', async () => {
        mockHealthKit.queryStatisticsCollectionForQuantity.mockRejectedValue(new Error('nitro'));
        mockHealthKit.queryCategorySamples.mockRejectedValue(new Error('nitro'));
        mockHealthKit.queryWorkoutSamples.mockRejectedValue(new Error('nitro'));

        await expect(appleHealthPlatform().read({ from: FROM, to: TO })).rejects.toThrow('nitro');
    });
});

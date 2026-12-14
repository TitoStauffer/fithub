import {
    batches,
    buildHealthDays,
    localDateKey,
    MAX_DAYS_PER_BATCH,
    normalizeActivityType,
    syncWindowDays,
    windowDates,
    type HealthReading,
    type SleepSegment,
} from './healthDays';

const EMPTY: HealthReading = { daily: [], sleep: [], workouts: [] };

/** Um instante no relógio do aparelho: dezembro de 2026, dia, hora e minuto. */
function at(day: number, hour: number, minute = 0): Date {
    return new Date(2026, 11, day, hour, minute);
}

function segment(stage: SleepSegment['stage'], start: Date, end: Date): SleepSegment {
    return { start, end, stage };
}

/**
 * O dia de um instante num fuso. O Jest não deixa trocar o fuso do processo no meio do teste, então o teste passa o dia
 * pelo fuso escolhido, e o padrão (`localDateKey`) é conferido contra o fuso em que o teste roda.
 */
function dayIn(timeZone: string) {
    const format = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    return (instant: Date) => format.format(instant);
}

describe('soma por dia', () => {
    const DAYS = ['2026-12-09', '2026-12-10', '2026-12-11'];

    it('o sono que atravessa a meia-noite vai inteiro para o dia em que a pessoa acorda, com cada estágio', () => {
        const sleep = [
            segment('light', at(9, 23), at(10, 1)),
            segment('deep', at(10, 1), at(10, 3)),
            segment('rem', at(10, 3), at(10, 4)),
            segment('awake', at(10, 4), at(10, 4, 10)),
            segment('light', at(10, 4, 10), at(10, 7)),
        ];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([
            {
                date: '2026-12-10',
                sleep: {
                    totalMinutes: 470,
                    lightMinutes: 290,
                    deepMinutes: 120,
                    remMinutes: 60,
                    awakeMinutes: 10,
                },
            },
        ]);
    });

    // Uma pausa curta sem registro (levantar de madrugada) não parte a noite: o trecho de antes da meia-noite vai junto.
    it('trechos com até 1 h de intervalo são a mesma noite, mesmo com a meia-noite no meio', () => {
        const sleep = [
            segment('asleep', at(9, 22), at(9, 23, 50)),
            segment('asleep', at(10, 0, 30), at(10, 6)),
        ];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([
            { date: '2026-12-10', sleep: { totalMinutes: 440 } },
        ]);
    });

    it('o cochilo da tarde é outra sessão, somada ao dia em que termina', () => {
        const sleep = [
            segment('asleep', at(9, 23), at(10, 7)),
            segment('asleep', at(10, 14), at(10, 14, 40)),
        ];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([
            { date: '2026-12-10', sleep: { totalMinutes: 520 } },
        ]);
    });

    it('o relógio e o celular registrando a mesma noite não contam o sono duas vezes', () => {
        const sleep = [segment('asleep', at(9, 23), at(10, 7)), segment('light', at(9, 23, 30), at(10, 6))];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([
            { date: '2026-12-10', sleep: { totalMinutes: 480, lightMinutes: 390 } },
        ]);
    });

    // Trecho com o fim antes do início é erro do app de saúde: um total negativo faria o servidor recusar o lote inteiro.
    it('trecho de sono com o fim antes do início fica de fora, e o resto da noite vai', () => {
        const sleep = [
            segment('asleep', at(9, 23), at(10, 7)),
            segment('asleep', at(10, 7, 30), at(10, 6, 30)),
            segment('asleep', at(11, 14), at(11, 13)),
        ];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([
            { date: '2026-12-10', sleep: { totalMinutes: 480 } },
        ]);
    });

    it('só "acordado", sem sono, não vira um dia de sono', () => {
        const sleep = [segment('awake', at(10, 3), at(10, 3, 30))];

        expect(buildHealthDays({ ...EMPTY, sleep }, DAYS)).toEqual([]);
    });

    it('dia sem dado não vai, e métrica que não veio não vira zero', () => {
        const reading: HealthReading = {
            ...EMPTY,
            daily: [
                { date: '2026-12-09', steps: 8000.4 },
                { date: '2026-12-11', activeCalories: 312.6 },
            ],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([
            { date: '2026-12-09', steps: 8000 },
            { date: '2026-12-11', activeCalories: 313 },
        ]);
    });

    it('um total negativo do app de saúde fica de fora, e o resto do dia vai', () => {
        const reading: HealthReading = {
            ...EMPTY,
            daily: [{ date: '2026-12-10', steps: 5000, activeCalories: -20, distanceMeters: Number.NaN }],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([{ date: '2026-12-10', steps: 5000 }]);
    });

    it('a distância a pé e a de bicicleta do mesmo dia se somam', () => {
        const reading: HealthReading = {
            ...EMPTY,
            daily: [
                { date: '2026-12-10', distanceMeters: 4200.2 },
                { date: '2026-12-10', distanceMeters: 15000.4 },
            ],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([{ date: '2026-12-10', distanceMeters: 19201 }]);
    });

    it('a frequência cardíaca junta a média, a mínima, a máxima e a de repouso, e descarta leitura fora de 20 a 250', () => {
        const reading: HealthReading = {
            ...EMPTY,
            daily: [
                { date: '2026-12-10', heartRate: { average: 72.4, minimum: 12, maximum: 168.6 } },
                { date: '2026-12-10', restingHeartRate: 58.2 },
                { date: '2026-12-11', heartRate: { average: 260 } },
            ],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([
            { date: '2026-12-10', heartRate: { average: 72, maximum: 169, resting: 58 } },
        ]);
    });

    it('cada valor sai dentro das regras do servidor: passos até 200 mil, minutos até 24 h', () => {
        const reading: HealthReading = {
            daily: [{ date: '2026-12-10', steps: 250_000 }],
            sleep: [segment('asleep', at(9, 0), at(10, 6))],
            workouts: [{ start: at(10, 8), end: at(10, 9), type: 'walking', seconds: 30 * 60 * 60 }],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([
            {
                date: '2026-12-10',
                steps: 200_000,
                sleep: { totalMinutes: 1440 },
                activities: [{ type: 'walking', minutes: 1440, sessions: 1 }],
            },
        ]);
    });

    it('as atividades somam os minutos e as sessões por tipo, no dia em que começaram', () => {
        const reading: HealthReading = {
            ...EMPTY,
            workouts: [
                { start: at(10, 6), end: at(10, 6, 40), type: 'running' },
                { start: at(10, 18), end: at(10, 19), type: 'RUNNING', seconds: 50 * 60 },
                { start: at(10, 23, 30), end: at(11, 0, 30), type: 'traditionalStrengthTraining' },
            ],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([
            {
                date: '2026-12-10',
                activities: [
                    { type: 'running', minutes: 90, sessions: 2 },
                    { type: 'traditional_strength_training', minutes: 60, sessions: 1 },
                ],
            },
        ]);
    });

    it('atividade com o fim antes do início conta a sessão com 0 minuto, nunca negativo', () => {
        const reading: HealthReading = {
            ...EMPTY,
            workouts: [{ start: at(10, 7), end: at(10, 6, 30), type: 'running' }],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([
            { date: '2026-12-10', activities: [{ type: 'running', minutes: 0, sessions: 1 }] },
        ]);
    });

    it('só devolve os dias da janela', () => {
        const reading: HealthReading = {
            daily: [
                { date: '2026-12-08', steps: 100 },
                { date: '2026-12-12', steps: 100 },
            ],
            sleep: [segment('asleep', at(7, 23), at(8, 7))],
            workouts: [{ start: at(8, 7), end: at(8, 8), type: 'walking' }],
        };

        expect(buildHealthDays(reading, DAYS)).toEqual([]);
    });

    it('o dia é o do fuso do aparelho: o mesmo instante cai em dias diferentes', () => {
        const reading: HealthReading = {
            ...EMPTY,
            workouts: [
                {
                    start: new Date('2026-12-10T02:30:00Z'),
                    end: new Date('2026-12-10T03:00:00Z'),
                    type: 'walking',
                },
            ],
        };

        expect(buildHealthDays(reading, DAYS, dayIn('America/Sao_Paulo')).map((day) => day.date)).toEqual([
            '2026-12-09',
        ]);
        expect(buildHealthDays(reading, DAYS, dayIn('Asia/Tokyo')).map((day) => day.date)).toEqual([
            '2026-12-10',
        ]);
    });

    it('a noite vai para o dia em que a pessoa acorda no fuso do aparelho', () => {
        // Das 14h às 22h UTC do dia 10: em Tóquio (UTC+9), das 23h às 7h, acordando no dia 11; em São Paulo (UTC-3),
        // das 11h às 19h do dia 10.
        const sleep = [segment('asleep', new Date('2026-12-10T14:00:00Z'), new Date('2026-12-10T22:00:00Z'))];
        const reading = { ...EMPTY, sleep };

        expect(buildHealthDays(reading, DAYS, dayIn('Asia/Tokyo'))).toEqual([
            { date: '2026-12-11', sleep: { totalMinutes: 480 } },
        ]);
        expect(buildHealthDays(reading, DAYS, dayIn('America/Sao_Paulo'))).toEqual([
            { date: '2026-12-10', sleep: { totalMinutes: 480 } },
        ]);
    });

    it('o padrão é o calendário do aparelho, no fuso em que o app roda', () => {
        const deviceDay = dayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);

        for (const iso of ['2026-12-10T02:30:00Z', '2026-12-10T14:00:00Z', '2026-12-10T23:59:00Z']) {
            expect(localDateKey(new Date(iso))).toBe(deviceDay(new Date(iso)));
        }
        expect(localDateKey(at(9, 23, 59))).toBe('2026-12-09');
        expect(localDateKey(at(10, 0, 0))).toBe('2026-12-10');
    });
});

describe('tipos de atividade', () => {
    it.each([
        // HealthKit (`WorkoutActivityType`)
        ['running', 'running'],
        ['traditionalStrengthTraining', 'traditional_strength_training'],
        ['functionalStrengthTraining', 'functional_strength_training'],
        ['highIntensityIntervalTraining', 'high_intensity_interval_training'],
        ['stairClimbing', 'stair_climbing'],
        ['crossTraining', 'cross_training'],
        ['dance', 'dancing'],
        ['socialDance', 'dancing'],
        ['stairs', 'stair_climbing'],
        // Health Connect (`ExerciseType`)
        ['RUNNING_TREADMILL', 'running_treadmill'],
        ['STRENGTH_TRAINING', 'strength_training'],
        ['EXERCISE_TYPE_BIKING_STATIONARY', 'biking_stationary'],
        ['SWIMMING_OPEN_WATER', 'swimming_open_water'],
        ['HIGH_INTENSITY_INTERVAL_TRAINING', 'high_intensity_interval_training'],
        ['OTHER_WORKOUT', 'other'],
        // O que não vira um nome válido
        ['', 'other'],
        ['3x3', 'other'],
        ['  ', 'other'],
    ])('%s vira %s', (raw, expected) => {
        expect(normalizeActivityType(raw)).toBe(expected);
    });

    it('sempre devolve um tipo que o health-service aceita, com até 64 caracteres', () => {
        const long = normalizeActivityType(`a${'Bc'.repeat(80)}`);

        // O nome longo é cortado em 64 caracteres, sem virar "other" nem terminar em sublinhado.
        expect(long).toMatch(/^[a-z][a-z0-9_]{0,63}$/);
        expect(long).toHaveLength(64);
        expect(long.startsWith('a_bc_bc')).toBe(true);
        expect(normalizeActivityType('Ação de Graças!')).toMatch(/^[a-z][a-z0-9_]{0,63}$/);
    });
});

describe('janela e lotes', () => {
    const NOW = at(13, 10);

    it('a primeira sincronização lê 30 dias; as seguintes, 7', () => {
        expect(syncWindowDays(NOW, undefined)).toBe(30);
        expect(syncWindowDays(NOW, at(13, 9, 50))).toBe(7);
        expect(syncWindowDays(NOW, at(12, 22))).toBe(7);
    });

    it('depois de muitos dias sem envio, volta até o último envio, até 30 dias', () => {
        expect(syncWindowDays(NOW, at(3, 8))).toBe(11);
        expect(syncWindowDays(NOW, new Date(2026, 9, 1))).toBe(30);
    });

    it('os dias da janela terminam hoje, no calendário do aparelho', () => {
        const days = windowDates(NOW, 7);

        expect(days).toHaveLength(7);
        expect(days[0]).toBe('2026-12-07');
        expect(days.at(-1)).toBe('2026-12-13');
        expect(windowDates(at(2, 1), 30)[0]).toBe('2026-11-03');
    });

    it('os lotes têm até 31 dias', () => {
        const items = Array.from({ length: 40 }, (_, index) => index);

        expect(MAX_DAYS_PER_BATCH).toBe(31);
        expect(batches(items).map((batch) => batch.length)).toEqual([31, 9]);
        expect(batches(items.slice(0, 31))).toHaveLength(1);
        expect(batches([])).toEqual([]);
    });
});

import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { ActivePlan, ClientProfile, MealPlanToday, TrainingProgress } from '../../lib/api';
import { OfflineError } from '../../lib/api';
import type { MealsApi } from '../meals/mealsApi';
import type { ProgressApi } from '../progress/progressApi';
import type { HistoryApi, WorkoutsApi } from '../workouts/workoutsApi';
import {
    lastLoads,
    lastWorkoutText,
    setsText,
    workoutLines,
    greeting,
    mealTimeline,
    trainedDays,
    weekDays,
} from './today';
import { TodayScreen } from './TodayScreen';

jest.setTimeout(20_000);

const PROFILE: ClientProfile = { name: 'Ana Maria Cliente', age: 35 };

// Quarta-feira, 25/11/2026, às 9h: a semana vai de 23/11 (segunda) a 29/11 (domingo).
const NOW = new Date(2026, 10, 25, 9, 0);

const PLAN: ActivePlan = {
    planId: 'p1',
    name: 'Hipertrofia',
    nextDivision: 1,
    nextDivisionLetter: 'B',
    divisions: [
        { position: 0, name: 'Peito', items: [{}, {}] },
        { position: 1, name: 'Costas', items: [{}, {}, {}] },
    ],
};

const MEALS: MealPlanToday = {
    plan: {
        id: 'm1',
        meals: [
            { position: 2, name: 'Lanche', suggestedTime: '16:00' },
            { position: 0, name: 'Café da manhã', suggestedTime: '07:30' },
            { position: 1, name: 'Almoço', suggestedTime: '12:30' },
            { position: 3, name: 'Jantar', suggestedTime: '20:00' },
        ],
    },
    logs: [{ mealPosition: 0, status: 'DONE' }],
};

function apis({
    plans = [PLAN],
    meals = MEALS,
    sessions = [] as { finishedAt: string; divisionLetter?: string }[],
    training = undefined as TrainingProgress | undefined,
    trainingFails = false,
    dietPercent = 80 as number | undefined,
    weekFails = false,
    noDiet = false,
}: {
    plans?: ActivePlan[];
    meals?: MealPlanToday | null;
    sessions?: { finishedAt: string; divisionLetter?: string }[];
    /** A evolução do treino, de onde sai a carga da última vez (DEV-0251). */
    training?: TrainingProgress;
    trainingFails?: boolean;
    dietPercent?: number;
    weekFails?: boolean;
    /** Sem refeição prescrita na semana: a aderência vem sem a porcentagem. */
    noDiet?: boolean;
} = {}) {
    const workouts: WorkoutsApi = {
        activePlans: jest.fn(async () => plans),
        start: jest.fn(async () => ({ id: 's1' })),
    };
    const mealsApi: MealsApi = {
        today: jest.fn(async () => meals),
        log: jest.fn(),
        requestPhotoUpload: jest.fn(),
        uploadPhoto: jest.fn(),
        confirmPhoto: jest.fn(),
    };
    const history: HistoryApi = {
        history: jest.fn(async () => {
            if (weekFails) throw new OfflineError();
            return { items: sessions };
        }),
        records: jest.fn(),
        addRecord: jest.fn(),
        searchExercises: jest.fn(),
    };
    const progress: ProgressApi = {
        training: jest.fn(async () => {
            if (trainingFails) throw new OfflineError();
            return training as TrainingProgress;
        }),
        diet: jest.fn(async () => ({ adherence: noDiet ? {} : { percent: dietPercent } })),
        body: jest.fn(),
    };
    return { workouts, meals: mealsApi, history, progress };
}

async function renderToday(
    deps = apis(),
    callbacks: Partial<{
        onOpenSession: jest.Mock;
        onOpenWorkout: jest.Mock;
        onLogMeal: jest.Mock;
        onBuildOwnPlan: jest.Mock;
        onAcceptInvitation: jest.Mock;
    }> = {},
    now = NOW,
) {
    const handlers = {
        onOpenSession: jest.fn(),
        onOpenWorkout: jest.fn(),
        onLogMeal: jest.fn(),
        onBuildOwnPlan: jest.fn(),
        onAcceptInvitation: jest.fn(),
        ...callbacks,
    };
    await render(
        <TodayScreen profile={PROFILE} {...deps} {...handlers} now={() => now} newId={() => 'id-novo'} />,
    );
    return { ...handlers, deps };
}

describe('saudação', () => {
    it('muda com o período do dia e usa o primeiro nome', () => {
        expect(greeting(new Date(2026, 10, 25, 5, 0), 'Ana Maria')).toBe('Bom dia, Ana');
        expect(greeting(new Date(2026, 10, 25, 11, 59), 'Ana')).toBe('Bom dia, Ana');
        expect(greeting(new Date(2026, 10, 25, 12, 0), 'Ana')).toBe('Boa tarde, Ana');
        expect(greeting(new Date(2026, 10, 25, 17, 59), 'Ana')).toBe('Boa tarde, Ana');
        expect(greeting(new Date(2026, 10, 25, 18, 0), 'Ana')).toBe('Boa noite, Ana');
        expect(greeting(new Date(2026, 10, 25, 4, 59), 'Ana')).toBe('Boa noite, Ana');
        expect(greeting(new Date(2026, 10, 25, 9, 0), '  ')).toBe('Bom dia');
    });
});

describe('TodayScreen (DEV-0197)', () => {
    it('carrega com esqueleto e anuncia o carregamento', async () => {
        const deps = apis();
        deps.workouts.activePlans = jest.fn(() => new Promise<ActivePlan[]>(() => undefined));
        await renderToday(deps);

        expect(await screen.findByText('Carregando seu dia…')).toBeOnTheScreen();
        expect(screen.getAllByTestId('skeleton', { includeHiddenElements: true }).length).toBeGreaterThan(0);
        expect(screen.getByText('Bom dia, Ana')).toBeOnTheScreen();
    });

    it('mostra o próximo treino no cartão e a frase do dia; "Começar treino" inicia a sessão e a abre', async () => {
        const user = userEvent.setup();
        const { onOpenSession, onOpenWorkout, deps } = await renderToday();

        expect(await screen.findByText('Treino B · costas')).toBeOnTheScreen();
        expect(screen.getByText('Hipertrofia')).toBeOnTheScreen();
        expect(screen.getByText('3 exercícios')).toBeOnTheScreen();
        expect(screen.getByText('Hoje é dia de costas.')).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Começar treino' }));
        expect(deps.workouts.start).toHaveBeenCalledWith('p1', 'id-novo');
        expect(onOpenSession).toHaveBeenCalledWith('s1');

        await user.press(screen.getByRole('button', { name: 'Ver exercícios' }));
        expect(onOpenWorkout).toHaveBeenCalledTimes(1);
    });

    it('com treino em andamento, destaca essa ficha e mostra "Continuar treino"', async () => {
        const user = userEvent.setup();
        const other: ActivePlan = { ...PLAN, planId: 'p2', name: 'Minha ficha', openSessionId: 'aberta' };
        const { onOpenSession, deps } = await renderToday(apis({ plans: [PLAN, other] }));

        expect(await screen.findByText('Minha ficha')).toBeOnTheScreen();
        expect(screen.queryByText('Hipertrofia')).not.toBeOnTheScreen();
        expect(screen.getByText('Seu treino está em andamento.')).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Continuar treino' }));
        expect(onOpenSession).toHaveBeenCalledWith('aberta');
        expect(deps.workouts.start).not.toHaveBeenCalled();
    });

    it('treino de um exercício só fica no singular', async () => {
        const single: ActivePlan = { ...PLAN, divisions: [{ position: 1, name: 'Costas', items: [{}] }] };
        await renderToday(apis({ plans: [single] }));
        expect(await screen.findByText('1 exercício')).toBeOnTheScreen();
    });

    it('a ficha do profissional diz de quem é (DEV-0212)', async () => {
        const fromPersonal: ActivePlan = { ...PLAN, professionalName: 'Paula Personal' };
        await renderToday(apis({ plans: [fromPersonal] }));
        expect(await screen.findByText('com Paula Personal')).toBeOnTheScreen();
    });

    it('a ficha própria, sem profissional, não diz de quem é (DEV-0212)', async () => {
        await renderToday(apis({ plans: [PLAN] }));
        expect(await screen.findByText('Hipertrofia')).toBeOnTheScreen();
        expect(screen.queryByText(/^com /)).not.toBeOnTheScreen();
    });

    it('falha ao iniciar o treino avisa sem sair da tela', async () => {
        const user = userEvent.setup();
        const deps = apis();
        deps.workouts.start = jest.fn(async () => {
            throw new OfflineError();
        });
        const { onOpenSession } = await renderToday(deps);

        await user.press(await screen.findByRole('button', { name: 'Começar treino' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        expect(onOpenSession).not.toHaveBeenCalled();
    });

    it('as refeições em linha do tempo pela ordem, com o registro de hoje e a próxima pendente', async () => {
        const user = userEvent.setup();
        const { onLogMeal } = await renderToday();

        const rows = await screen.findAllByRole('button', { name: /^(Café|Almoço|Lanche|Jantar)/ });
        expect(rows.map((row) => row.props.accessibilityLabel)).toEqual([
            'Café da manhã, 07:30 · comi tudo',
            'Almoço, 12:30 · próxima',
            'Lanche, 16:00',
            'Jantar, 20:00',
        ]);

        await user.press(screen.getByRole('button', { name: 'Almoço, 12:30 · próxima' }));
        expect(onLogMeal).toHaveBeenCalledWith(MEALS, 1);
    });

    it('a linha do tempo diz parcial e não feita, e a próxima é a primeira sem registro', () => {
        const timeline = mealTimeline({
            ...MEALS,
            logs: [
                { mealPosition: 0, status: 'PARTIAL' },
                { mealPosition: 1, status: 'SKIPPED' },
                { mealPosition: 3, status: 'DONE' },
            ],
        });
        expect(timeline.map((meal) => meal.state)).toEqual(['PARTIAL', 'SKIPPED', 'NEXT', 'DONE']);
    });

    it('sem ficha e sem plano alimentar, convida a montar a ficha ou aceitar um convite', async () => {
        const user = userEvent.setup();
        const { onBuildOwnPlan, onAcceptInvitation } = await renderToday(apis({ plans: [], meals: null }));

        expect(await screen.findByText('Sem ficha ainda.')).toBeOnTheScreen();
        expect(screen.getByTestId('illustration-workout', { includeHiddenElements: true })).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Sem plano alimentar ainda. Quando sua nutricionista publicar, ele aparece aqui.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByText(/Hoje é dia/)).not.toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Montar minha ficha' }));
        expect(onBuildOwnPlan).toHaveBeenCalledTimes(1);
        await user.press(screen.getByRole('button', { name: 'Aceitar convite' }));
        expect(onAcceptInvitation).toHaveBeenCalledTimes(1);
    });

    it('com ficha e plano alimentar, o convite não aparece na tela Hoje', async () => {
        await renderToday();
        expect(await screen.findByText('Hipertrofia')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Aceitar convite' })).not.toBeOnTheScreen();
    });

    it('sem conexão, avisa e "Tentar de novo" relê o dia', async () => {
        const user = userEvent.setup();
        const deps = apis();
        deps.workouts.activePlans = jest
            .fn<Promise<ActivePlan[]>, []>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValueOnce([PLAN]);
        await renderToday(deps);

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        expect(screen.queryByText('Carregando seu dia…')).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByText('Hipertrofia')).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('se as refeições não carregam, o cartão do treino continua e o aviso deixa tentar de novo', async () => {
        const user = userEvent.setup();
        const deps = apis();
        deps.meals.today = jest
            .fn<Promise<MealPlanToday | null>, []>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValueOnce(MEALS);
        await renderToday(deps);

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        expect(screen.getByText('Hipertrofia')).toBeOnTheScreen();
        expect(screen.queryByText('Refeições de hoje')).not.toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Aceitar convite' })).not.toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Refeições de hoje')).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('a semana marca os dias com treino desta semana, o contorno em hoje e a dieta arredondada', async () => {
        const { deps } = await renderToday(
            apis({
                sessions: [
                    { finishedAt: new Date(2026, 10, 23, 19, 0).toISOString() },
                    { finishedAt: new Date(2026, 10, 23, 20, 0).toISOString() },
                    { finishedAt: new Date(2026, 10, 24, 7, 0).toISOString() },
                    // Domingo da semana passada: fica de fora.
                    { finishedAt: new Date(2026, 10, 22, 10, 0).toISOString() },
                ],
                dietPercent: 79.6,
            }),
        );

        expect(await screen.findByText('2 treinos na semana')).toBeOnTheScreen();
        expect(screen.getByLabelText('2 treinos na semana: segunda, terça')).toBeOnTheScreen();
        expect(screen.getAllByTestId('week-done', { includeHiddenElements: true })).toHaveLength(2);
        expect(screen.getAllByTestId('week-today', { includeHiddenElements: true })).toHaveLength(1);
        expect(screen.getByText('Dieta: 80% das refeições feitas')).toBeOnTheScreen();
        expect(deps.progress.diet).toHaveBeenCalledWith('2026-11-23');
    });

    // DEV-0323: o cartão "Seu dia" fica logo depois do treino e antes das refeições, como no esboço aprovado.
    it('o cartão "Seu dia" vem depois do treino e antes das refeições e da semana', async () => {
        await render(
            <TodayScreen
                profile={PROFILE}
                {...apis()}
                healthCard={<Text>Cartão Seu dia</Text>}
                onOpenSession={jest.fn()}
                onOpenWorkout={jest.fn()}
                onLogMeal={jest.fn()}
                onBuildOwnPlan={jest.fn()}
                onAcceptInvitation={jest.fn()}
                now={() => NOW}
            />,
        );
        expect(await screen.findByRole('header', { name: 'Refeições de hoje' })).toBeOnTheScreen();
        expect(await screen.findByText(/treinos? na semana/)).toBeOnTheScreen();

        const tree = JSON.stringify(screen.toJSON());
        const at = (text: string) => tree.indexOf(text);
        expect(at('Hipertrofia')).toBeGreaterThan(-1);
        expect(at('Cartão Seu dia')).toBeGreaterThan(at('Hipertrofia'));
        expect(at('Refeições de hoje')).toBeGreaterThan(at('Cartão Seu dia'));
        expect(at('Sua semana')).toBeGreaterThan(at('Cartão Seu dia'));
    });

    it('sem refeição prescrita na semana, a linha da dieta fica de fora', async () => {
        await renderToday(apis({ noDiet: true }));
        expect(await screen.findByLabelText('Nenhum treino na semana ainda')).toBeOnTheScreen();
        expect(screen.getByText('0 treinos na semana')).toBeOnTheScreen();
        expect(screen.queryByText(/Dieta:/)).not.toBeOnTheScreen();
    });

    it('se a semana não carrega, o cartão fica de fora e o resto da tela segue', async () => {
        await renderToday(apis({ weekFails: true }));

        expect(await screen.findByText('Hipertrofia')).toBeOnTheScreen();
        await waitFor(() => expect(screen.queryByText('Sua semana')).not.toBeOnTheScreen());
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });
});

// DEV-0251: o cartão de hoje traz os exercícios com as séries, a carga da última vez e quando foi o último treino.
const DETAILED: ActivePlan = {
    ...PLAN,
    divisions: [
        { position: 0, name: 'Peito', items: [] },
        {
            position: 1,
            name: 'Costas',
            items: [
                { exercise: { id: 'e1', name: 'Puxada na frente' }, sets: 4, repsMin: 10, repsMax: 12 },
                { exercise: { id: 'e2', name: 'Remada baixa' }, sets: 3, repsMin: 12, repsMax: 12 },
            ],
        },
    ],
};
const TRAINING: TrainingProgress = {
    exercises: [
        {
            exerciseId: 'e1',
            name: 'Puxada na frente',
            points: [
                { date: '2026-11-10', maxLoadKg: 40 },
                { date: '2026-11-17', maxLoadKg: 42.5 },
                { date: '2026-11-20' },
            ],
        },
    ],
};

describe('resumo do treino de hoje (DEV-0251)', () => {
    it('mostra cada exercício com as séries, a carga da última vez e quando foi o último treino', async () => {
        const deps = apis({
            plans: [DETAILED],
            training: TRAINING,
            sessions: [{ finishedAt: '2026-11-24T22:30:00Z', divisionLetter: 'A' }],
        });
        await renderToday(deps);

        expect(
            await screen.findByLabelText('Puxada na frente, 4 × 10–12, última vez 42,5 kg'),
        ).toBeOnTheScreen();
        expect(screen.getByLabelText('Remada baixa, 3 × 12')).toBeOnTheScreen();
        // A carga também está escrita no cartão, não só no rótulo do leitor de tela.
        expect(screen.getByText('42,5 kg')).toBeOnTheScreen();
        expect(screen.getAllByText('última vez')).toHaveLength(1);
        expect(await screen.findByText('Último treino: ontem (Treino A)')).toBeOnTheScreen();
        // A evolução pedida é a das últimas 12 semanas.
        expect(deps.progress.training).toHaveBeenCalledWith('2026-09-03');
    });

    it('sem a evolução do treino, os exercícios aparecem sem a carga, e o resto do cartão segue', async () => {
        await renderToday(apis({ plans: [DETAILED], trainingFails: true }));

        expect(await screen.findByLabelText('Puxada na frente, 4 × 10–12')).toBeOnTheScreen();
        expect(await screen.findByText('Nenhum treino finalizado ainda.')).toBeOnTheScreen();
        expect(screen.queryByText('última vez')).not.toBeOnTheScreen();
    });

    it('as séries e as repetições ficam no formato do cartão', () => {
        expect(setsText({ sets: 4, repsMin: 10, repsMax: 12 })).toBe('4 × 10–12');
        expect(setsText({ sets: 3, repsMin: 12, repsMax: 12 })).toBe('3 × 12');
        expect(setsText({ sets: 3, repsMin: 8 })).toBe('3 × 8');
        expect(setsText({ sets: 3 })).toBe('3 séries');
        expect(setsText({})).toBe('');
    });

    it('a carga da última vez é a do último treino com carga de cada exercício', () => {
        expect(lastLoads(TRAINING)).toEqual({ e1: 42.5 });
        expect(lastLoads(undefined)).toEqual({});
        expect(workoutLines(DETAILED, { e1: 42.5 }).map((line) => line.lastLoadKg)).toEqual([
            42.5,
            undefined,
        ]);
    });

    it('o último treino diz hoje, ontem ou a data, e o treino sem fim não conta', () => {
        expect(lastWorkoutText([{ finishedAt: '2026-11-25T08:00:00' }], NOW)).toBe('Último treino: hoje');
        expect(
            lastWorkoutText(
                [
                    { startedAt: '2026-11-25T08:00:00' },
                    { finishedAt: '2026-11-20T08:00:00', divisionLetter: 'C' },
                ],
                NOW,
            ),
        ).toBe('Último treino: 20/11 (Treino C)');
        expect(lastWorkoutText([], NOW)).toBe('Nenhum treino finalizado ainda.');
    });
});

describe('dias da semana', () => {
    it('vão de segunda a domingo, inclusive quando hoje é domingo', () => {
        expect(weekDays(new Date(2026, 10, 29, 22, 0))).toEqual([
            '2026-11-23',
            '2026-11-24',
            '2026-11-25',
            '2026-11-26',
            '2026-11-27',
            '2026-11-28',
            '2026-11-29',
        ]);
        expect(weekDays(new Date(2026, 10, 23, 0, 30))[0]).toBe('2026-11-23');
    });

    it('treino sem data de fim não conta', () => {
        expect(trainedDays([{}], weekDays(NOW)).size).toBe(0);
    });
});

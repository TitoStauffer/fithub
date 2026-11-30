import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import type { ActivePlan, ClientProfile, MealPlanToday } from '../../lib/api';
import { OfflineError } from '../../lib/api';
import type { MealsApi } from '../meals/mealsApi';
import type { ProgressApi } from '../progress/progressApi';
import type { HistoryApi, WorkoutsApi } from '../workouts/workoutsApi';
import { greeting, mealTimeline, trainedDays, weekDays } from './today';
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
    sessions = [] as { finishedAt: string }[],
    dietPercent = 80 as number | undefined,
    weekFails = false,
    noDiet = false,
}: {
    plans?: ActivePlan[];
    meals?: MealPlanToday | null;
    sessions?: { finishedAt: string }[];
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
        training: jest.fn(),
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
            'Café da manhã, 07:30 · feita',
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

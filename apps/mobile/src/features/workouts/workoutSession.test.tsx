import { act, render, screen, userEvent, waitFor, within } from '@testing-library/react-native';

import { OfflineError, type ActivePlan, type RecordedSet, type SessionView } from '../../lib/api';
import { ClientArea } from '../profile/ClientArea';
import type { ProfileApi } from '../profile/profileApi';
import { colors } from '@fithub/design-tokens';
import { clockText } from './RestBar';
import { exerciseDetail, exerciseState, nudgeLoad, nudgeReps, parseLoad, prefill } from './sessionForm';
import type { SessionApi, WorkoutsApi } from './workoutsApi';
import { WorkoutSessionScreen } from './WorkoutSessionScreen';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'id-do-aparelho' }));
jest.mock('../auth/SessionProvider', () => ({ useSession: () => ({ apiFetch: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({ __esModule: true }));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

const SESSION = 's-1';

function view(
    extra: Partial<SessionView> = {},
    item: Partial<NonNullable<SessionView['items']>[number]> = {},
): SessionView {
    return {
        id: SESSION,
        planId: 'p-1',
        divisionLetter: 'A',
        divisionName: 'Pernas',
        divisionPosition: 0,
        versionNumber: 1,
        correctable: true,
        comment: null,
        feeling: null,
        items: [
            {
                position: 0,
                exercise: { id: 'e-squat', name: 'Agachamento livre' },
                alternatives: [{ id: 'e-press', name: 'Leg press' }],
                sets: 3,
                repsMin: 10,
                repsMax: 10,
                loadKg: 40,
                recorded: [],
                last: [],
                alternativesLast: [
                    { exerciseId: 'e-press', sets: [{ setNumber: 1, loadKg: 120, reps: 12 }] },
                ],
                ...item,
            },
        ],
        ...extra,
    };
}

function api(overrides: Partial<SessionApi> = {}, session: SessionView = view()): SessionApi {
    return {
        view: jest.fn(async () => session),
        record: jest.fn(async (_session: string, setId: string, body) => ({
            id: setId,
            setNumber: body.setNumber,
            loadKg: body.loadKg,
            reps: body.reps,
            exerciseId: body.exerciseId ?? 'e-squat',
        })),
        remove: jest.fn(async () => undefined),
        feedback: jest.fn(async () => session),
        finish: jest.fn(async () => ({ id: SESSION, finishedAt: '2026-11-24T13:00:00Z' })),
        ...overrides,
    };
}

async function renderScreen(
    sessions: SessionApi,
    props: Partial<Parameters<typeof WorkoutSessionScreen>[0]> = {},
) {
    let next = 0;
    await render(
        <WorkoutSessionScreen
            api={sessions}
            sessionId={SESSION}
            newId={() => `set-${++next}`}
            onFinished={jest.fn()}
            onBack={jest.fn()}
            {...props}
        />,
    );
}

/** Abre o ajuste da série, pelo toque nela ("Ajustar Agachamento livre, série 1: 40 kg, 10 repetições"). */
async function openSet(user: ReturnType<typeof userEvent.setup>, label: string) {
    await user.press(await screen.findByRole('button', { name: new RegExp(`^Ajustar ${label}:`) }));
}

describe('registro por série', () => {
    it('3x10 a 40 kg: o ✓ sem alterar registra 10 repetições e 40 kg, e a série fica registrada', async () => {
        const user = userEvent.setup();
        const sessions = api();
        await renderScreen(sessions);

        expect(
            await screen.findByRole('button', {
                name: 'Ajustar Agachamento livre, série 1: 40 kg, 10 repetições',
            }),
        ).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));

        expect(sessions.record).toHaveBeenCalledWith(SESSION, 'set-1', {
            itemPosition: 0,
            setNumber: 1,
            loadKg: 40,
            reps: 10,
            exerciseId: null,
        });
        expect(
            await screen.findByRole('button', {
                name: 'Ajustar Agachamento livre, série 1: 40 kg, 10 repetições, registrada',
            }),
        ).toBeOnTheScreen();
        expect(screen.getByTestId('set-done-1')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Confirmar Agachamento livre, série 1' })).toBeNull();
    });

    it('toque duplo usa o mesmo id da série e não gera dois registros', async () => {
        const user = userEvent.setup();
        let release: (set: RecordedSet) => void = () => undefined;
        const record = jest.fn(
            () =>
                new Promise<RecordedSet>((resolve) => {
                    release = resolve;
                }),
        );
        const newId = jest.fn(() => 'set-unico');
        await renderScreen(api({ record }), { newId });

        const button = await screen.findByRole('button', { name: 'Confirmar Agachamento livre, série 1' });
        await user.press(button);
        await user.press(button);
        release({ id: 'set-unico', setNumber: 1, loadKg: 40, reps: 10 });

        await screen.findByTestId('set-done-1');
        expect(newId).toHaveBeenCalledTimes(1);
        for (const call of record.mock.calls as unknown as [string, string][]) {
            expect(call[1]).toBe('set-unico');
        }
    });

    it('ajusta carga e repetições antes de confirmar, digitando ou pelo ajuste rápido', async () => {
        const user = userEvent.setup();
        const sessions = api();
        await renderScreen(sessions);

        await openSet(user, 'Agachamento livre, série 2');
        const load = screen.getByLabelText('Carga (kg) de Agachamento livre, série 2');
        await user.clear(load);
        await user.type(load, '42,5');
        await user.press(screen.getByRole('button', { name: 'Mais carga em Agachamento livre, série 2' }));
        expect(load).toHaveDisplayValue('45');
        await user.press(
            screen.getByRole('button', { name: 'Menos repetições em Agachamento livre, série 2' }),
        );
        await user.press(
            screen.getByRole('button', { name: 'Menos repetições em Agachamento livre, série 2' }),
        );
        expect(screen.getByLabelText('Repetições de Agachamento livre, série 2')).toHaveDisplayValue('8');
        await user.press(screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 2' }));

        expect(sessions.record).toHaveBeenCalledWith(
            SESSION,
            'set-1',
            expect.objectContaining({ setNumber: 2, loadKg: 45, reps: 8 }),
        );
        // Gravada, o ajuste fecha.
        await waitFor(() =>
            expect(screen.queryByLabelText('Carga (kg) de Agachamento livre, série 2')).toBeNull(),
        );
    });

    it('troca pela alternativa: as próximas séries usam o último treino dela e gravam o exercício feito', async () => {
        const user = userEvent.setup();
        const sessions = api();
        await renderScreen(sessions);

        await user.press(await screen.findByRole('button', { name: 'Trocar por Leg press' }));
        expect(
            screen.getByRole('button', { name: 'Ajustar Leg press, série 1: 120 kg, 12 repetições' }),
        ).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Confirmar Leg press, série 1' }));

        expect(sessions.record).toHaveBeenCalledWith(
            SESSION,
            'set-1',
            expect.objectContaining({ exerciseId: 'e-press', loadKg: 120, reps: 12 }),
        );
        expect(screen.getByRole('button', { name: 'Voltar para Agachamento livre' })).toBeOnTheScreen();
    });

    it('comenta, dá a sensação e finaliza', async () => {
        const user = userEvent.setup();
        const sessions = api();
        const onFinished = jest.fn();
        await renderScreen(sessions, { onFinished });

        await user.type(await screen.findByLabelText('Comentário do treino'), 'Joelho bem.');
        await user.press(screen.getByRole('checkbox', { name: 'Difícil' }));
        await user.press(screen.getByRole('button', { name: 'Finalizar treino' }));

        expect(sessions.feedback).toHaveBeenCalledWith(SESSION, { comment: 'Joelho bem.', feeling: 4 });
        expect(sessions.finish).toHaveBeenCalledWith(SESSION);
        expect(onFinished).toHaveBeenCalled();
    });

    it('sem conexão avisa e mantém os valores digitados; o reenvio usa o mesmo id', async () => {
        const user = userEvent.setup();
        const record = jest
            .fn<Promise<RecordedSet>, [string, string, unknown]>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValueOnce({ id: 'set-1', setNumber: 1, loadKg: 50, reps: 10 });
        await renderScreen(api({ record }));

        await openSet(user, 'Agachamento livre, série 1');
        const load = screen.getByLabelText('Carga (kg) de Agachamento livre, série 1');
        await user.clear(load);
        await user.type(load, '50');
        await user.press(screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(/Sem conexão com o FitHub/);
        expect(screen.getByLabelText('Carga (kg) de Agachamento livre, série 1')).toHaveDisplayValue('50');
        await user.press(screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));
        await screen.findByTestId('set-done-1');
        expect(record.mock.calls.map((call) => call[1])).toEqual(['set-1', 'set-1']);
    });

    it('corrige e apaga no mesmo dia', async () => {
        const user = userEvent.setup();
        const recorded = { id: 'set-old', setNumber: 1, loadKg: 40, reps: 10, exerciseId: 'e-squat' };
        const sessions = api({}, view({}, { recorded: [recorded] }));
        await renderScreen(sessions);

        await openSet(user, 'Agachamento livre, série 1');
        const load = screen.getByLabelText('Carga (kg) de Agachamento livre, série 1');
        await user.clear(load);
        await user.type(load, '45');
        await user.press(screen.getByRole('button', { name: 'Corrigir Agachamento livre, série 1' }));
        expect(sessions.record).toHaveBeenCalledWith(
            SESSION,
            'set-old',
            expect.objectContaining({ loadKg: 45 }),
        );

        await openSet(user, 'Agachamento livre, série 1');
        await user.press(screen.getByRole('button', { name: 'Apagar Agachamento livre, série 1' }));
        expect(sessions.remove).toHaveBeenCalledWith(SESSION, 'set-old');
        await waitFor(() => expect(screen.queryByTestId('set-done-1')).toBeNull());
        expect(
            screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 1' }),
        ).toBeOnTheScreen();
    });

    it('no dia seguinte avisa que já não dá para corrigir', async () => {
        await renderScreen(
            api(
                {},
                view({ correctable: false }, { recorded: [{ id: 'x', setNumber: 1, loadKg: 40, reps: 10 }] }),
            ),
        );

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Este treino é de outro dia: já não dá para registrar nem corrigir as séries.',
        );
        expect(
            screen.queryByRole('button', { name: /Confirmar|Corrigir|Apagar|Finalizar|Trocar/ }),
        ).toBeNull();
    });
});

describe('um exercício por vez (DEV-0198)', () => {
    const firstItem = () =>
        view(
            {},
            {
                restSeconds: 60,
                exercise: {
                    id: 'e-squat',
                    name: 'Agachamento livre',
                    mediaUrl: 'https://videos.test/agacho',
                },
            },
        );
    const withSecond = (session: SessionView): SessionView => ({
        ...session,
        items: [
            ...(session.items ?? []),
            {
                position: 1,
                exercise: { id: 'e-calf', name: 'Panturrilha' },
                sets: 2,
                repsMin: 15,
                repsMax: 15,
                loadKg: 20,
                recorded: [],
                last: [],
            },
        ],
    });

    it('mostra o progresso, o prescrito e o vídeo, e passa ao próximo exercício; o fim só no último', async () => {
        const user = userEvent.setup();
        const openUrl = jest.fn(async () => undefined);
        await renderScreen(api({}, withSecond(firstItem())), { openUrl });

        expect(await screen.findByText('Exercício 1 de 2')).toBeOnTheScreen();
        expect(screen.getByText('Prescrito: 3 × 10 · 40 kg · descanso 60 s')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Ver vídeo' }));
        expect(openUrl).toHaveBeenCalledWith('https://videos.test/agacho');
        expect(screen.queryByRole('button', { name: 'Finalizar treino' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Exercício anterior' })).toBeNull();

        await user.press(screen.getByRole('button', { name: 'Próximo exercício' }));
        expect(screen.getByText('Exercício 2 de 2')).toBeOnTheScreen();
        // O nome também está na lista dos exercícios (DEV-0252); o cartão é o do exercício da vez.
        expect(screen.getByLabelText('Panturrilha')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Ver vídeo' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Próximo exercício' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Finalizar treino' })).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Exercício anterior' }));
        expect(screen.getByText('Exercício 1 de 2')).toBeOnTheScreen();
    });

    it('o exercício do catálogo mostra o GIF com o crédito, sem botão de vídeo (DEV-0208)', async () => {
        await renderScreen(
            api(
                {},
                view(
                    {},
                    {
                        exercise: {
                            id: 'e-curl',
                            name: 'Rosca direta com barra',
                            muscleGroups: ['BICEPS'],
                            mediaUrl: '/fithub-exercise-media/0b6f3c2a-6f1e-4c39-9d1b-2f5f6a7e8c90.gif',
                            attribution: {
                                source: 'exercises-dataset',
                                license: 'MIT',
                                author: 'Hasan Emir Yıldırım',
                                mediaLicense: 'Gym visual',
                                mediaAuthor: 'Gym visual',
                            },
                        },
                    },
                ),
            ),
        );

        expect(await screen.findByLabelText('Execução de Rosca direta com barra')).toBeOnTheScreen();
        expect(screen.getByText('© Gym visual')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Ver vídeo' })).toBeNull();
    });

    it('sem mídia, a sessão mostra o ícone do grupo muscular', async () => {
        await renderScreen(
            api({}, view({}, { exercise: { id: 'e-calf', name: 'Panturrilha', muscleGroups: ['CALVES'] } })),
        );

        expect(await screen.findByLabelText('Sem vídeo; grupo: Panturrilhas')).toBeOnTheScreen();
    });

    it('se o aparelho não abre o vídeo, a tela avisa (revisão do PR #402)', async () => {
        const user = userEvent.setup();
        const openUrl = jest.fn(async () => {
            throw new Error('sem app');
        });
        await renderScreen(api({}, firstItem()), { openUrl });

        await user.press(await screen.findByRole('button', { name: 'Ver vídeo' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não deu para abrir o vídeo neste aparelho.',
        );
    });

    it('abre no primeiro exercício com série por fazer', async () => {
        const done = [1, 2, 3].map((setNumber) => ({ id: `s${setNumber}`, setNumber, loadKg: 40, reps: 10 }));
        await renderScreen(api({}, withSecond(view({}, { recorded: done }))));

        expect(await screen.findByText('Exercício 2 de 2')).toBeOnTheScreen();
    });

    it('a série da vez é a primeira sem registro', async () => {
        await renderScreen(
            api({}, view({}, { recorded: [{ id: 's1', setNumber: 1, loadKg: 40, reps: 10 }] })),
        );

        const next = await screen.findByRole('button', { name: 'Confirmar Agachamento livre, série 2' });
        const later = screen.getByRole('button', { name: 'Confirmar Agachamento livre, série 3' });
        expect(next).toHaveStyle({ backgroundColor: colors.accent });
        expect(later).not.toHaveStyle({ backgroundColor: colors.accent });
    });
});

describe('descanso (DEV-0198)', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('concluir a série começa o descanso prescrito; "+15 s" acrescenta e o fim vibra e some', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const onRestEnd = jest.fn();
        await renderScreen(api({}, view({}, { restSeconds: 60 })), { onRestEnd });

        await user.press(await screen.findByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));
        expect(await screen.findByLabelText('Descanso: 1:00')).toBeOnTheScreen();

        await act(() => jest.advanceTimersByTime(20_000));
        expect(screen.getByLabelText('Descanso: 0:40')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Mais 15 segundos de descanso' }));
        await act(() => jest.advanceTimersByTime(250));
        expect(screen.getByLabelText('Descanso: 0:55')).toBeOnTheScreen();

        await act(() => jest.advanceTimersByTime(55_000));
        expect(onRestEnd).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('rest-bar')).toBeNull();
    });

    it('"Pular" encerra o descanso sem vibrar', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const onRestEnd = jest.fn();
        await renderScreen(api({}, view({}, { restSeconds: 90 })), { onRestEnd });

        await user.press(await screen.findByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));
        await user.press(await screen.findByRole('button', { name: 'Pular o descanso' }));

        expect(screen.queryByTestId('rest-bar')).toBeNull();
        await act(() => jest.advanceTimersByTime(120_000));
        expect(onRestEnd).not.toHaveBeenCalled();
    });

    it('corrigir uma série feita não começa o descanso', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        const recorded = { id: 'set-old', setNumber: 1, loadKg: 40, reps: 10, exerciseId: 'e-squat' };
        await renderScreen(api({}, view({}, { restSeconds: 60, recorded: [recorded] })));

        await openSet(user, 'Agachamento livre, série 1');
        await user.press(screen.getByRole('button', { name: 'Corrigir Agachamento livre, série 1' }));
        await act(() => jest.advanceTimersByTime(250));
        expect(screen.queryByTestId('rest-bar')).toBeNull();
    });

    it('sem descanso prescrito, não há descanso', async () => {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        await renderScreen(api({}, view({}, { restSeconds: null })));

        await user.press(await screen.findByRole('button', { name: 'Confirmar Agachamento livre, série 1' }));
        await act(() => jest.advanceTimersByTime(250));
        expect(screen.queryByTestId('rest-bar')).toBeNull();
    });
});

describe('ajuste rápido', () => {
    it('a carga anda de 2,5 em 2,5 kg e as repetições de 1 em 1, sem passar de zero', () => {
        expect(nudgeLoad('40', 1)).toBe('42,5');
        expect(nudgeLoad('42,5', -1)).toBe('40');
        expect(nudgeLoad('1', -1)).toBe('0');
        expect(nudgeLoad('abc', 1)).toBe('2,5');
        expect(nudgeReps('10', 1)).toBe('11');
        expect(nudgeReps('0', -1)).toBe('0');
    });

    it('o tempo do descanso aparece em minutos e segundos', () => {
        expect(clockText(65)).toBe('1:05');
        expect(clockText(59.2)).toBe('1:00');
        expect(clockText(-3)).toBe('0:00');
    });
});

describe('pré-preenchimento', () => {
    it('vem do último treino; sem ele, do prescrito com o mínimo da faixa', () => {
        const item = view().items![0]!;
        expect(prefill({ ...item, repsMin: 8, repsMax: 12, loadKg: null }, 1, 'e-squat')).toEqual({
            load: '0',
            reps: '8',
        });
        expect(prefill({ ...item, last: [{ setNumber: 1, loadKg: 42.5, reps: 9 }] }, 2, 'e-squat')).toEqual({
            load: '42,5',
            reps: '9',
        });
    });
});

describe('do treino de hoje ao próximo treino', () => {
    it('começa, finaliza e volta mostrando o treino seguinte', async () => {
        const user = userEvent.setup();
        const plan = (next: number): ActivePlan => ({
            planId: 'p-1',
            name: 'AB',
            nextDivision: next,
            nextDivisionLetter: ['A', 'B'][next],
            divisions: [
                { position: 0, letter: 'A', name: 'Pernas', items: [] },
                { position: 1, letter: 'B', name: 'Peito', items: [] },
            ],
        });
        const workouts: WorkoutsApi = {
            activePlans: jest
                .fn<Promise<ActivePlan[]>, []>()
                // A aba Hoje lê a ficha ao abrir (DEV-0197), e o treino de hoje lê de novo; depois de finalizar, vem o B.
                .mockResolvedValueOnce([plan(0)])
                .mockResolvedValueOnce([plan(0)])
                .mockResolvedValue([plan(1)]),
            start: jest.fn(async (planId: string, sessionId: string) => ({ id: sessionId, planId })),
        };
        const profile: ProfileApi = {
            fetchProfile: jest.fn(async () => ({
                name: 'Ana Cliente',
                birthDate: '1990-11-24',
                age: 35,
                gender: 'FEMALE' as const,
                heightCm: 165,
                goal: 'HEALTH' as const,
            })),
            saveProfile: jest.fn(),
            fetchHealthTerms: jest.fn(async () => ({
                termsVersion: 'v1',
                termsText: 'termo',
                accepted: true,
            })),
            fetchHealth: jest.fn(async () => null),
            saveHealth: jest.fn(),
        };
        const sessions = api();
        await render(
            <ClientArea
                api={profile}
                workoutsApi={workouts}
                sessionApi={sessions}
                linkSource={{
                    getInitialURL: async () => null,
                    addEventListener: () => ({ remove: () => undefined }),
                }}
            />,
        );

        // O Treino abre na seção Hoje (DEV-0249).
        await user.press(await screen.findByRole('button', { name: 'Treino, aba 2 de 5' }));
        await user.press(await screen.findByRole('button', { name: 'Começar treino' }));
        await user.press(await screen.findByRole('button', { name: 'Finalizar treino' }));

        expect(sessions.view).toHaveBeenCalledWith('id-do-aparelho');
        expect(sessions.finish).toHaveBeenCalledWith('id-do-aparelho');
        expect(await screen.findByText('Próximo: Treino B — Peito')).toBeOnTheScreen();
    });
});

describe('correção e comentário (revisão do PR #255)', () => {
    it('corrigir a série mantém o exercício que ela gravou, não o escolhido agora', async () => {
        const user = userEvent.setup();
        const withAlternative = { id: 'set-alt', setNumber: 1, loadKg: 120, reps: 12, exerciseId: 'e-press' };
        const withItem = { id: 'set-item', setNumber: 2, loadKg: 40, reps: 10, exerciseId: 'e-squat' };
        const sessions = api({}, view({}, { recorded: [withAlternative, withItem] }));
        await renderScreen(sessions);

        // A série feita no Leg press aparece com o nome dele, mesmo com o item no Agachamento.
        await openSet(user, 'Leg press, série 1');
        const load = screen.getByLabelText('Carga (kg) de Leg press, série 1');
        await user.clear(load);
        await user.type(load, '125');
        await user.press(screen.getByRole('button', { name: 'Corrigir Leg press, série 1' }));
        expect(sessions.record).toHaveBeenLastCalledWith(
            SESSION,
            'set-alt',
            expect.objectContaining({ setNumber: 1, loadKg: 125, exerciseId: 'e-press' }),
        );

        // O inverso: trocar pela alternativa não muda a série já feita com o exercício do item.
        await user.press(screen.getByRole('button', { name: 'Trocar por Leg press' }));
        await openSet(user, 'Agachamento livre, série 2');
        await user.press(screen.getByRole('button', { name: 'Corrigir Agachamento livre, série 2' }));
        expect(sessions.record).toHaveBeenLastCalledWith(
            SESSION,
            'set-item',
            expect.objectContaining({ setNumber: 2, exerciseId: null }),
        );
    });

    it('apagar o comentário e a sensação envia a mudança; sem mudança, não envia', async () => {
        const user = userEvent.setup();
        const sessions = api({}, view({ comment: 'Joelho doeu.', feeling: 3 }));
        await renderScreen(sessions);

        await user.clear(await screen.findByLabelText('Comentário do treino'));
        await user.press(screen.getByRole('checkbox', { name: 'Moderado' }));
        await user.press(screen.getByRole('button', { name: 'Finalizar treino' }));
        expect(sessions.feedback).toHaveBeenCalledWith(SESSION, { comment: null, feeling: null });
    });

    it('finalizar sem mudar o comentário não reenvia', async () => {
        const user = userEvent.setup();
        const sessions = api({}, view({ comment: 'Joelho doeu.', feeling: 3 }));
        await renderScreen(sessions);

        await user.press(await screen.findByRole('button', { name: 'Finalizar treino' }));
        expect(sessions.feedback).not.toHaveBeenCalled();
        expect(sessions.finish).toHaveBeenCalledWith(SESSION);
    });

    it('carga só aceita número com vírgula ou ponto', () => {
        expect(parseLoad('42,5')).toBe(42.5);
        expect(parseLoad(' 40 ')).toBe(40);
        for (const text of ['', 'Infinity', '-5', '1e3', '4,', 'abc']) {
            expect(parseLoad(text)).toBeUndefined();
        }
    });
});

// DEV-0252: o estado de cada exercício tem forma e texto além da cor, e o leitor de tela anuncia cada um.
describe('estado de cada exercício (DEV-0252)', () => {
    const DONE_SETS = [1, 2, 3].map((setNumber) => ({
        id: `s${setNumber}`,
        setNumber,
        loadKg: 45,
        reps: 10,
    }));
    const twoExercises = (first: Partial<NonNullable<SessionView['items']>[number]> = {}): SessionView => {
        const session = view({}, first);
        return {
            ...session,
            items: [
                ...(session.items ?? []),
                {
                    position: 1,
                    exercise: { id: 'e-calf', name: 'Panturrilha' },
                    sets: 2,
                    repsMin: 15,
                    repsMax: 15,
                    loadKg: 20,
                    recorded: [],
                    last: [],
                },
            ],
        };
    };

    it('o feito tem o check e a etiqueta, o da vez diz "Agora", e o contador mostra quantos foram feitos', async () => {
        await renderScreen(api({}, twoExercises({ recorded: DONE_SETS })));

        expect(await screen.findByText('1 de 2 exercícios feitos')).toBeOnTheScreen();
        const done = screen.getByRole('button', { name: 'Agachamento livre, feito, 3 de 3 séries' });
        const current = screen.getByRole('button', { name: 'Panturrilha, agora, série 1 de 2' });
        // O nome do feito fica riscado e apagado; o cartão da vez tem a borda no destaque.
        expect(within(done).getByText('Agachamento livre')).toHaveStyle({
            textDecorationLine: 'line-through',
            color: colors.textSecondary,
        });
        expect(current).toHaveStyle({ borderColor: colors.accent });
        expect(done).not.toHaveStyle({ borderColor: colors.accent });
        expect(screen.getByText('Feito')).toBeOnTheScreen();
        expect(screen.getByText('Agora')).toBeOnTheScreen();
        // A forma, além da cor: o feito é um círculo cheio de confirmação, o da vez um anel no destaque.
        expect(screen.getByTestId('exercise-mark-done', { includeHiddenElements: true })).toHaveStyle({
            backgroundColor: colors.success,
        });
        expect(screen.getByTestId('exercise-mark-current', { includeHiddenElements: true })).toHaveStyle({
            borderColor: colors.accent,
        });
    });

    it('o a fazer tem o círculo vazio e o prescrito, e tocar nele leva ao exercício', async () => {
        const user = userEvent.setup();
        await renderScreen(api({}, twoExercises()));

        expect(await screen.findByText('0 de 2 exercícios feitos')).toBeOnTheScreen();
        expect(
            screen.getByRole('button', { name: 'Agachamento livre, agora, série 1 de 3' }),
        ).toBeOnTheScreen();
        const todo = screen.getByRole('button', { name: 'Panturrilha, a fazer, 2 × 15 · 20 kg' });
        expect(screen.getByText('A fazer')).toBeOnTheScreen();
        expect(screen.getByTestId('exercise-mark-todo', { includeHiddenElements: true })).toHaveStyle({
            borderColor: colors.controlBorder,
        });

        await user.press(todo);
        expect(screen.getByText('Exercício 2 de 2')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Panturrilha, agora, série 1 de 2' })).toBeOnTheScreen();
    });

    it('com um exercício só, a lista não aparece', async () => {
        await renderScreen(api());

        expect(await screen.findByText('Exercício 1 de 1')).toBeOnTheScreen();
        expect(screen.queryByText(/exercícios feitos/)).toBeNull();
    });

    it('o estado e o detalhe saem das séries registradas e do prescrito', () => {
        const item = { sets: 3, repsMin: 10, repsMax: 12, loadKg: 40, recorded: [] };
        expect(exerciseState(item, false)).toBe('todo');
        expect(exerciseState(item, true)).toBe('current');
        expect(exerciseState({ ...item, recorded: DONE_SETS }, true)).toBe('done');
        expect(exerciseState({ ...item, sets: 0 }, false)).toBe('todo');
        expect(exerciseDetail(item, 'todo')).toBe('3 × 10–12 · 40 kg');
        expect(exerciseDetail({ ...item, loadKg: null }, 'todo')).toBe('3 × 10–12');
        expect(exerciseDetail({ ...item, recorded: DONE_SETS.slice(0, 1) }, 'current')).toBe('série 2 de 3');
        expect(exerciseDetail({ ...item, recorded: DONE_SETS }, 'done')).toBe('3 de 3 séries');
    });
});

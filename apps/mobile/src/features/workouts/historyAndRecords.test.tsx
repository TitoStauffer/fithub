import { colors } from '@fithub/design-tokens';
import { render, screen, userEvent, waitFor, within } from '@testing-library/react-native';

import {
    ApiProblemError,
    type ClientEntitlement,
    type ExerciseRecords,
    type SessionHistoryPage,
    type SessionSummary,
} from '../../lib/api';
import { radius } from '../../ui';
import { PlanProvider } from '../plan/PlanProvider';
import { groupByMonth, HistoryScreen } from './HistoryScreen';
import { isoDate, matchingRecords, RecordsScreen } from './RecordsScreen';
import type { HistoryApi, SessionApi } from './workoutsApi';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'id-do-aparelho' }));

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

function summary(index: number, extra: Partial<SessionSummary> = {}): SessionSummary {
    return {
        id: `s-${index}`,
        planId: 'p-1',
        planName: 'ABC',
        divisionPosition: 0,
        divisionLetter: 'A',
        divisionName: 'Pernas',
        startedAt: '2026-11-24T12:00:00Z',
        finishedAt: '2026-11-24T13:00:00Z',
        setCount: 3,
        ...extra,
    };
}

function historyApi(overrides: Partial<HistoryApi> = {}): HistoryApi {
    return {
        history: jest.fn(async (page: number): Promise<SessionHistoryPage> => ({
            items:
                page === 0
                    ? Array.from({ length: 20 }, (_, index) => summary(index))
                    : [
                          summary(20, {
                              divisionLetter: 'B',
                              divisionName: undefined,
                              setCount: 1,
                              feeling: 4,
                          }),
                      ],
            total: 21,
            page,
            size: 20,
        })),
        records: jest.fn(async () => []),
        addRecord: jest.fn(async () => ({ id: 'r-1' })),
        searchExercises: jest.fn(async () => [{ id: 'e-squat', name: 'Agachamento livre' }]),
        ...overrides,
    };
}

const sessionApi: SessionApi = {
    view: jest.fn(async () => ({
        id: 's-0',
        divisionLetter: 'A',
        divisionName: 'Pernas',
        startedAt: '2026-11-24T12:00:00Z',
        comment: 'Joelho bem.',
        feeling: 3,
        items: [
            {
                position: 0,
                exercise: { id: 'e-squat', name: 'Agachamento livre' },
                alternatives: [{ id: 'e-press', name: 'Leg press' }],
                recorded: [
                    { id: 'x-1', setNumber: 1, loadKg: 40, reps: 10, exerciseId: 'e-squat' },
                    { id: 'x-2', setNumber: 2, loadKg: 120.5, reps: 12, exerciseId: 'e-press' },
                ],
            },
        ],
    })),
    record: jest.fn(),
    remove: jest.fn(),
    feedback: jest.fn(),
    finish: jest.fn(),
};

describe('histórico de treinos', () => {
    it('lista os treinos finalizados com paginação', async () => {
        const user = userEvent.setup();
        const api = historyApi();
        await render(<HistoryScreen api={api} sessionApi={sessionApi} onDone={jest.fn()} />);

        expect(await screen.findAllByText('Treino A — Pernas')).toHaveLength(20);
        expect(screen.getAllByText('24/11/2026 · ABC · 3 séries')).toHaveLength(20);
        await user.press(screen.getByRole('button', { name: 'Carregar mais' }));

        expect(api.history).toHaveBeenLastCalledWith(1, { division: undefined, exercise: undefined });
        expect(await screen.findByText('24/11/2026 · ABC · 1 série · Difícil')).toBeOnTheScreen();
        // A divisão B só apareceu na página 2; agora vira opção de filtro.
        expect(screen.getByRole('radio', { name: 'Treino B' })).toBeOnTheScreen();
        // Com tudo carregado, não há mais o que pedir.
        expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
    });

    it('o detalhe mostra as séries de cada exercício, o comentário e a sensação', async () => {
        const user = userEvent.setup();
        await render(<HistoryScreen api={historyApi()} sessionApi={sessionApi} onDone={jest.fn()} />);

        const items = await screen.findAllByRole('button', { name: /ABC, Treino A — Pernas/ });
        await user.press(items[0]!);

        expect(await screen.findByText('Série 1: 40 kg × 10')).toBeOnTheScreen();
        expect(screen.getByText('Série 2: 120,5 kg × 12 (Leg press)')).toBeOnTheScreen();
        expect(screen.getByText('Comentário: Joelho bem.')).toBeOnTheScreen();
        expect(screen.getByText('Sensação: Moderado')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Voltar ao histórico' }));
        expect(await screen.findAllByText('Treino A — Pernas')).toHaveLength(20);
    });

    it('agrupa por mês, com o cabeçalho de cada mês, e o mês que continua fica no mesmo grupo', async () => {
        const items = [
            summary(1, { startedAt: '2026-12-02T12:00:00Z' }),
            summary(2, { startedAt: '2026-11-29T12:00:00Z' }),
            summary(3, { startedAt: '2026-11-25T12:00:00Z' }),
        ];
        await render(
            <HistoryScreen
                api={historyApi({ history: jest.fn(async () => ({ items, total: 3, page: 0, size: 20 })) })}
                sessionApi={sessionApi}
                onDone={jest.fn()}
            />,
        );

        expect(await screen.findByRole('header', { name: 'Dezembro de 2026' })).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Novembro de 2026' })).toBeOnTheScreen();
        expect(groupByMonth(items).map((group) => [group.title, group.items.length])).toEqual([
            ['Dezembro de 2026', 1],
            ['Novembro de 2026', 2],
        ]);
    });

    it('filtra pela divisão na API e volta a todos', async () => {
        const user = userEvent.setup();
        const history = jest.fn(async (_page: number, filter?: { division?: string }) => ({
            items:
                filter?.division === 'B'
                    ? [summary(9, { divisionLetter: 'B', divisionName: 'Costas' })]
                    : [summary(1), summary(2, { divisionLetter: 'B', divisionName: 'Costas' })],
            total: filter?.division === 'B' ? 1 : 2,
            page: 0,
            size: 20,
        }));
        await render(
            <HistoryScreen api={historyApi({ history })} sessionApi={sessionApi} onDone={jest.fn()} />,
        );

        await user.press(await screen.findByRole('radio', { name: 'Treino B' }));

        expect(history).toHaveBeenLastCalledWith(0, { division: 'B', exercise: undefined });
        await waitFor(() => expect(screen.queryByText('Treino A — Pernas')).toBeNull());
        expect(screen.getByText('Treino B — Costas')).toBeOnTheScreen();
        expect(screen.getByRole('radio', { name: 'Treino B' })).toBeChecked();
        // Com o filtro, as outras divisões continuam como opção.
        await user.press(screen.getByRole('radio', { name: 'Todos' }));
        expect(history).toHaveBeenLastCalledWith(0, { division: undefined, exercise: undefined });
        expect(await screen.findByText('Treino A — Pernas')).toBeOnTheScreen();
    });

    it('trocado o filtro, a lista anterior some até a nova chegar', async () => {
        const user = userEvent.setup();
        let deliver: (page: SessionHistoryPage) => void = () => undefined;
        const history = jest.fn((_page: number, filter?: { division?: string }) =>
            filter?.division
                ? new Promise<SessionHistoryPage>((resolve) => {
                      deliver = resolve;
                  })
                : Promise.resolve({
                      items: [summary(1), summary(2, { divisionLetter: 'B', divisionName: 'Costas' })],
                      total: 2,
                      page: 0,
                      size: 20,
                  }),
        );
        await render(
            <HistoryScreen api={historyApi({ history })} sessionApi={sessionApi} onDone={jest.fn()} />,
        );

        await user.press(await screen.findByRole('radio', { name: 'Treino B' }));

        expect(await screen.findByText('Carregando o histórico…')).toBeOnTheScreen();
        expect(screen.queryByText('Treino A — Pernas')).toBeNull();
        deliver({
            items: [summary(9, { divisionLetter: 'B', divisionName: 'Costas' })],
            total: 1,
            page: 0,
            size: 20,
        });
        expect(await screen.findByText('Treino B — Costas')).toBeOnTheScreen();
    });

    it('a página seguinte que chega depois da troca de filtro não entra na lista nova', async () => {
        const user = userEvent.setup();
        let deliverLate: (page: SessionHistoryPage) => void = () => undefined;
        const history = jest.fn((page: number, filter?: { division?: string }) => {
            if (page === 1)
                return new Promise<SessionHistoryPage>((resolve) => {
                    deliverLate = resolve;
                });
            return Promise.resolve(
                filter?.division === 'B'
                    ? {
                          items: [summary(9, { divisionLetter: 'B', divisionName: 'Costas' })],
                          total: 2,
                          page: 0,
                          size: 20,
                      }
                    : {
                          items: [summary(1), summary(2, { divisionLetter: 'B', divisionName: 'Costas' })],
                          total: 3,
                          page: 0,
                          size: 20,
                      },
            );
        });
        await render(
            <HistoryScreen api={historyApi({ history })} sessionApi={sessionApi} onDone={jest.fn()} />,
        );

        await user.press(await screen.findByRole('button', { name: 'Carregar mais' }));
        await user.press(screen.getByRole('radio', { name: 'Treino B' }));
        expect(await screen.findByText('Treino B — Costas')).toBeOnTheScreen();
        deliverLate({ items: [summary(3, { divisionName: 'Antiga' })], total: 3, page: 1, size: 20 });

        // Com a resposta atrasada processada, o botão do filtro B volta a dizer Carregar mais.
        expect(await screen.findByRole('button', { name: 'Carregar mais' })).toBeOnTheScreen();
        expect(screen.queryByText('Treino A — Antiga')).toBeNull();
        expect(screen.getAllByRole('button', { name: /Treino B — Costas/ })).toHaveLength(1);
    });

    it('busca pelo exercício na API a partir de 2 letras e avisa quando nada bate', async () => {
        const user = userEvent.setup();
        const history = jest.fn(async (_page: number, filter?: { exercise?: string }) =>
            filter?.exercise
                ? { items: [], total: 0, page: 0, size: 20 }
                : { items: [summary(1)], total: 1, page: 0, size: 20 },
        );
        await render(
            <HistoryScreen api={historyApi({ history })} sessionApi={sessionApi} onDone={jest.fn()} />,
        );
        await screen.findByText('Treino A — Pernas');

        await user.type(screen.getByLabelText('Buscar exercício'), 's');
        await new Promise((resolve) => setTimeout(resolve, 500));
        expect(history).toHaveBeenCalledTimes(1);

        await user.type(screen.getByLabelText('Buscar exercício'), 'up');
        await waitFor(() =>
            expect(history).toHaveBeenLastCalledWith(0, { division: undefined, exercise: 'sup' }),
        );
        expect(await screen.findByText('Nenhum treino com esse filtro.')).toBeOnTheScreen();
        expect(screen.queryByText('Você ainda não finalizou nenhum treino.')).toBeNull();
    });

    it('sem treinos finalizados, avisa', async () => {
        await render(
            <HistoryScreen
                api={historyApi({
                    history: jest.fn(async () => ({ items: [], total: 0, page: 0, size: 20 })),
                })}
                sessionApi={sessionApi}
                onDone={jest.fn()}
            />,
        );

        expect(await screen.findByText('Você ainda não finalizou nenhum treino.')).toBeOnTheScreen();
        expect(screen.getByTestId('illustration-history', { includeHiddenElements: true })).toBeOnTheScreen();
    });
});

const RECORDS: ExerciseRecords[] = [
    {
        exerciseId: 'e-squat',
        exerciseName: 'Agachamento livre',
        maxLoad: {
            valueKg: 110,
            loadKg: 110,
            reps: 1,
            date: '2026-11-20',
            source: 'MANUAL',
            sourceId: 'r-1',
        },
        estimatedOneRepMax: {
            valueKg: 115.5,
            loadKg: 99,
            reps: 5,
            date: '2026-11-24',
            source: 'SET',
            sourceId: 'x-1',
        },
        previousMaxLoads: [
            { valueKg: 100, loadKg: 100, reps: 3, date: '2026-11-14', source: 'SET', sourceId: 'x-0' },
            { valueKg: 95, loadKg: 95, reps: 5, date: '2026-10-31', source: 'SET', sourceId: 'x-00' },
            { valueKg: 90, loadKg: 90, reps: 5, date: '2026-10-10', source: 'MANUAL', sourceId: 'r-0' },
        ],
    },
    {
        exerciseId: 'e-bench',
        exerciseName: 'Supino reto',
        maxLoad: { valueKg: 60, loadKg: 60, reps: 6, date: '2026-12-01', source: 'SET', sourceId: 'x-9' },
        previousMaxLoads: [],
    },
];

describe('recordes', () => {
    it('um cartão por exercício com o melhor atual e as marcas anteriores resumidas', async () => {
        await render(
            <RecordsScreen api={historyApi({ records: jest.fn(async () => RECORDS) })} onDone={jest.fn()} />,
        );

        expect(await screen.findByText('Agachamento livre')).toBeOnTheScreen();
        expect(screen.getByText('110 kg')).toBeOnTheScreen();
        expect(screen.getByText('115,5 kg')).toBeOnTheScreen();
        expect(screen.getByText('em 20/11/2026')).toBeOnTheScreen();
        // Só as duas mais novas no resumo; a primeira marca diz que é a primeira.
        expect(screen.getByText('Antes: 100 kg (14/11/2026), 95 kg (31/10/2026)')).toBeOnTheScreen();
        expect(screen.getByText('Primeira marca')).toBeOnTheScreen();
        expect(screen.queryByText(/lançado à mão/)).toBeNull();
    });

    it('o cartão tem o fundo e os cantos de cartão, e só a maior carga fica em destaque', async () => {
        await render(
            <RecordsScreen api={historyApi({ records: jest.fn(async () => RECORDS) })} onDone={jest.fn()} />,
        );

        expect(await screen.findByTestId('record-card-e-squat')).toHaveStyle({
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
        });
        expect(screen.getByTestId('record-best-e-squat')).toHaveStyle({ backgroundColor: colors.accentSoft });
        expect(screen.getByTestId('record-orm-e-squat')).not.toHaveStyle({
            backgroundColor: colors.accentSoft,
        });
    });

    it('tocar no cartão abre o histórico do exercício com a data e a origem de cada marca', async () => {
        const user = userEvent.setup();
        await render(
            <RecordsScreen api={historyApi({ records: jest.fn(async () => RECORDS) })} onDone={jest.fn()} />,
        );

        const card = await screen.findByRole('button', { name: /^Agachamento livre, / });
        expect(card).toBeCollapsed();
        await user.press(card);

        expect(card).toBeExpanded();
        expect(
            screen.getByText('Maior carga: 110 kg — 1 × 110 kg em 20/11/2026, lançado à mão'),
        ).toBeOnTheScreen();
        expect(
            screen.getByText('1RM estimado: 115,5 kg — 5 × 99 kg em 24/11/2026, registrada no treino'),
        ).toBeOnTheScreen();
        expect(screen.getByText('Marcas anteriores')).toBeOnTheScreen();
        expect(screen.getByText('90 kg — 5 × 90 kg em 10/10/2026, lançado à mão')).toBeOnTheScreen();
        expect(screen.queryByText(/^Antes:/)).toBeNull();

        await user.press(screen.getByRole('button', { name: /^Supino reto, / }));
        expect(screen.getByText('Primeira marca deste exercício.')).toBeOnTheScreen();
        // Um aberto por vez: o do agachamento fechou.
        expect(screen.queryByText('Marcas anteriores')).toBeNull();
        // Tocar de novo fecha e volta ao resumo.
        await user.press(screen.getByRole('button', { name: /^Supino reto, / }));
        expect(screen.queryByText('Primeira marca deste exercício.')).toBeNull();
        expect(screen.getByText('Primeira marca')).toBeOnTheScreen();
    });

    it('o leitor de tela lê os melhores valores no botão, e o histórico aberto fica fora dele', async () => {
        const user = userEvent.setup();
        await render(
            <RecordsScreen api={historyApi({ records: jest.fn(async () => RECORDS) })} onDone={jest.fn()} />,
        );

        const card = await screen.findByRole('button', {
            name: 'Agachamento livre, maior carga 110 kg, 1RM estimado 115,5 kg, Antes: 100 kg (14/11/2026), 95 kg (31/10/2026)',
        });
        await user.press(card);

        expect(
            screen.getByRole('button', {
                name: 'Agachamento livre, maior carga 110 kg, 1RM estimado 115,5 kg',
            }),
        ).toBeExpanded();
        // O rótulo do botão engole o texto de dentro: cada marca precisa estar fora dele para ser lida.
        expect(screen.getByText('Marcas anteriores')).toBeOnTheScreen();
        expect(within(card).queryByText('Marcas anteriores')).toBeNull();
        expect(within(card).queryByText(/^90 kg — /)).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Supino reto, maior carga 60 kg, Primeira marca' }),
        ).toBeOnTheScreen();
    });

    it('a busca filtra os cartões pelo nome, sem acento nem maiúscula', async () => {
        const user = userEvent.setup();
        await render(
            <RecordsScreen api={historyApi({ records: jest.fn(async () => RECORDS) })} onDone={jest.fn()} />,
        );

        await user.type(await screen.findByLabelText('Buscar exercício'), 'SUPINO');
        expect(screen.queryByText('Agachamento livre')).toBeNull();
        expect(screen.getByText('Supino reto')).toBeOnTheScreen();

        await user.clear(screen.getByLabelText('Buscar exercício'));
        await user.type(screen.getByLabelText('Buscar exercício'), 'remada');
        expect(screen.getByText('Nenhum exercício com esse nome.')).toBeOnTheScreen();
        expect(matchingRecords(RECORDS, ' agáchamento ').map((record) => record.exerciseId)).toEqual([
            'e-squat',
        ]);
        expect(matchingRecords(RECORDS, '')).toHaveLength(2);
    });

    it('lança o recorde manual e ele aparece marcado como manual', async () => {
        const user = userEvent.setup();
        const records = jest
            .fn<Promise<ExerciseRecords[]>, []>()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce(RECORDS);
        const api = historyApi({ records });
        await render(<RecordsScreen api={api} now={new Date(2026, 10, 24, 12)} onDone={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Lançar recorde' }));
        await user.type(screen.getByLabelText('Buscar exercício'), 'agach');
        await user.press(screen.getByRole('button', { name: 'Buscar' }));
        await user.press(await screen.findByRole('button', { name: 'Escolher Agachamento livre' }));
        await user.type(screen.getByLabelText('Carga (kg)'), '110');
        await user.type(screen.getByLabelText('Repetições'), '1');
        const date = screen.getByLabelText('Data (dd/mm/aaaa)');
        expect(date).toHaveDisplayValue('24/11/2026');
        await user.clear(date);
        await user.type(date, '20/11/2026');
        await user.press(screen.getByRole('button', { name: 'Salvar recorde' }));

        expect(api.addRecord).toHaveBeenCalledWith({
            exerciseId: 'e-squat',
            loadKg: 110,
            reps: 1,
            performedOn: '2026-11-20',
        });
        expect(await screen.findByText('Recorde lançado.')).toBeOnTheScreen();
        await user.press(await screen.findByRole('button', { name: /^Agachamento livre, / }));
        expect(screen.getByText(/^Maior carga: .*lançado à mão/)).toBeOnTheScreen();
    });

    it('a validação da API aparece no campo e o digitado fica', async () => {
        const user = userEvent.setup();
        const api = historyApi({
            addRecord: jest.fn(async () => {
                throw new ApiProblemError(400, 'Um ou mais campos são inválidos.', {
                    performedOn: 'A data não pode ser no futuro.',
                });
            }),
        });
        await render(<RecordsScreen api={api} now={new Date(2026, 10, 24, 12)} onDone={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Lançar recorde' }));
        await user.type(screen.getByLabelText('Buscar exercício'), 'agach');
        await user.press(screen.getByRole('button', { name: 'Buscar' }));
        await user.press(await screen.findByRole('button', { name: 'Escolher Agachamento livre' }));
        await user.type(screen.getByLabelText('Carga (kg)'), '100');
        await user.type(screen.getByLabelText('Repetições'), '1');
        await user.press(screen.getByRole('button', { name: 'Salvar recorde' }));

        expect(await screen.findByText('A data não pode ser no futuro.')).toBeOnTheScreen();
        expect(screen.getByLabelText('Carga (kg)')).toHaveDisplayValue('100');
    });

    it('sem exercício ou com a data fora do formato, não envia', async () => {
        const user = userEvent.setup();
        const api = historyApi();
        await render(<RecordsScreen api={api} onDone={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Lançar recorde' }));
        const date = screen.getByLabelText('Data (dd/mm/aaaa)');
        await user.clear(date);
        await user.type(date, '2026-11-20');
        await user.press(screen.getByRole('button', { name: 'Salvar recorde' }));

        await waitFor(() => expect(screen.getByText('Escolha o exercício.')).toBeOnTheScreen());
        expect(screen.getByText('Use a data no formato dd/mm/aaaa.')).toBeOnTheScreen();
        expect(api.addRecord).not.toHaveBeenCalled();
        expect(isoDate('20/11/2026')).toBe('2026-11-20');
        expect(isoDate('2026-11-20')).toBeUndefined();
    });
});

describe('recordes no plano grátis (DEV-0237)', () => {
    const plan = (entitlement: ClientEntitlement) => ({ fetchEntitlement: async () => entitlement });

    it('no lugar de "Lançar recorde", mostra que é do Plus; os recordes dos treinos continuam', async () => {
        await render(
            <PlanProvider api={plan({ plan: 'FREE', linkedUntil: null })}>
                <RecordsScreen
                    api={historyApi({ records: jest.fn(async () => RECORDS) })}
                    onDone={jest.fn()}
                />
            </PlanProvider>,
        );

        expect(
            await screen.findByLabelText(
                'Disponível no Plus. Lançar recorde à mão, além dos que vêm dos treinos registrados.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Lançar recorde' })).toBeNull();
        expect(await screen.findByText('Agachamento livre')).toBeOnTheScreen();
    });

    it('no Plus, o botão continua', async () => {
        await render(
            <PlanProvider api={plan({ plan: 'PLUS', reason: 'LINKED', linkedUntil: '2027-02-28' })}>
                <RecordsScreen
                    api={historyApi({ records: jest.fn(async () => RECORDS) })}
                    onDone={jest.fn()}
                />
            </PlanProvider>,
        );

        expect(await screen.findByRole('button', { name: 'Lançar recorde' })).toBeOnTheScreen();
        expect(screen.queryByText('Disponível no Plus')).toBeNull();
    });
});

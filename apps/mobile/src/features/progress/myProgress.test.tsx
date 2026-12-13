import { render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';

import { OfflineError, type BodySeries, type DietProgress, type TrainingProgress } from '../../lib/api';
import { exerciseDetail, rankExercises } from './ExercisePicker';
import { MyProgressScreen, type ProgressSection } from './MyProgressScreen';
import { bodySummaries, periodStart, type PeriodWeeks, type ProgressApi } from './progressApi';

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

const NOW = new Date(2026, 10, 25, 12);

const TRAINING: TrainingProgress = {
    adherence: { done: 5, expected: 6.5, percent: 76.9, weeks: [] },
    exercises: [
        {
            exerciseId: 'e1',
            name: 'Supino reto',
            points: [
                { date: '2026-11-03', maxLoadKg: 40, volumeKg: 1200 },
                { date: '2026-11-10', maxLoadKg: 42.5, volumeKg: 1275 },
            ],
        },
        {
            exerciseId: 'e2',
            name: 'Agachamento',
            points: [{ date: '2026-11-04', maxLoadKg: 60, volumeKg: 1800 }],
        },
        { exerciseId: 'e3', name: 'Prancha', points: [] },
    ],
};

const DIET: DietProgress = { adherence: { done: 3, prescribed: 8, percent: 37.5, days: [] } };

const BODY: BodySeries = {
    weightKg: [
        { date: '2026-10-01', value: 72.5 },
        { date: '2026-11-01', value: 71 },
    ],
    circumferences: { waist: [{ date: '2026-11-01', value: 70.5 }] },
    bodyFat: [
        {
            origin: 'NAVY',
            points: [
                { date: '2026-10-01', value: 25 },
                { date: '2026-11-01', value: 25.4 },
            ],
        },
        { origin: 'BIOIMPEDANCE', points: [{ date: '2026-11-01', value: 24.8 }] },
    ],
};

function fakeApi(overrides: Partial<ProgressApi> = {}): ProgressApi {
    return {
        training: jest.fn(async () => TRAINING),
        diet: jest.fn(async () => DIET),
        body: jest.fn(async () => BODY),
        ...overrides,
    };
}

/** Uma seção da Evolução (DEV-0250) com o período guardado fora dela, como na aba. */
function Section({
    api,
    section,
    onRecords = jest.fn(),
    onAssessment = jest.fn(),
    onCompare = jest.fn(),
}: {
    api: ProgressApi;
    section: ProgressSection;
    onRecords?: () => void;
    onAssessment?: () => void;
    onCompare?: () => void;
}) {
    const [weeks, setWeeks] = useState<PeriodWeeks>(4);
    return (
        <MyProgressScreen
            api={api}
            section={section}
            now={NOW}
            weeks={weeks}
            onWeeks={setWeeks}
            onRecords={onRecords}
            onAssessment={onAssessment}
            onCompare={onCompare}
        />
    );
}

/** As três seções juntas, para conferir o conteúdo de cada uma. */
function renderScreen(api: ProgressApi, onRecords = jest.fn()) {
    return render(
        <>
            <Section api={api} section="training" onRecords={onRecords} />
            <Section api={api} section="diet" />
            <Section api={api} section="body" />
        </>,
    );
}

describe('tendências (DEV-0200)', () => {
    it('a carga e o peso com dois valores ou mais ganham o valor atual, a variação e o gráfico', async () => {
        await renderScreen(fakeApi());

        expect(await screen.findByText('Carga máxima')).toBeOnTheScreen();
        expect(screen.getByLabelText('Carga máxima: de 40 para 42,5 kg')).toBeOnTheScreen();
        expect(screen.getByText('(+2,5 kg no período)')).toBeOnTheScreen();
        expect(await screen.findByLabelText('Peso: de 72,5 para 71 kg')).toBeOnTheScreen();
        expect(screen.getByText('(−1,5 kg no período)')).toBeOnTheScreen();
    });

    it('com um valor só não há tendência', async () => {
        const user = userEvent.setup();
        await renderScreen(
            fakeApi({ body: jest.fn(async () => ({ weightKg: [{ date: '2026-11-01', value: 70 }] })) }),
        );

        await user.press(await screen.findByRole('button', { name: 'Exercício: Supino reto' }));
        await user.press(
            screen.getByRole('button', { name: 'Agachamento, 1 treino · último em 04/11/2026' }),
        );
        expect(screen.queryByText('Carga máxima')).not.toBeOnTheScreen();
        expect(await screen.findByText('Peso: 70 kg (uma medição)')).toBeOnTheScreen();
        expect(screen.queryByLabelText(/^Peso: de/)).not.toBeOnTheScreen();
    });
});

describe('Minha evolução (DEV-0096)', () => {
    it('mostra o treino, a dieta e o corpo, com o atalho para os recordes', async () => {
        const user = userEvent.setup();
        const onRecords = jest.fn();
        await renderScreen(fakeApi(), onRecords);

        expect(await screen.findByText('Aderência: 5 de 6,5 treinos esperados (76,9%)')).toBeOnTheScreen();
        // O mais treinado vem escolhido; o exercício sem treino no período não aparece na escolha.
        // O seletor substitui a lista empilhada: os exercícios não aparecem mais como opções na tela.
        expect(screen.queryByRole('checkbox', { name: 'Agachamento' })).toBeNull();
        expect(screen.queryByText('Agachamento')).toBeNull();
        await user.press(screen.getByRole('button', { name: 'Exercício: Supino reto' }));
        expect(screen.getByText('Mais treinados')).toBeOnTheScreen();
        // DEV-0339: a lista curta do seletor não quica no iPhone; rola só quando passa da altura.
        expect(screen.getByTestId('exercise-options').props.alwaysBounceVertical).toBe(false);
        expect(
            screen
                .getAllByRole('button', { name: / · último em / })
                .map((option) => option.props.accessibilityLabel),
        ).toEqual([
            'Supino reto, 2 treinos · último em 10/11/2026',
            'Agachamento, 1 treino · último em 04/11/2026',
        ]);
        await user.press(screen.getByRole('button', { name: 'Fechar' }));
        expect(screen.getByText('10/11/2026: 42,5 kg, volume 1275 kg')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Exercício: Supino reto' }));
        await user.press(
            screen.getByRole('button', { name: 'Agachamento, 1 treino · último em 04/11/2026' }),
        );
        expect(screen.getByText('04/11/2026: 60 kg, volume 1800 kg')).toBeOnTheScreen();
        expect(screen.queryByText('10/11/2026: 42,5 kg, volume 1275 kg')).toBeNull();

        expect(await screen.findByText('Aderência: 3 de 8 refeições (37,5%)')).toBeOnTheScreen();

        expect(await screen.findByText('Peso: 72,5 kg → 71 kg (−1,5 kg)')).toBeOnTheScreen();
        expect(screen.getByText('Cintura: 70,5 cm (uma medição)')).toBeOnTheScreen();
        // Cada método de % de gordura tem a sua linha e a sua variação (BR-12).
        expect(screen.getByText('% de gordura (Marinha): 25 % → 25,4 % (+0,4 %)')).toBeOnTheScreen();
        expect(screen.getByText('% de gordura (Bioimpedância): 24,8 % (uma medição)')).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Ver recordes' }));
        expect(onRecords).toHaveBeenCalled();
    });

    it('cada seção troca o próprio período, sem pedir o dado das outras (DEV-0250)', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<Section api={api} section="training" />);
        await screen.findByText('Aderência: 5 de 6,5 treinos esperados (76,9%)');
        expect(api.training).toHaveBeenLastCalledWith('2026-10-29');

        await user.press(screen.getByRole('checkbox', { name: '12 semanas' }));
        await screen.findByText('Aderência: 5 de 6,5 treinos esperados (76,9%)');
        expect(api.training).toHaveBeenLastCalledWith('2026-09-03');
        // A seção do treino não pede a dieta nem o corpo, nem mostra os blocos deles.
        expect(api.diet).not.toHaveBeenCalled();
        expect(api.body).not.toHaveBeenCalled();
        expect(screen.queryByLabelText('Dieta')).toBeNull();
        expect(screen.queryByLabelText('Corpo')).toBeNull();
    });

    it('a dieta tem o período dela', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        await render(<Section api={api} section="diet" />);
        await screen.findByText('Aderência: 3 de 8 refeições (37,5%)');

        await user.press(screen.getByRole('checkbox', { name: '8 semanas' }));
        await screen.findByText('Aderência: 3 de 8 refeições (37,5%)');
        expect(api.diet).toHaveBeenLastCalledWith('2026-10-01');
        expect(api.training).not.toHaveBeenCalled();
    });

    it('o corpo é de todo o histórico, sem período, e leva à avaliação online e à comparação de fotos', async () => {
        const user = userEvent.setup();
        const api = fakeApi();
        const onAssessment = jest.fn();
        const onCompare = jest.fn();
        await render(<Section api={api} section="body" onAssessment={onAssessment} onCompare={onCompare} />);

        expect(await screen.findByText('Peso: 72,5 kg → 71 kg (−1,5 kg)')).toBeOnTheScreen();
        expect(screen.queryByLabelText('Período')).toBeNull();
        expect(api.training).not.toHaveBeenCalled();
        await user.press(screen.getByRole('button', { name: 'Avaliação online' }));
        expect(onAssessment).toHaveBeenCalledTimes(1);
        await user.press(screen.getByRole('button', { name: 'Comparar fotos' }));
        expect(onCompare).toHaveBeenCalledTimes(1);
    });

    // DEV-0191: ficha publicada há poucos dias espera menos de 1 treino no período (1 divisão × 1 dia / 7).
    function withAdherence(done: number, expected: number, percent: number) {
        return fakeApi({
            training: jest.fn(async () => ({
                ...TRAINING,
                adherence: { done, expected, percent, weeks: [] },
            })),
        });
    }

    it('com menos de 1 treino esperado, diz que a ficha é recente, sem fração nem percentual', async () => {
        await renderScreen(withAdherence(0, 0.1, 0));

        expect(
            await screen.findByText(
                'Ficha publicada há pouco: a aderência aparece a partir da primeira semana.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByText(/treinos esperados/)).toBeNull();
        // A aderência da dieta continua com o percentual dela.
        expect(await screen.findByText('Aderência: 3 de 8 refeições (37,5%)')).toBeOnTheScreen();
    });

    it('com 1 treino esperado, mostra o número e o percentual', async () => {
        await renderScreen(withAdherence(1, 1, 100));

        expect(await screen.findByText('Aderência: 1 de 1 treinos esperados (100%)')).toBeOnTheScreen();
        expect(screen.queryByText(/Ficha publicada há pouco/)).toBeNull();
    });

    it('sem ficha, sem plano e sem avaliação, cada bloco diz o que falta', async () => {
        await renderScreen(
            fakeApi({
                training: jest.fn(async () => ({
                    adherence: { done: 0, expected: 0, weeks: [] },
                    exercises: [],
                })),
                diet: jest.fn(async () => ({ adherence: { done: 0, prescribed: 0, days: [] } })),
                body: jest.fn(async () => ({ weightKg: [], circumferences: {}, bodyFat: [] })),
            }),
        );

        expect(
            await screen.findByText('Sem ficha no período. A aderência aparece com a ficha publicada.'),
        ).toBeOnTheScreen();
        expect(screen.getByText('Nenhum treino finalizado no período.')).toBeOnTheScreen();
        expect(
            await screen.findByText(
                'Sem plano alimentar no período. A aderência aparece com o plano publicado.',
            ),
        ).toBeOnTheScreen();
        expect(
            await screen.findByText('Nenhuma avaliação ainda. Faça a avaliação online para acompanhar.'),
        ).toBeOnTheScreen();
        expect(
            screen.getByTestId('illustration-assessment', { includeHiddenElements: true }),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    });

    it('sem conexão, avisa no bloco e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        const diet = jest
            .fn<Promise<DietProgress>, [string]>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValue(DIET);
        await renderScreen(fakeApi({ diet }));

        expect(
            await screen.findByText('Sem conexão com o FitHub. Confira a internet e tente de novo.'),
        ).toBeOnTheScreen();
        // O erro da dieta não derruba os outros blocos.
        expect(await screen.findByText('Aderência: 5 de 6,5 treinos esperados (76,9%)')).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Aderência: 3 de 8 refeições (37,5%)')).toBeOnTheScreen();
        expect(
            screen.queryByText('Sem conexão com o FitHub. Confira a internet e tente de novo.'),
        ).toBeNull();
    });

    it('o período começa no dia certo e a medida sem valor não aparece', () => {
        expect(periodStart(NOW, 4)).toBe('2026-10-29');
        expect(periodStart(NOW, 8)).toBe('2026-10-01');
        expect(
            bodySummaries({
                weightKg: [
                    { date: '2026-10-01', value: 70 },
                    { date: '2026-11-01', value: 70 },
                ],
                circumferences: { hip: [{ date: '2026-10-01' }] },
                bodyFat: [],
            }),
        ).toEqual([{ label: 'Peso', text: '70 kg → 70 kg (0 kg)' }]);
    });
});

describe('seletor de exercício da evolução (DEV-0254)', () => {
    it('a busca filtra pelo nome, sem acento nem maiúscula, e avisa quando nada bate', async () => {
        const user = userEvent.setup();
        await render(<Section api={fakeApi()} section="training" />);

        await user.press(await screen.findByRole('button', { name: 'Exercício: Supino reto' }));
        await user.type(screen.getByLabelText('Buscar exercício'), 'AGACH');

        expect(screen.getByText('Resultados')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: /^Supino reto, / })).toBeNull();
        await user.press(
            screen.getByRole('button', { name: 'Agachamento, 1 treino · último em 04/11/2026' }),
        );
        expect(screen.getByRole('button', { name: 'Exercício: Agachamento' })).toBeOnTheScreen();

        // Reaberta, a busca começa vazia.
        await user.press(screen.getByRole('button', { name: 'Exercício: Agachamento' }));
        expect(screen.getByLabelText('Buscar exercício')).toHaveDisplayValue('');
        await user.type(screen.getByLabelText('Buscar exercício'), 'remada');
        expect(screen.getByText('Nenhum exercício com esse nome.')).toBeOnTheScreen();
    });

    it('os mais treinados primeiro; no empate, o treinado mais recente, depois o nome', () => {
        const ranked = rankExercises([
            { exerciseId: 'a', name: 'Remada baixa', points: [{ date: '2026-11-02' }] },
            { exerciseId: 'b', name: 'Remada alta', points: [{ date: '2026-11-02' }] },
            { exerciseId: 'c', name: 'Supino', points: [{ date: '2026-11-01' }, { date: '2026-11-03' }] },
            { exerciseId: 'd', name: 'Leg press', points: [{ date: '2026-11-05' }] },
        ]);

        expect(ranked.map((each) => each.exerciseId)).toEqual(['c', 'd', 'b', 'a']);
        expect(exerciseDetail(ranked[0]!)).toBe('2 treinos · último em 03/11/2026');
    });
});

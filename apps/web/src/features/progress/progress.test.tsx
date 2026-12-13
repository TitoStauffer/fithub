import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { ClientProgressSection } from './ClientProgressSection';
import { chartCoordinates } from './chartGeometry';
import { periodStart } from './progressPeriod';
import type { BodySeries } from '@/lib/clientApi';

import { bodyFatCard, matchesExercise, monthStart, weightCard } from './progressSummary';

const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const NOW = new Date(2026, 10, 25, 12);
const PROGRESS = `http://localhost:8083/clients/${CLIENT}/progress/training`;
const RECORDS = `http://localhost:8083/clients/${CLIENT}/records`;
const SERIES = `http://localhost:8082/professionals/me/clients/${CLIENT}/assessments/series`;
const HEALTH = `http://localhost:8085/clients/${CLIENT}/health/summary?period=week`;

// `pending`: a resposta não volta, para ver a tela enquanto carrega.
type Reply = { status: number; body?: unknown; pending?: boolean };
let replies: Map<string, Reply>;
let requested: string[];

beforeEach(() => {
    replies = new Map();
    requested = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            requested.push(url);
            const reply = replies.get(url);
            if (!reply) return Promise.reject(new Error(`rota inesperada: ${url}`));
            if (reply.pending) return new Promise<Response>(() => undefined);
            return Promise.resolve(
                new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
                    status: reply.status,
                    headers: { 'Content-Type': 'application/json' },
                }),
            );
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function renderSection() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('personal') })}>
                <ClientProgressSection clientId={CLIENT} now={NOW} />
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const PROGRESS_BODY = {
    from: '2026-10-29',
    to: '2026-11-25',
    adherence: {
        done: 5,
        expected: 6.5,
        percent: 76.9,
        weeks: [
            { start: '2026-10-29', end: '2026-11-04', done: 2, expected: 3 },
            { start: '2026-11-05', end: '2026-11-11', done: 3, expected: 3.5 },
        ],
    },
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

const SERIES_BODY = {
    weightKg: [
        { date: '2026-10-01', value: 72.5 },
        { date: '2026-11-01', value: 71 },
    ],
    circumferences: { waist: [{ date: '2026-11-01', value: 70.5 }] },
    bodyFat: [
        { origin: 'NAVY', points: [{ date: '2026-10-01', value: 25 }] },
        { origin: 'BIOIMPEDANCE', points: [{ date: '2026-11-01', value: 24.8 }] },
    ],
};

function withData() {
    replies.set(`${PROGRESS}?from=2026-10-29`, { status: 200, body: PROGRESS_BODY });
    replies.set(`${PROGRESS}?from=2026-10-01`, {
        status: 200,
        body: { ...PROGRESS_BODY, from: '2026-10-01' },
    });
    replies.set(RECORDS, {
        status: 200,
        body: [
            {
                exerciseId: 'e1',
                exerciseName: 'Supino reto',
                maxLoad: { date: '2026-11-10', loadKg: 42.5, reps: 8, valueKg: 42.5, source: 'SET' },
                estimatedOneRepMax: {
                    date: '2026-11-10',
                    loadKg: 42.5,
                    reps: 8,
                    valueKg: 53.8,
                    source: 'SET',
                },
            },
            {
                // Lançado à mão pelo aluno (DEV-0158).
                exerciseId: 'e3',
                exerciseName: 'Remada curvada',
                maxLoad: { date: '2026-11-12', loadKg: 50, reps: 5, valueKg: 50, source: 'MANUAL' },
                estimatedOneRepMax: {
                    date: '2026-11-12',
                    loadKg: 50,
                    reps: 5,
                    valueKg: 58.3,
                    source: 'MANUAL',
                },
            },
        ],
    });
    replies.set(SERIES, { status: 200, body: SERIES_BODY });
}

const MONTH = `${PROGRESS}?from=2026-11-01`;

function withMonth(done = 4, expected = 8, percent = 50) {
    replies.set(MONTH, {
        status: 200,
        body: { ...PROGRESS_BODY, from: '2026-11-01', adherence: { done, expected, percent, weeks: [] } },
    });
}

const summary = () => screen.getByRole('list', { name: 'Resumo' });
const card = (label: string) =>
    within(summary())
        .getAllByRole('listitem')
        .find((item) => item.firstChild?.textContent === label)!;
const openTab = (name: string) => userEvent.click(screen.getByRole('tab', { name }));

describe('evolução do aluno em painel (DEV-0094, DEV-0265)', () => {
    it('resumo no topo e as abas Corpo, Treino, Recordes e Saúde', async () => {
        withData();
        withMonth();
        renderSection();

        // Cartões: peso, % de gordura (o método mais recente), treinos no mês e aderência do período.
        await waitFor(() => expect(card('Peso')).toHaveTextContent('71 kg'));
        expect(card('Peso')).toHaveTextContent('Peso71 kgMedido em 01/11/2026');
        expect(card('% de gordura')).toHaveTextContent(
            '% de gordura24,8%Bioimpedância · medido em 01/11/2026',
        );
        await waitFor(() =>
            expect(card('Treinos no mês')).toHaveTextContent('Treinos no mês4de 8 esperados'),
        );
        expect(card('Aderência à ficha')).toHaveTextContent('Aderência à ficha76,9%nas últimas 4 semanas');
        expect(requested).toContain(MONTH);
        // A seção fica num cartão no detalhe do cliente (DEV-0214).
        expect(screen.getByRole('region', { name: 'Evolução' })).toHaveClass('bg-card');

        // Corpo abre primeiro: o % de gordura vem por método, sem misturar (BR-12).
        expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
            'Corpo',
            'Treino',
            'Recordes',
            'Saúde',
        ]);
        expect(screen.getByRole('tab', { name: 'Corpo' })).toHaveAttribute('aria-selected', 'true');
        const metric = await screen.findByLabelText('Medida');
        expect(
            within(metric)
                .getAllByRole('option')
                .map((option) => option.textContent),
        ).toEqual(['Peso', 'Cintura', '% de gordura (Marinha (online))', '% de gordura (Bioimpedância)']);
        expect(screen.getByRole('table', { name: 'Peso' })).toHaveTextContent('01/10/202672,5');
        await userEvent.selectOptions(metric, 'fat:BIOIMPEDANCE');
        const fat = screen.getByRole('table', { name: '% de gordura (Bioimpedância)' });
        expect(within(fat).getAllByRole('row')).toHaveLength(2);
        expect(fat).toHaveTextContent('24,8');
        expect(screen.queryByText(/treinos esperados \(/)).not.toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Recordes por exercício' })).not.toBeInTheDocument();

        // Treino: aderência por semana e carga e volume do exercício.
        await openTab('Treino');
        expect(screen.getByText('5 de 6,5 treinos esperados (76,9%)')).toBeInTheDocument();
        const weekly = screen.getByRole('table', { name: 'Treinos finalizados por semana' });
        expect(within(weekly).getByRole('row', { name: '29/10/2026 a 04/11/2026 2' })).toBeInTheDocument();
        // O exercício sem ponto no período não aparece na escolha.
        const exercise = screen.getByLabelText('Exercício');
        expect(
            within(exercise)
                .getAllByRole('option')
                .map((option) => option.textContent),
        ).toEqual(['Supino reto', 'Agachamento']);
        const load = screen.getByRole('table', { name: 'Maior carga: Supino reto' });
        expect(within(load).getByRole('row', { name: '10/11/2026 42,5' })).toBeInTheDocument();
        expect(screen.getByRole('table', { name: 'Volume: Supino reto' })).toHaveTextContent('1.275');
        await userEvent.selectOptions(exercise, 'e2');
        expect(screen.getByRole('table', { name: 'Maior carga: Agachamento' })).toHaveTextContent('60');
        expect(screen.queryByLabelText('Medida')).not.toBeInTheDocument();

        // Recordes: um por exercício; o manual vem marcado nas duas colunas (FR-54, DEV-0158).
        await openTab('Recordes');
        const records = screen.getByRole('table', { name: 'Recordes por exercício' });
        expect(within(records).getByRole('row', { name: /Supino reto/ })).toHaveTextContent(
            'Supino reto42,5 kg × 8 em 10/11/202653,8 kg',
        );
        expect(within(records).getByRole('row', { name: /Remada curvada/ })).toHaveTextContent(
            'Remada curvada50 kg × 5 em 12/11/2026 (manual)58,3 kg (manual)',
        );
    });

    it('a busca dos recordes filtra pelo nome, sem diferença de acento e de maiúscula', async () => {
        withData();
        withMonth();
        renderSection();

        await openTab('Recordes');
        const search = await screen.findByLabelText('Buscar exercício nos recordes');
        await userEvent.type(search, 'SUPÍNO');
        const records = screen.getByRole('table', { name: 'Recordes por exercício' });
        expect(within(records).getAllByRole('row').slice(1)).toHaveLength(1);
        expect(records).toHaveTextContent('Supino reto');
        expect(records).not.toHaveTextContent('Remada curvada');

        await userEvent.clear(search);
        await userEvent.type(search, 'agachamento');
        expect(screen.queryByRole('table', { name: 'Recordes por exercício' })).not.toBeInTheDocument();
        expect(screen.getByText('Nenhum exercício encontrado.')).toBeInTheDocument();
    });

    it('as abas seguem o padrão do teclado: setas, Home e End, e só a aberta aponta o painel', async () => {
        withData();
        withMonth();
        renderSection();

        const corpo = await screen.findByRole('tab', { name: 'Corpo' });
        const panel = screen.getByRole('tabpanel');
        expect(corpo).toHaveAttribute('aria-controls', panel.id);
        expect(panel).toHaveAttribute('aria-labelledby', corpo.id);
        expect(screen.getByRole('tab', { name: 'Treino' })).not.toHaveAttribute('aria-controls');
        expect(screen.getByRole('tab', { name: 'Treino' })).toHaveAttribute('tabindex', '-1');
        expect(screen.getByRole('tab', { name: 'Treino' })).toHaveAttribute('aria-selected', 'false');
        expect(screen.getByRole('tab', { name: 'Recordes' })).toHaveAttribute('aria-selected', 'false');

        corpo.focus();
        await userEvent.keyboard('{ArrowRight}');
        expect(screen.getByRole('tab', { name: 'Treino' })).toHaveFocus();
        expect(screen.getByRole('tab', { name: 'Treino' })).toHaveAttribute('aria-selected', 'true');
        await userEvent.keyboard('{End}');
        expect(screen.getByRole('tab', { name: 'Saúde' })).toHaveFocus();
        await userEvent.keyboard('{ArrowLeft}');
        expect(screen.getByRole('tab', { name: 'Recordes' })).toHaveFocus();
        await userEvent.keyboard('{ArrowRight}');
        await userEvent.keyboard('{ArrowRight}');
        expect(corpo).toHaveFocus();
        await userEvent.keyboard('{ArrowLeft}');
        expect(screen.getByRole('tab', { name: 'Saúde' })).toHaveFocus();
        await userEvent.keyboard('{Home}');
        expect(corpo).toHaveFocus();
        expect(corpo).toHaveAttribute('tabindex', '0');
    });

    it('troca o período pedindo a aderência do novo início, e o peso mostra a variação do período', async () => {
        withData();
        withMonth();
        replies.set(`${PROGRESS}?from=2026-09-03`, { status: 200, body: PROGRESS_BODY });
        renderSection();
        await waitFor(() => expect(card('Peso')).toHaveTextContent('71 kg'));

        await userEvent.selectOptions(screen.getByLabelText('Período'), '12');
        expect(requested).toContain(`${PROGRESS}?from=2026-09-03`);
        // Em 12 semanas há as duas pesagens: 72,5 → 71.
        expect(card('Peso')).toHaveTextContent('−1,5 kg em 12 semanas');
        await waitFor(() => expect(card('Aderência à ficha')).toHaveTextContent('nas últimas 12 semanas'));
    });

    it('com a aba Saúde aberta, o período de 4/8/12 semanas some; nas outras abas ele continua (DEV-0343)', async () => {
        withData();
        withMonth();
        replies.set(HEALTH, { status: 200, pending: true });
        renderSection();
        await screen.findByRole('tab', { name: 'Corpo' });
        expect(screen.getByLabelText('Período')).toBeInTheDocument();

        await openTab('Treino');
        expect(screen.getByLabelText('Período')).toBeInTheDocument();
        await openTab('Recordes');
        expect(screen.getByLabelText('Período')).toBeInTheDocument();

        await openTab('Saúde');
        expect(screen.queryByLabelText('Período')).not.toBeInTheDocument();
        // O painel de saúde segue com o período próprio dele.
        expect(screen.getByRole('group', { name: 'Período da saúde' })).toBeInTheDocument();

        await openTab('Corpo');
        expect(screen.getByLabelText('Período')).toBeInTheDocument();
    });

    // DEV-0188: ficha publicada há poucos dias espera menos de 1 treino no período (1 divisão × 1 dia / 7).
    function withAdherence(done: number, expected: number, percent: number) {
        withData();
        withMonth();
        replies.set(`${PROGRESS}?from=2026-10-29`, {
            status: 200,
            body: { ...PROGRESS_BODY, adherence: { done, expected, percent, weeks: [] } },
        });
    }

    it('com menos de 1 treino esperado, diz que a ficha é recente, sem fração nem percentual', async () => {
        withAdherence(0, 0.1, 0);
        renderSection();

        await openTab('Treino');
        expect(
            await screen.findByText(
                'Ficha publicada há pouco: a aderência aparece a partir da primeira semana.',
            ),
        ).toBeInTheDocument();
        expect(screen.queryByText(/treinos esperados/)).not.toBeInTheDocument();
        expect(screen.queryByText(/%\)/)).not.toBeInTheDocument();
        expect(card('Aderência à ficha')).toHaveTextContent('—Sem treino esperado no período.');
    });

    it('com 1 treino esperado, mostra o número e o percentual', async () => {
        withAdherence(1, 1, 100);
        renderSection();

        await openTab('Treino');
        expect(await screen.findByText('1 de 1 treinos esperados (100%)')).toBeInTheDocument();
        expect(screen.queryByText(/Ficha publicada há pouco/)).not.toBeInTheDocument();
        expect(card('Aderência à ficha')).toHaveTextContent('100%');
    });

    it('sem dados, cada cartão e cada aba dizem o que falta', async () => {
        replies.set(`${PROGRESS}?from=2026-10-29`, {
            status: 200,
            body: { adherence: { done: 0, expected: 0, weeks: [] }, exercises: [] },
        });
        replies.set(MONTH, {
            status: 200,
            body: { adherence: { done: 0, expected: 0, weeks: [] }, exercises: [] },
        });
        replies.set(RECORDS, { status: 200, body: [] });
        replies.set(SERIES, { status: 200, body: { weightKg: [], circumferences: {}, bodyFat: [] } });
        renderSection();

        expect(await screen.findByText('Nenhuma avaliação ainda.')).toBeInTheDocument();
        expect(card('Peso')).toHaveTextContent('—Nenhuma avaliação com peso.');
        expect(card('% de gordura')).toHaveTextContent('—Nenhuma avaliação com % de gordura.');
        await waitFor(() =>
            expect(card('Treinos no mês')).toHaveTextContent('—Nenhuma ficha publicada no mês.'),
        );
        expect(card('Aderência à ficha')).toHaveTextContent('—Sem treino esperado no período.');
        await openTab('Treino');
        expect(await screen.findByText('Nenhuma ficha publicada no período.')).toBeInTheDocument();
        expect(screen.getByText('Nenhum treino finalizado no período.')).toBeInTheDocument();
        await openTab('Recordes');
        expect(await screen.findByText('Nenhum recorde ainda.')).toBeInTheDocument();
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('enquanto carrega, os cartões dizem que estão carregando, sem afirmar ausência', () => {
        const pending = { status: 200, pending: true };
        replies.set(`${PROGRESS}?from=2026-10-29`, pending);
        replies.set(MONTH, pending);
        replies.set(RECORDS, pending);
        replies.set(SERIES, pending);
        renderSection();

        for (const label of ['Peso', '% de gordura', 'Treinos no mês', 'Aderência à ficha']) {
            expect(card(label)).toHaveTextContent(`${label}—Carregando…`);
        }
        expect(summary()).not.toHaveTextContent('Nenhuma');
    });

    it('no começo do mês, com menos de 1 treino esperado, o cartão do mês não mostra fração', async () => {
        withData();
        withMonth(0, 0.4, 0);
        renderSection();

        await waitFor(() =>
            expect(card('Treinos no mês')).toHaveTextContent(
                'Treinos no mês—Ficha publicada há pouco: o esperado aparece a partir da primeira semana.',
            ),
        );
        expect(card('Treinos no mês')).not.toHaveTextContent('0,4');
    });

    it('sem vínculo, cada aba avisa que o acesso acabou', async () => {
        const ended = { status: 404, body: { detail: 'Sem vínculo.' } };
        replies.set(`${PROGRESS}?from=2026-10-29`, ended);
        replies.set(MONTH, ended);
        replies.set(RECORDS, ended);
        replies.set(SERIES, ended);
        replies.set(HEALTH, ended);
        renderSection();

        const message = 'O acesso a este cliente acabou: o vínculo foi encerrado ou o acompanhamento venceu.';
        expect(await screen.findByText(message)).toBeInTheDocument();
        // Os cartões não afirmam que falta dado: a leitura falhou (o motivo fica na aba).
        await waitFor(() => expect(card('Treinos no mês')).toHaveTextContent('—Não foi possível carregar.'));
        expect(card('Peso')).toHaveTextContent('—Não foi possível carregar.');
        expect(card('% de gordura')).toHaveTextContent('—Não foi possível carregar.');
        expect(card('Aderência à ficha')).toHaveTextContent('—Não foi possível carregar.');
        expect(summary()).not.toHaveTextContent('Nenhuma');
        await openTab('Treino');
        expect(await screen.findByText(message)).toBeInTheDocument();
        await openTab('Recordes');
        expect(await screen.findByText(message)).toBeInTheDocument();
        // O resumo de saúde só é pedido com a aba aberta: cada leitura do profissional vai para a auditoria (DEV-0326).
        expect(requested).not.toContain(HEALTH);
        await openTab('Saúde');
        expect(await screen.findByText(message)).toBeInTheDocument();
        expect(requested).toContain(HEALTH);
        expect(screen.getByRole('tabpanel')).toHaveTextContent('Saúde');
        // O personal nunca pede a adesão nem a proteína do nutrition (BR-03, DEV-0327).
        expect(requested.some((target) => target.includes('/progress/nutrition/daily'))).toBe(false);
    });

    it('os cartões calculam a variação só dentro do período e do mesmo método', () => {
        const weight = [
            { date: '2026-09-01', value: 66 },
            { date: '2026-11-20', value: 64.2 },
        ];
        expect(weightCard(weight, '2026-08-31', 12)).toEqual({
            value: '64,2 kg',
            detail: '−1,8 kg em 12 semanas',
        });
        expect(weightCard(weight, '2026-10-29', 4)).toEqual({
            value: '64,2 kg',
            detail: 'Medido em 20/11/2026',
        });
        expect(
            weightCard(
                [
                    { date: '2026-11-01', value: 70 },
                    { date: '2026-11-10', value: 70.5 },
                ],
                '2026-10-01',
                8,
            ),
        ).toEqual({
            value: '70,5 kg',
            detail: '+0,5 kg em 8 semanas',
        });
        expect(weightCard([], '2026-10-01', 4)).toBeUndefined();

        const fat: BodySeries['bodyFat'] = [
            { origin: 'NAVY', points: [{ date: '2026-11-01', value: 30 }] },
            {
                origin: 'POLLOCK_3',
                points: [
                    { date: '2026-10-01', value: 25.4 },
                    { date: '2026-11-10', value: 24.4 },
                ],
            },
        ];
        // Com só uma medida do método no período, a data dela, e não a variação desde antes do período.
        expect(bodyFatCard(fat, '2026-11-01')).toEqual({
            value: '24,4%',
            detail: 'Pollock 3 dobras · medido em 10/11/2026',
        });
        // O mais recente é o Pollock 3; a Marinha não entra na conta (BR-12).
        expect(bodyFatCard(fat, '2026-09-01')).toEqual({
            value: '24,4%',
            detail: 'Pollock 3 dobras · −1 ponto no período',
        });
        expect(
            bodyFatCard(
                [
                    {
                        origin: 'NAVY',
                        points: [
                            { date: '2026-10-01', value: 25 },
                            { date: '2026-11-01', value: 27.1 },
                        ],
                    },
                ],
                '2026-09-01',
            ),
        ).toEqual({
            value: '27,1%',
            detail: 'Marinha (online) · +2,1 pontos no período',
        });
        expect(bodyFatCard([], '2026-09-01')).toBeUndefined();

        expect(monthStart(new Date(2026, 0, 31))).toBe('2026-01-01');
        expect(matchesExercise('Agachamento livre', 'AGACHAMENTO')).toBe(true);
        expect(matchesExercise('Elevação lateral', 'elevacao')).toBe(true);
        expect(matchesExercise('Supino reto', 'remada')).toBe(false);
    });

    it('o período começa no dia certo e o gráfico põe o maior valor em cima', () => {
        expect(periodStart(NOW, 4)).toBe('2026-10-29');
        expect(periodStart(NOW, 12)).toBe('2026-09-03');
        const [low, high] = chartCoordinates([
            { label: 'a', value: 10 },
            { label: 'b', value: 20 },
        ]);
        expect(high!.y).toBeLessThan(low!.y);
        expect(high!.x).toBeGreaterThan(low!.x);
        expect(chartCoordinates([{ label: 'a', value: 5 }])).toEqual([{ x: 160, y: 60 }]);
    });
});

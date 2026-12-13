import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import { PatientProgressSection } from '@/features/progress/PatientProgressSection';
import { periodStart } from '@/features/progress/progressPeriod';
import { lastWeightCard } from '@/features/progress/progressSummary';
import type { HealthSummary } from '@/lib/healthApi';
import type { DailyNutrition } from '@/lib/nutritionApi';

import { NUTRITION_SERIES, seriesAverage } from './healthFormat';

const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const NOW = new Date('2026-12-13T15:00:00-03:00');
const PROGRESS = `http://localhost:8084/clients/${CLIENT}/progress/nutrition?from=${periodStart(NOW, 4)}`;
const SERIES = `http://localhost:8082/professionals/me/clients/${CLIENT}/assessments/series`;
const health = (period: string) => `http://localhost:8085/clients/${CLIENT}/health/summary?period=${period}`;
const daily = (period: string) =>
    `http://localhost:8084/clients/${CLIENT}/progress/nutrition/daily?period=${period}`;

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
            const target = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            requested.push(target);
            const reply = replies.get(target);
            if (!reply) return Promise.reject(new Error(`rota inesperada: ${target}`));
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
            <AuthProvider client={fakeAuthClient({ user: userWith('nutritionist') })}>
                <PatientProgressSection clientId={CLIENT} now={NOW} />
            </AuthProvider>
        </QueryClientProvider>,
    );
}

// A API corta distância, atividades e frequência cardíaca para a nutricionista; a fixture as traz assim mesmo, para
// provar que a tela também não as desenha. O dia 09/12 veio sem passos.
const WEEK: HealthSummary = {
    period: 'week',
    grouping: 'DAY',
    from: '2026-12-07',
    to: '2026-12-13',
    lastSyncedAt: '2026-12-13T13:00:00-03:00',
    totals: [
        {
            from: '2026-12-07',
            to: '2026-12-07',
            steps: 8000,
            distanceMeters: 5600,
            sleep: { totalMinutes: 420 },
            activeCalories: 400,
            activities: [{ type: 'running', minutes: 30, sessions: 1 }],
            heartRate: { average: 70, minimum: 52, maximum: 150, resting: 57 },
        },
        {
            from: '2026-12-08',
            to: '2026-12-08',
            steps: 12000,
            sleep: { totalMinutes: 480 },
            activeCalories: 500,
        },
        { from: '2026-12-09', to: '2026-12-09', sleep: { totalMinutes: 450 }, activeCalories: 380 },
        {
            from: '2026-12-10',
            to: '2026-12-10',
            steps: 7000,
            sleep: { totalMinutes: 450 },
            activeCalories: 410,
        },
        {
            from: '2026-12-11',
            to: '2026-12-11',
            steps: 9000,
            sleep: { totalMinutes: 460 },
            activeCalories: 430,
        },
        {
            from: '2026-12-12',
            to: '2026-12-12',
            steps: 6000,
            sleep: { totalMinutes: 440 },
            activeCalories: 420,
        },
        {
            from: '2026-12-13',
            to: '2026-12-13',
            steps: 7200,
            sleep: { totalMinutes: 450 },
            activeCalories: 400,
        },
    ],
    averages: {
        steps: 8200,
        distanceMeters: 5750,
        sleep: { totalMinutes: 450 },
        activeCalories: 420,
        activities: [{ type: 'running', minutes: 20 }],
        heartRate: { average: 72, minimum: 48, maximum: 165, resting: 58 },
    },
    alerts: [
        { type: 'SLEEP_BELOW_NORMAL', current: 370, baseline: 450 },
        { type: 'RESTING_HEART_RATE_HIGH', current: 66, baseline: 58 },
        { type: 'ACTIVITY_BELOW_NORMAL', current: 4100, baseline: 8200 },
    ],
};

// O 09/12 sem plano nem refeição marcada (sem dado); o 10/12 com plano e nada feito (zero de verdade).
const DAILY_WEEK: DailyNutrition = {
    period: 'week',
    grouping: 'DAY',
    from: '2026-12-07',
    to: '2026-12-13',
    days: [
        { from: '2026-12-07', to: '2026-12-07', adherence: 100, proteinG: 120.5 },
        { from: '2026-12-08', to: '2026-12-08', adherence: 75, proteinG: 98 },
        { from: '2026-12-09', to: '2026-12-09' },
        { from: '2026-12-10', to: '2026-12-10', adherence: 0, proteinG: 60 },
        { from: '2026-12-11', to: '2026-12-11', adherence: 80, proteinG: 110 },
        { from: '2026-12-12', to: '2026-12-12', adherence: 90, proteinG: 130.2 },
        { from: '2026-12-13', to: '2026-12-13', adherence: 100, proteinG: 125 },
    ],
};

const DAILY_12W: DailyNutrition = {
    period: '12w',
    grouping: 'WEEK',
    from: '2026-09-21',
    to: '2026-12-13',
    days: [
        { from: '2026-11-23', to: '2026-11-29' },
        { from: '2026-11-30', to: '2026-12-06', adherence: 70, proteinG: 105 },
        { from: '2026-12-07', to: '2026-12-13', adherence: 80, proteinG: 115 },
    ],
};

const HEALTH_FREE_DETAIL =
    'O cliente está no plano grátis: o resumo de saúde dele mostra a última semana. Mês e 12 semanas ficam com o Plus ou o acompanhamento.';
const DAILY_FREE_DETAIL =
    'O paciente está no plano grátis: a adesão e a proteína por dia mostram a última semana. Mês e 12 semanas ficam com o Plus ou o acompanhamento.';
const NOT_SHARED =
    'O cliente não compartilhou os dados de saúde com você. Quando ele ligar o compartilhamento no app, o resumo aparece aqui.';

function withDietTab() {
    replies.set(PROGRESS, {
        status: 200,
        body: { from: '2026-11-16', to: '2026-12-13', adherence: {}, alternatives: [], deviations: [] },
    });
    replies.set(SERIES, {
        status: 200,
        body: {
            weightKg: [
                { date: '2026-11-01', value: 64.5 },
                { date: '2026-12-01', value: 63.8 },
            ],
            circumferences: {},
            bodyFat: [],
        },
    });
    // O calendário do mês (DEV-0263) lê os registros de refeição; aqui ele não importa.
    replies.set(`http://localhost:8084/clients/${CLIENT}/meal-logs?from=2026-12-01&to=2026-12-31`, {
        status: 200,
        body: [],
    });
}

async function openHealthTab() {
    await userEvent.click(await screen.findByRole('tab', { name: 'Saúde' }));
}

const metrics = () => screen.getByRole('list', { name: 'Métricas de saúde' });
const card = (list: HTMLElement, label: string) =>
    within(list)
        .getAllByRole('listitem')
        .find((item) => item.firstChild?.textContent === label);
const diet = () => screen.getByRole('list', { name: 'Dieta' });
const periodButton = (name: string) =>
    within(screen.getByRole('group', { name: 'Período da saúde' })).getByRole('button', { name });

describe('painel de saúde do paciente para a nutricionista (DEV-0327)', () => {
    it('na aba Saúde: passos, calorias ativas, sono e peso, a adesão e a proteína por dia e os avisos dela', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        renderSection();

        // A aba Dieta abre primeiro, com o período de 4/8/12 semanas; nada de saúde é pedido antes da aba Saúde.
        expect(await screen.findByRole('tab', { name: 'Dieta' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByLabelText('Período')).toBeInTheDocument();
        expect(requested).not.toContain(health('week'));
        expect(requested).not.toContain(daily('week'));

        await openHealthTab();
        expect(await screen.findByText('Atualizado há 2 horas.')).toBeInTheDocument();
        // O seletor do topo some na aba Saúde; o painel tem o dele, na semana.
        expect(screen.queryByLabelText('Período')).not.toBeInTheDocument();
        expect(periodButton('Semana')).toHaveAttribute('aria-pressed', 'true');

        // Os totais do health que ela pode ver, cada um com o gráfico por dia.
        expect(card(metrics(), 'Passos')).toHaveTextContent('Passos8.200 passosmédia por dia');
        expect(card(metrics(), 'Calorias ativas')).toHaveTextContent('Calorias ativas420 kcalmédia por dia');
        expect(card(metrics(), 'Sono')).toHaveTextContent('Sono7 h 30 minmédia por noite');
        expect(screen.getByRole('img', { name: 'Passos por dia' })).toHaveAccessibleDescription(
            'Média de 8.200 passos por dia; maior dia: 12.000 passos em 08/12. Dias sem dado: 1.',
        );
        // O peso da última avaliação, da série corporal que a aba Dieta já leu: uma leitura só.
        expect(card(metrics(), 'Peso')).toHaveTextContent('Peso63,8 kgMedido em 01/12/2026');
        expect(requested.filter((target) => target === SERIES)).toHaveLength(1);

        // Sem sessões de atividade, distância nem frequência cardíaca, mesmo que viessem.
        expect(
            within(metrics())
                .getAllByRole('listitem')
                .map((item) => item.firstChild?.textContent),
        ).toEqual(['Passos', 'Sono', 'Calorias ativas', 'Peso']);
        for (const label of ['Distância', 'Atividades', 'Frequência cardíaca', 'FC de repouso'])
            expect(card(metrics(), label)).toBeUndefined();
        expect(screen.queryByRole('list', { name: 'Atividades por tipo' })).not.toBeInTheDocument();
        expect(
            screen.queryByRole('img', { name: /Distância|Atividades|Frequência cardíaca|FC de/ }),
        ).toBeNull();
        expect(screen.getByRole('tabpanel')).not.toHaveTextContent(/bpm|km\b|Corrida/);

        // Os avisos que ela pode ver; o de frequência cardíaca de repouso não aparece, mesmo que viesse.
        const alerts = within(screen.getByRole('region', { name: 'Avisos' })).getAllByRole('note');
        expect(alerts.map((note) => note.textContent)).toEqual([
            'Sono abaixo do normal: 6 h 10 min por noite nos últimos 3 dias (normal: 7 h 30 min).',
            'Menos passos que o normal: 4.100 por dia na última semana (normal: 8.200).',
        ]);

        // A adesão em % e a proteína em g, cada uma num cartão com o gráfico por dia (E14).
        expect(card(diet(), 'Adesão à dieta')).toHaveTextContent('Adesão à dieta74%média no período');
        expect(card(diet(), 'Proteína estimada')).toHaveTextContent('Proteína estimada107,3 gmédia por dia');
        expect(card(diet(), 'Adesão à dieta')).toHaveClass('rounded-lg', 'bg-background');
        const adherence = screen.getByRole('img', { name: 'Adesão à dieta por dia' });
        expect(adherence).toHaveAccessibleDescription(
            'Média de 74% no período; maior dia: 100% em 07/12. Dias sem dado: 1.',
        );
        const protein = screen.getByRole('img', { name: 'Proteína estimada por dia' });
        expect(protein).toHaveAccessibleDescription(
            'Média de 107,3 g por dia; maior dia: 130,2 g em 12/12. Dias sem dado: 1.',
        );
        expect(screen.getByText(/^Média de 107,3 g por dia/)).toBeVisible();
        // O dia sem dado fica tracejado, nunca uma barra zero; o dia com plano e nada feito é um zero de verdade.
        const empty = within(adherence).getAllByTestId('health-bar-empty');
        expect(empty).toHaveLength(1);
        expect(empty[0]).toHaveAttribute('title', 'em 09/12: sem dado');
        expect(empty[0]).toHaveClass('border-dashed');
        const bars = within(adherence).getAllByTestId('health-bar');
        expect(bars).toHaveLength(6);
        expect(bars[2]).toHaveAttribute('title', 'em 10/12: 0%');
        expect(bars[0]).toHaveStyle({ height: '100%' });
        expect(within(protein).getAllByTestId('health-bar')[0]).toHaveAttribute('title', 'em 07/12: 120,5 g');
        expect(within(protein).getAllByTestId('health-bar-empty')[0]).toHaveAttribute(
            'title',
            'em 09/12: sem dado',
        );
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('o mesmo seletor troca o período das duas leituras, e as 12 semanas vêm em blocos', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        replies.set(health('12w'), { status: 200, body: { ...WEEK, period: '12w', grouping: 'WEEK' } });
        replies.set(daily('12w'), { status: 200, body: DAILY_12W });
        renderSection();
        await openHealthTab();
        await screen.findByRole('list', { name: 'Dieta' });

        await userEvent.click(periodButton('12 semanas'));
        const adherence = await screen.findByRole('img', { name: 'Adesão à dieta por semana' });
        expect(adherence).toHaveAccessibleDescription(
            'Média de 75% no período; maior semana: 80% de 07/12 a 13/12. Semanas sem dado: 1.',
        );
        expect(within(adherence).getAllByTestId('health-bar-empty')[0]).toHaveAttribute(
            'title',
            'de 23/11 a 29/11: sem dado',
        );
        expect(requested).toContain(health('12w'));
        expect(requested).toContain(daily('12w'));
    });

    it('sem o aceite: só a adesão e a proteína, e o aviso de que o cliente não compartilhou', async () => {
        withDietTab();
        replies.set(health('week'), {
            status: 403,
            body: { title: 'Dados de saúde não liberados', status: 403, detail: 'O cliente não liberou.' },
        });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        renderSection();
        await openHealthTab();

        const notice = await screen.findByRole('note');
        expect(notice).toHaveTextContent(NOT_SHARED);
        expect(notice).toHaveClass('rounded-lg', 'bg-background');
        expect(await screen.findByRole('list', { name: 'Dieta' })).toBeInTheDocument();
        expect(card(diet(), 'Adesão à dieta')).toHaveTextContent('74%');
        expect(card(diet(), 'Proteína estimada')).toHaveTextContent('107,3 g');
        // Nada do health, nem o peso; o seletor fica, porque a adesão e a proteína têm período.
        expect(screen.queryByRole('list', { name: 'Métricas de saúde' })).not.toBeInTheDocument();
        expect(screen.queryByText('Peso')).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Período da saúde' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText('O cliente não liberou.')).not.toBeInTheDocument();
    });

    it('cliente do grátis: o limite de cada leitura mostra a explicação da API, sem preço nem venda', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        // O health responde como um servidor de antes do reason (só o título); o nutrition decide pelo reason, mesmo
        // com outro texto no título (DEV-0341).
        replies.set(health('month'), {
            status: 403,
            body: { title: 'Limite do plano grátis', status: 403, detail: HEALTH_FREE_DETAIL },
        });
        replies.set(daily('month'), {
            status: 403,
            body: {
                title: 'Fora do plano grátis',
                reason: 'FREE_PLAN_LIMIT',
                status: 403,
                detail: DAILY_FREE_DETAIL,
            },
        });
        renderSection();
        await openHealthTab();
        await screen.findByRole('list', { name: 'Dieta' });

        await userEvent.click(periodButton('Mês'));
        expect(await screen.findByText(DAILY_FREE_DETAIL)).toHaveAttribute('role', 'note');
        expect(await screen.findByText(HEALTH_FREE_DETAIL)).toHaveAttribute('role', 'note');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Dieta' })).not.toBeInTheDocument();

        // A semana volta para as duas.
        await userEvent.click(periodButton('Semana'));
        expect(await screen.findByRole('list', { name: 'Dieta' })).toBeInTheDocument();
        expect(screen.getByRole('list', { name: 'Métricas de saúde' })).toBeInTheDocument();
        expect(screen.queryByText(DAILY_FREE_DETAIL)).not.toBeInTheDocument();
        expect(screen.queryByText(HEALTH_FREE_DETAIL)).not.toBeInTheDocument();
    });

    it('o limite do grátis só numa leitura não derruba a outra', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        replies.set(health('month'), { status: 200, body: { ...WEEK, period: 'month' } });
        replies.set(daily('month'), {
            status: 403,
            body: { title: 'Limite do plano grátis', status: 403, detail: DAILY_FREE_DETAIL },
        });
        renderSection();
        await openHealthTab();
        await screen.findByRole('list', { name: 'Dieta' });

        await userEvent.click(periodButton('Mês'));
        expect(await screen.findByText(DAILY_FREE_DETAIL)).toHaveAttribute('role', 'note');
        expect(await screen.findByText('Atualizado há 2 horas.')).toBeInTheDocument();
        expect(screen.getByRole('list', { name: 'Métricas de saúde' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('outro erro numa leitura aparece como erro só naquela parte, e a outra continua', async () => {
        withDietTab();
        replies.set(health('week'), {
            status: 500,
            body: { title: 'Erro', status: 500, detail: 'O resumo de saúde está indisponível.' },
        });
        replies.set(daily('week'), {
            status: 403,
            body: { title: 'Forbidden', status: 403, detail: 'Você não tem acesso a este recurso.' },
        });
        renderSection();
        await openHealthTab();

        await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
        expect(screen.getAllByRole('alert').map((error) => error.textContent)).toEqual([
            'O resumo de saúde está indisponível.',
            'Você não tem acesso a este recurso.',
        ]);
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('com o health no ar e o nutrition fora, os dados de saúde aparecem e a dieta diz o erro', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), {
            status: 500,
            body: { title: 'Erro', status: 500, detail: 'A dieta está indisponível.' },
        });
        renderSection();
        await openHealthTab();

        expect(await screen.findByRole('alert')).toHaveTextContent('A dieta está indisponível.');
        expect(await screen.findByRole('list', { name: 'Métricas de saúde' })).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Dieta' })).not.toBeInTheDocument();
    });

    it('sem vínculo ativo, a adesão e a proteína dizem que o acesso acabou', async () => {
        withDietTab();
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 404, body: { title: 'Não encontrado', status: 404 } });
        renderSection();
        await openHealthTab();

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acesso a este cliente acabou: o vínculo foi encerrado ou o acompanhamento venceu.',
        );
    });

    it('com a série corporal fora do ar, o peso diz que não carregou, sem afirmar ausência', async () => {
        withDietTab();
        replies.set(SERIES, { status: 500, body: { title: 'Erro', status: 500, detail: 'Indisponível.' } });
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        renderSection();
        await openHealthTab();

        await screen.findByRole('list', { name: 'Métricas de saúde' });
        await waitFor(() =>
            expect(card(metrics(), 'Peso')).toHaveTextContent('Peso—Não foi possível carregar.'),
        );
    });

    it('enquanto carrega, cada parte diz que está carregando, e o peso não afirma ausência', async () => {
        withDietTab();
        replies.set(SERIES, { status: 200, pending: true });
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, pending: true });
        renderSection();
        await openHealthTab();

        expect(await screen.findByText('Carregando a adesão e a proteína…')).toHaveAttribute(
            'role',
            'status',
        );
        await screen.findByRole('list', { name: 'Métricas de saúde' });
        expect(card(metrics(), 'Peso')).toHaveTextContent('Peso—Carregando…');
    });

    it('sem avaliação com peso, o cartão diz que falta, com o traço', async () => {
        withDietTab();
        replies.set(SERIES, { status: 200, body: { weightKg: [], circumferences: {}, bodyFat: [] } });
        replies.set(health('week'), { status: 200, body: WEEK });
        replies.set(daily('week'), { status: 200, body: DAILY_WEEK });
        renderSection();
        await openHealthTab();

        await screen.findByRole('list', { name: 'Métricas de saúde' });
        expect(card(metrics(), 'Peso')).toHaveTextContent('Peso—Nenhuma avaliação com peso.');
    });
});

describe('textos do painel de saúde da nutricionista (DEV-0327)', () => {
    it('a média conta só os dias com dado, e sem nenhum não inventa uma', () => {
        const [adherence] = NUTRITION_SERIES;
        expect(seriesAverage(adherence!, [{ adherence: 50 }, {}, { adherence: 100 }])).toBe(75);
        expect(seriesAverage(adherence!, [{ adherence: 0 }, {}])).toBe(0);
        expect(seriesAverage(adherence!, [{}, {}])).toBeUndefined();
        expect(seriesAverage(adherence!, [])).toBeUndefined();
    });

    it('o peso é a última medida, com a data, e sem medida não há cartão', () => {
        expect(
            lastWeightCard([
                { date: '2026-12-01', value: 63.8 },
                { date: '2026-11-01', value: 64.5 },
            ]),
        ).toEqual({ value: '63,8 kg', detail: 'Medido em 01/12/2026' });
        expect(lastWeightCard([])).toBeUndefined();
    });
});

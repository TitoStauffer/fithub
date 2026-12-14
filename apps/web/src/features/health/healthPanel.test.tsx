import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import { healthProblemKind, type HealthAlert, type HealthSummary } from '@/lib/healthApi';

import {
    activityName,
    alertText,
    chartSummary,
    HEALTH_METRICS,
    heartRateRange,
    syncText,
} from './healthFormat';
import { HealthPanel } from './HealthPanel';

const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const NOW = new Date('2026-12-13T15:00:00-03:00');
const SUMMARY = `http://localhost:8085/clients/${CLIENT}/health/summary`;
const url = (period: string) => `${SUMMARY}?period=${period}`;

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

function renderPanel() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('personal') })}>
                <HealthPanel clientId={CLIENT} now={NOW} />
            </AuthProvider>
        </QueryClientProvider>,
    );
}

// Semana: o dia 09/12 veio sem passos e sem atividades; o 10/12 veio com a lista de atividades vazia (zero minutos).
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
            distanceMeters: 5600,
            steps: 8000,
            sleep: { totalMinutes: 420 },
            activeCalories: 400,
            activities: [{ type: 'running', minutes: 30, sessions: 1 }],
            heartRate: { average: 70, minimum: 52, maximum: 150, resting: 57 },
        },
        {
            from: '2026-12-08',
            to: '2026-12-08',
            distanceMeters: 8400,
            steps: 12000,
            sleep: { totalMinutes: 480 },
            activeCalories: 500,
            activities: [{ type: 'running', minutes: 45, sessions: 1 }],
            heartRate: { average: 76, minimum: 55, maximum: 165, resting: 59 },
        },
        { from: '2026-12-09', to: '2026-12-09', sleep: { totalMinutes: 450 }, activeCalories: 380 },
        {
            from: '2026-12-10',
            to: '2026-12-10',
            distanceMeters: 4900,
            steps: 7000,
            sleep: { totalMinutes: 450 },
            activeCalories: 410,
            activities: [],
            heartRate: { average: 71, minimum: 48, maximum: 140, resting: 58 },
        },
        {
            from: '2026-12-11',
            to: '2026-12-11',
            distanceMeters: 6200,
            steps: 9000,
            sleep: { totalMinutes: 460 },
            activeCalories: 430,
            activities: [{ type: 'strength_training', minutes: 50, sessions: 1 }],
            heartRate: { average: 74, minimum: 50, maximum: 160, resting: 58 },
        },
        {
            from: '2026-12-12',
            to: '2026-12-12',
            distanceMeters: 4300,
            steps: 6000,
            sleep: { totalMinutes: 440 },
            activeCalories: 420,
            activities: [{ type: 'running', minutes: 40, sessions: 1 }],
            heartRate: { average: 69, minimum: 49, maximum: 138, resting: 58 },
        },
        {
            from: '2026-12-13',
            to: '2026-12-13',
            distanceMeters: 5100,
            steps: 7200,
            sleep: { totalMinutes: 450 },
            activeCalories: 400,
            activities: [{ type: 'running', minutes: 45, sessions: 1 }],
            heartRate: { average: 72, minimum: 51, maximum: 145, resting: 58 },
        },
    ],
    averages: {
        steps: 8200,
        distanceMeters: 5750,
        sleep: { totalMinutes: 450 },
        activeCalories: 420,
        activities: [
            { type: 'running', minutes: 20 },
            { type: 'strength_training', minutes: 15 },
        ],
        heartRate: { average: 72, minimum: 48, maximum: 165, resting: 58 },
    },
    alerts: [],
};

const MONTH: HealthSummary = {
    ...WEEK,
    period: 'month',
    from: '2026-11-14',
    totals: [
        { from: '2026-11-14', to: '2026-11-14', steps: 5000 },
        { from: '2026-11-15', to: '2026-11-15', steps: 9500 },
    ],
    averages: { ...WEEK.averages, steps: 7250 },
};

// 12 semanas em blocos de 7 dias; o primeiro bloco veio sem passos. As atividades vieram vazias: zero, não falta.
const TWELVE_WEEKS: HealthSummary = {
    ...WEEK,
    period: '12w',
    grouping: 'WEEK',
    from: '2026-11-30',
    totals: [
        { from: '2026-11-23', to: '2026-11-29', activities: [] },
        { from: '2026-11-30', to: '2026-12-06', steps: 60000, activities: [] },
        { from: '2026-12-07', to: '2026-12-13', steps: 50000, activities: [] },
    ],
    averages: { ...WEEK.averages, activities: [] },
};

const FREE_PLAN_DETAIL =
    'O cliente está no plano grátis: o resumo de saúde dele mostra a última semana. Mês e 12 semanas ficam com o Plus ou o acompanhamento.';

const metrics = () => screen.getByRole('list', { name: 'Métricas de saúde' });
const metricCard = (label: string) =>
    within(metrics())
        .getAllByRole('listitem')
        .find((item) => item.firstChild?.textContent === label)!;
const periodButton = (name: string) =>
    within(screen.getByRole('group', { name: 'Período da saúde' })).getByRole('button', { name });

describe('painel de saúde do cliente para o personal (DEV-0326)', () => {
    it('abre na semana, com as médias de cada métrica, os gráficos descritos em texto e a última sincronização', async () => {
        replies.set(url('week'), { status: 200, body: WEEK });
        renderPanel();

        expect(await screen.findByText('Atualizado há 2 horas.')).toBeInTheDocument();
        expect(requested).toEqual([url('week')]);
        // A semana é o padrão, cheia no destaque; os outros períodos ficam no apoio.
        expect(periodButton('Semana')).toHaveAttribute('aria-pressed', 'true');
        expect(periodButton('Semana')).toHaveClass('bg-primary', 'text-primary-foreground');
        expect(periodButton('Mês')).toHaveAttribute('aria-pressed', 'false');
        expect(periodButton('Mês')).not.toHaveClass('bg-primary');
        expect(periodButton('12 semanas')).toHaveAttribute('aria-pressed', 'false');

        expect(metricCard('Passos')).toHaveTextContent('Passos8.200 passosmédia por dia');
        expect(metricCard('Sono')).toHaveTextContent('Sono7 h 30 minmédia por noite');
        expect(metricCard('Calorias ativas')).toHaveTextContent('Calorias ativas420 kcalmédia por dia');
        expect(metricCard('Atividades')).toHaveTextContent('Atividades35 minmédia por dia');
        expect(metricCard('FC de repouso')).toHaveTextContent('FC de repouso58 bpmmédia no período');
        expect(metricCard('FC de repouso')).not.toHaveTextContent('Mínima');
        // Distância e frequência cardíaca com média, mínima e máxima (DEV-0343).
        expect(metricCard('Distância')).toHaveTextContent('Distância5,8 kmmédia por dia');
        expect(metricCard('Frequência cardíaca')).toHaveTextContent(
            'Frequência cardíaca72 bpmmédia no períodoMínima 48 bpm · máxima 165 bpm',
        );
        // As atividades por tipo, com o nome em português, só no cartão de atividades.
        const types = within(metricCard('Atividades')).getByRole('list', { name: 'Atividades por tipo' });
        expect(
            within(types)
                .getAllByRole('listitem')
                .map((item) => item.textContent),
        ).toEqual(['Corrida 20 min', 'Musculação 15 min']);
        expect(screen.getAllByRole('list', { name: 'Atividades por tipo' })).toHaveLength(1);
        expect(metrics()).not.toHaveTextContent(/running|strength_training/);
        // Cada métrica num cartão interno, sobre o fundo (E14).
        expect(metricCard('Passos')).toHaveClass('rounded-lg', 'bg-background');

        // Cada gráfico é uma imagem com nome, descrita pelo resumo em texto visível.
        const steps = screen.getByRole('img', { name: 'Passos por dia' });
        expect(steps).toHaveAccessibleDescription(
            'Média de 8.200 passos por dia; maior dia: 12.000 passos em 08/12. Dias sem dado: 1.',
        );
        expect(screen.getByText(/^Média de 8.200 passos por dia/)).toBeVisible();
        expect(screen.getByRole('img', { name: 'Sono por dia' })).toHaveAccessibleDescription(
            'Média de 7 h 30 min por noite; maior dia: 8 h 0 min em 08/12.',
        );
        expect(screen.getByRole('img', { name: 'FC de repouso por dia' })).toHaveAccessibleDescription(
            'Média de 58 bpm no período; maior dia: 59 bpm em 08/12. Dias sem dado: 1.',
        );
        // Distância e frequência cardíaca no mesmo padrão: imagem com nome, resumo em texto, dia sem dado tracejado.
        const distance = screen.getByRole('img', { name: 'Distância por dia' });
        expect(distance).toHaveAccessibleDescription(
            'Média de 5,8 km por dia; maior dia: 8,4 km em 08/12. Dias sem dado: 1.',
        );
        expect(within(distance).getAllByTestId('health-bar-empty')[0]).toHaveAttribute(
            'title',
            'em 09/12: sem dado',
        );
        expect(within(distance).getAllByTestId('health-bar')[0]).toHaveAttribute('title', 'em 07/12: 5,6 km');
        const heartRate = screen.getByRole('img', { name: 'Frequência cardíaca por dia' });
        expect(heartRate).toHaveAccessibleDescription(
            'Média de 72 bpm no período; maior dia: 76 bpm em 08/12. Dias sem dado: 1.',
        );
        expect(within(heartRate).getAllByTestId('health-bar-empty')[0]).toHaveAttribute(
            'title',
            'em 09/12: sem dado',
        );
        expect(within(heartRate).getAllByTestId('health-bar')).toHaveLength(6);

        // O dia sem passos fica tracejado e diz "sem dado", nunca uma barra zero.
        const empty = within(steps).getAllByTestId('health-bar-empty');
        expect(empty).toHaveLength(1);
        expect(empty[0]).toHaveAttribute('title', 'em 09/12: sem dado');
        expect(empty[0]).toHaveClass('border-dashed');
        const bars = within(steps).getAllByTestId('health-bar');
        expect(bars).toHaveLength(6);
        expect(bars[1]).toHaveClass('bg-primary');
        expect(bars[1]).toHaveAttribute('title', 'em 08/12: 12.000 passos');
        expect(bars[1]).toHaveStyle({ height: '100%' });

        // Nas atividades, a lista ausente é falta de dado; a vazia é um dia de zero minutos.
        const activities = screen.getByRole('img', { name: 'Atividades por dia' });
        expect(within(activities).getAllByTestId('health-bar-empty')).toHaveLength(1);
        expect(within(activities).getAllByTestId('health-bar')[2]).toHaveAttribute(
            'title',
            'em 10/12: 0 min',
        );

        // Sem aviso, nenhuma seção de avisos.
        expect(screen.queryByRole('region', { name: 'Avisos' })).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('no mês e nas 12 semanas, pede o período escolhido e descreve os blocos de 7 dias', async () => {
        replies.set(url('week'), { status: 200, body: WEEK });
        replies.set(url('month'), { status: 200, body: MONTH });
        replies.set(url('12w'), { status: 200, body: TWELVE_WEEKS });
        renderPanel();
        await screen.findByRole('img', { name: 'Passos por dia' });

        await userEvent.click(periodButton('Mês'));
        expect(periodButton('Mês')).toHaveAttribute('aria-pressed', 'true');
        expect(periodButton('Semana')).toHaveAttribute('aria-pressed', 'false');
        expect(await screen.findByText(/^Média de 7.250 passos por dia/)).toBeInTheDocument();
        expect(screen.getByRole('img', { name: 'Passos por dia' })).toHaveAccessibleDescription(
            'Média de 7.250 passos por dia; maior dia: 9.500 passos em 15/11.',
        );
        expect(requested).toContain(url('month'));

        await userEvent.click(periodButton('12 semanas'));
        const steps = await screen.findByRole('img', { name: 'Passos por semana' });
        expect(steps).toHaveAccessibleDescription(
            'Média de 8.200 passos por dia; maior semana: 60.000 passos de 30/11 a 06/12. Semanas sem dado: 1.',
        );
        expect(within(steps).getAllByTestId('health-bar-empty')[0]).toHaveAttribute(
            'title',
            'de 23/11 a 29/11: sem dado',
        );
        // Só zeros: as barras ficam no mínimo, sem dividir por zero.
        const activities = screen.getByRole('img', { name: 'Atividades por semana' });
        for (const bar of within(activities).getAllByTestId('health-bar'))
            expect(bar).toHaveStyle({ height: '2%' });
        expect(metricCard('Atividades')).toHaveTextContent('Atividades0 minmédia por dia');
        // Sem atividade no período, nenhuma lista por tipo vazia.
        expect(screen.queryByRole('list', { name: 'Atividades por tipo' })).not.toBeInTheDocument();
        expect(requested).toEqual([url('week'), url('month'), url('12w')]);
    });

    it('enquanto carrega, diz que está carregando', () => {
        replies.set(url('week'), { status: 200, pending: true });
        renderPanel();

        expect(screen.getByRole('status')).toHaveTextContent('Carregando os dados de saúde…');
        expect(screen.queryByRole('list', { name: 'Métricas de saúde' })).not.toBeInTheDocument();
    });

    it('sem o aceite do cliente, diz que ele não compartilhou, sem botão para pedir nem período', async () => {
        replies.set(url('week'), {
            status: 403,
            body: {
                title: 'Dados de saúde não liberados',
                reason: 'HEALTH_CONSENT_REQUIRED',
                status: 403,
                detail: 'O cliente não liberou.',
            },
        });
        renderPanel();

        const notice = await screen.findByRole('note');
        expect(notice).toHaveTextContent(
            'O aluno não compartilhou os dados de saúde com você. Quando o compartilhamento for ligado no app, o resumo aparece aqui.',
        );
        expect(notice).toHaveClass('rounded-lg', 'bg-background');
        expect(screen.queryAllByRole('button')).toHaveLength(0);
        expect(screen.queryByRole('group', { name: 'Período da saúde' })).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText('O cliente não liberou.')).not.toBeInTheDocument();
    });

    it('cliente do grátis: mês bloqueado mostra a explicação da API num cartão, sem preço nem venda, e a semana volta', async () => {
        replies.set(url('week'), { status: 200, body: WEEK });
        replies.set(url('month'), {
            status: 403,
            body: {
                title: 'Limite do plano grátis',
                reason: 'FREE_PLAN_LIMIT',
                status: 403,
                detail: FREE_PLAN_DETAIL,
            },
        });
        renderPanel();
        await screen.findByRole('list', { name: 'Métricas de saúde' });

        await userEvent.click(periodButton('Mês'));
        const notice = await screen.findByRole('note');
        expect(notice).toHaveTextContent(FREE_PLAN_DETAIL);
        expect(notice).toHaveClass('rounded-lg', 'bg-background');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
        expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Métricas de saúde' })).not.toBeInTheDocument();
        // O seletor continua, para voltar à semana.
        expect(periodButton('Mês')).toHaveAttribute('aria-pressed', 'true');

        await userEvent.click(periodButton('Semana'));
        expect(await screen.findByRole('list', { name: 'Métricas de saúde' })).toBeInTheDocument();
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('outro erro da API aparece como erro, com a mensagem dela', async () => {
        replies.set(url('week'), {
            status: 403,
            body: { title: 'Forbidden', status: 403, detail: 'Você não tem acesso a este recurso.' },
        });
        renderPanel();

        expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem acesso a este recurso.');
        expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('cliente que nunca sincronizou: diz isso, e cada métrica fica sem dado, não zero', async () => {
        replies.set(url('week'), {
            status: 200,
            body: {
                period: 'week',
                grouping: 'DAY',
                from: '2026-12-07',
                to: '2026-12-13',
                totals: WEEK.totals!.map(({ from, to }) => ({ from, to })),
                averages: {},
                alerts: [],
            } satisfies HealthSummary,
        });
        renderPanel();

        expect(await screen.findByText('O aluno ainda não sincronizou.')).toBeInTheDocument();
        expect(screen.queryByText(/Atualizado/)).not.toBeInTheDocument();
        expect(metricCard('Passos')).toHaveTextContent('Passos—Sem dado no período.');
        expect(metricCard('FC de repouso')).toHaveTextContent('FC de repouso—Sem dado no período.');
        expect(metricCard('Distância')).toHaveTextContent('Distância—Sem dado no período.');
        expect(metricCard('Frequência cardíaca')).toHaveTextContent(
            'Frequência cardíaca—Sem dado no período.',
        );
        expect(metricCard('Frequência cardíaca')).not.toHaveTextContent('Mínima');
        expect(
            within(screen.getByRole('img', { name: 'Distância por dia' })).queryAllByTestId('health-bar'),
        ).toHaveLength(0);
        expect(screen.queryByRole('list', { name: 'Atividades por tipo' })).not.toBeInTheDocument();
        const steps = screen.getByRole('img', { name: 'Passos por dia' });
        expect(steps).toHaveAccessibleDescription('Sem dado no período.');
        expect(within(steps).getAllByTestId('health-bar-empty')).toHaveLength(7);
        expect(within(steps).queryAllByTestId('health-bar')).toHaveLength(0);
        expect(metrics()).not.toHaveTextContent(/\b0 passos/);
    });

    it('cada aviso por regra aparece com o texto humano, sem o código, em tom de nota', async () => {
        replies.set(url('week'), {
            status: 200,
            body: {
                ...WEEK,
                lastSyncedAt: '2026-12-09T14:00:00-03:00',
                alerts: [
                    { type: 'SLEEP_BELOW_NORMAL', current: 370, baseline: 450 },
                    { type: 'ACTIVITY_BELOW_NORMAL', current: 4100, baseline: 8200 },
                    { type: 'RESTING_HEART_RATE_HIGH', current: 66, baseline: 58 },
                    { type: 'DATA_STALE' },
                    // Tipo que a web ainda não conhece fica de fora.
                    { type: 'NEW_RULE' as HealthAlert['type'] },
                ],
            } satisfies HealthSummary,
        });
        renderPanel();

        const region = await screen.findByRole('region', { name: 'Avisos' });
        const notes = within(region).getAllByRole('note');
        expect(notes.map((note) => note.textContent)).toEqual([
            'Sono abaixo do normal: 6 h 10 min por noite nos últimos 3 dias (normal: 7 h 30 min).',
            'Menos passos que o normal: 4.100 por dia na última semana (normal: 8.200).',
            'Frequência cardíaca de repouso acima do normal: 66 bpm nos últimos 3 dias (normal: 58 bpm).',
            'Sem dados há 4 dias. Vale perguntar ao aluno se o app continua sincronizando.',
        ]);
        // O aviso fica no destaque suave, lido como nota: sem alarme.
        expect(notes[0]).toHaveClass('bg-accent');
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(region).toHaveTextContent('São um ponto de conversa, não um diagnóstico.');
        expect(region).not.toHaveTextContent(/_NORMAL|_HIGH|DATA_STALE|NEW_RULE/);
        expect(screen.getByText('Atualizado há 4 dias.')).toBeInTheDocument();
    });

    it('atividades por tipo: em português, da maior para a menor, e o tipo sem tradução vira "Outra atividade" (DEV-0343)', async () => {
        replies.set(url('week'), {
            status: 200,
            body: {
                ...WEEK,
                averages: {
                    ...WEEK.averages,
                    activities: [
                        { type: 'walking', minutes: 10 },
                        { type: 'paddle_board', minutes: 5 },
                        { type: 'cycling', minutes: 25 },
                        { type: 'underwater_hockey', minutes: 8 },
                        { type: 'strength_training', minutes: 12 },
                        { type: 'weightlifting', minutes: 6 },
                    ],
                },
            } satisfies HealthSummary,
        });
        renderPanel();

        const types = await screen.findByRole('list', { name: 'Atividades por tipo' });
        // Os sem tradução somam numa linha só, e os que dão o mesmo nome também.
        expect(
            within(types)
                .getAllByRole('listitem')
                .map((item) => item.textContent),
        ).toEqual(['Ciclismo 25 min', 'Musculação 18 min', 'Outra atividade 13 min', 'Caminhada 10 min']);
        expect(types).not.toHaveTextContent(/paddle|hockey|walking|cycling|_/);
    });

    it('não mostra nada de nutrição (BR-03) nem chama o nutrition-service', async () => {
        replies.set(url('week'), { status: 200, body: WEEK });
        const { container } = renderPanel();
        await screen.findByRole('list', { name: 'Métricas de saúde' });

        expect(container).not.toHaveTextContent(
            /refeiç|dieta|nutri|aliment|macro|proteí|carboidrat|gordura|consumid|ingerid|plano alimentar/i,
        );
        expect(requested.every((target) => target.startsWith(SUMMARY))).toBe(true);
    });
});

describe('textos do painel de saúde (DEV-0326)', () => {
    it('a última sincronização em minutos, horas ou dias', () => {
        expect(syncText('2026-12-13T15:00:00-03:00', NOW, 'aluno')).toBe('Atualizado há 1 minuto.');
        expect(syncText('2026-12-13T14:55:00-03:00', NOW, 'aluno')).toBe('Atualizado há 5 minutos.');
        expect(syncText('2026-12-13T14:01:00-03:00', NOW, 'aluno')).toBe('Atualizado há 59 minutos.');
        expect(syncText('2026-12-13T14:00:00-03:00', NOW, 'aluno')).toBe('Atualizado há 1 hora.');
        expect(syncText('2026-12-12T15:01:00-03:00', NOW, 'aluno')).toBe('Atualizado há 23 horas.');
        expect(syncText('2026-12-12T15:00:00-03:00', NOW, 'aluno')).toBe('Atualizado há 1 dia.');
        expect(syncText(undefined, NOW, 'aluno')).toBe('O aluno ainda não sincronizou.');
        expect(syncText(undefined, NOW, 'paciente')).toBe('O paciente ainda não sincronizou.');
    });

    it('aviso sem o valor mostra um traço, e dados parados sem a data não inventam os dias', () => {
        expect(alertText({ type: 'SLEEP_BELOW_NORMAL', baseline: 450 }, undefined, NOW, 'aluno')).toBe(
            'Sono abaixo do normal: — por noite nos últimos 3 dias (normal: 7 h 30 min).',
        );
        expect(alertText({ type: 'DATA_STALE' }, undefined, NOW, 'aluno')).toBe(
            'Sem dados recentes. Vale perguntar ao aluno se o app continua sincronizando.',
        );
    });

    it('sem a média do período, o resumo do gráfico não inventa uma, mesmo com dias com dado', () => {
        const summary: HealthSummary = {
            grouping: 'DAY',
            totals: [{ from: '2026-12-13', to: '2026-12-13', steps: 100 }],
            averages: {},
        };
        expect(chartSummary(HEALTH_METRICS[0]!, summary, 'dia')).toBe('Sem dado no período.');
    });

    it('o nome do tipo de atividade nunca é o código, nem com nome de propriedade de objeto (DEV-0343)', () => {
        expect(activityName('running')).toBe('Corrida');
        expect(activityName('strength_training')).toBe('Musculação');
        expect(activityName('kitesurfing')).toBe('Outra atividade');
        expect(activityName('constructor')).toBe('Outra atividade');
        expect(activityName(undefined)).toBe('Outra atividade');
    });

    it('a faixa da frequência cardíaca aparece com só um dos valores, com traço no outro (DEV-0343)', () => {
        expect(heartRateRange({ averages: { heartRate: { minimum: 50 } } })).toBe('Mínima 50 bpm · máxima —');
        expect(heartRateRange({ averages: { heartRate: { maximum: 170 } } })).toBe(
            'Mínima — · máxima 170 bpm',
        );
        expect(heartRateRange({ averages: { heartRate: { resting: 58 } } })).toBeUndefined();
        expect(heartRateRange({})).toBeUndefined();
    });

    it('o motivo do 403 sai do reason, e não do texto do título (DEV-0341)', () => {
        expect(healthProblemKind({ reason: 'HEALTH_CONSENT_REQUIRED', title: 'Outro texto' })).toBe(
            'NOT_SHARED',
        );
        expect(healthProblemKind({ reason: 'FREE_PLAN_LIMIT', title: 'Outro texto' })).toBe(
            'FREE_PLAN_LIMIT',
        );
        // Com o reason, o título não decide: código de outro bloqueio não vira motivo do painel.
        expect(healthProblemKind({ reason: 'TERMS_OUTDATED', title: 'Limite do plano grátis' })).toBeNull();
        expect(healthProblemKind({ reason: 'constructor' })).toBeNull();
    });

    it('servidor de antes do reason: o motivo ainda sai do título (DEV-0341)', () => {
        expect(healthProblemKind({ title: 'Dados de saúde não liberados' })).toBe('NOT_SHARED');
        expect(healthProblemKind({ title: 'Limite do plano grátis' })).toBe('FREE_PLAN_LIMIT');
        expect(healthProblemKind({ reason: null, title: 'Limite do plano grátis' })).toBe('FREE_PLAN_LIMIT');
        expect(healthProblemKind({ title: 'Forbidden' })).toBeNull();
        expect(healthProblemKind({})).toBeNull();
    });
});

import { paletteFor } from '@fithub/design-tokens';
import { render, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';

import {
    ApiProblemError,
    OfflineError,
    type BodySeries,
    type ClientEntitlement,
    type DailyNutrition,
    type HealthPeriod,
    type HealthSummary,
    type HealthSummaryTotals,
    type TrainingProgress,
} from '../../lib/api';
import { ThemeProvider } from '../../ui';
import type { ThemeStore } from '../../ui/ThemeProvider';
import { PlanProvider } from '../plan/PlanProvider';
import type { ProgressApi } from '../progress/progressApi';
import type { HealthConsentsApi } from './healthConsentsApi';
import type { HealthPanelApi } from './healthPanel';
import { HealthPanelScreen } from './HealthPanelScreen';

jest.mock('expo-secure-store', () => ({ __esModule: true }));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

// Sábado, 13/12/2026: a semana vai de 07/12 a 13/12.
const NOW = new Date(2026, 11, 13, 10, 0);

const day = (date: string, metrics: Partial<HealthSummaryTotals> = {}): HealthSummaryTotals => ({
    from: date,
    to: date,
    ...metrics,
});

const HEART = { resting: 58, average: 70, minimum: 50, maximum: 150 };

/** A semana com relógio: passos, sono, coração e atividades, com um dia sem nada (09/12). */
const WEEK: HealthSummary = {
    period: 'week',
    grouping: 'DAY',
    from: '2026-12-07',
    to: '2026-12-13',
    lastSyncedAt: '2026-12-13T12:55:00Z',
    alerts: [],
    totals: [
        day('2026-12-07', {
            steps: 8000,
            distanceMeters: 6000,
            sleep: { totalMinutes: 420 },
            heartRate: HEART,
            activities: [{ type: 'running', minutes: 30, sessions: 1 }],
        }),
        day('2026-12-08', {
            steps: 12000,
            sleep: { totalMinutes: 480 },
            activities: [
                { type: 'strength_training', minutes: 60, sessions: 1 },
                { type: 'running', minutes: 20, sessions: 1 },
            ],
        }),
        day('2026-12-09'),
        day('2026-12-10', {
            steps: 6000,
            sleep: { totalMinutes: 400 },
            activities: [{ type: 'kitesurfing', minutes: 10, sessions: 1 }],
        }),
        day('2026-12-11', { steps: 7000 }),
        day('2026-12-12', { steps: 7000 }),
        day('2026-12-13', { steps: 7000 }),
    ],
    averages: {
        steps: 7833,
        distanceMeters: 5200,
        sleep: { totalMinutes: 433 },
        heartRate: HEART,
        activities: [{ type: 'running', minutes: 7 }],
    },
};

/** As 12 semanas em blocos de 7 dias: dois blocos com passos, sem distância nem atividades. */
const TWELVE_WEEKS: HealthSummary = {
    period: '12w',
    grouping: 'WEEK',
    from: '2026-09-21',
    to: '2026-12-13',
    lastSyncedAt: '2026-12-13T12:55:00Z',
    alerts: [],
    totals: [
        { from: '2026-11-30', to: '2026-12-06', steps: 50000, sleep: { totalMinutes: 410 } },
        { from: '2026-12-07', to: '2026-12-13', steps: 54000, sleep: { totalMinutes: 433 } },
    ],
    averages: { steps: 7429, sleep: { totalMinutes: 421 } },
};

/** Só o celular: passos e distância, sem sono nem coração. */
const PHONE_ONLY: HealthSummary = {
    period: 'week',
    grouping: 'DAY',
    lastSyncedAt: '2026-12-13T12:55:00Z',
    alerts: [],
    totals: [day('2026-12-12', { steps: 5000, distanceMeters: 3500 }), day('2026-12-13', { steps: 4000 })],
    averages: { steps: 4500, distanceMeters: 3500 },
};

const TRAINING: TrainingProgress = { adherence: { done: 3, expected: 4, percent: 75 } };
const NUTRITION: DailyNutrition = {
    period: 'week',
    days: [
        { from: '2026-12-11', to: '2026-12-11', adherence: 80, proteinG: 120.4 },
        { from: '2026-12-12', to: '2026-12-12', adherence: 90, proteinG: 129.6 },
        { from: '2026-12-13', to: '2026-12-13' },
    ],
};
// Fora de ordem e com uma pesagem antes do período, que não entra na variação.
const BODY: BodySeries = {
    weightKg: [
        { date: '2026-11-01', value: 83 },
        { date: '2026-12-12', value: 78.8 },
        { date: '2026-12-08', value: 80 },
    ],
};

function fakeApis({
    summary = async () => WEEK,
    nutrition = async () => NUTRITION,
    training = async () => TRAINING,
    body = async () => BODY,
    consents,
    links,
}: {
    summary?: (period: HealthPeriod) => Promise<HealthSummary>;
    nutrition?: (period: HealthPeriod) => Promise<DailyNutrition>;
    training?: (from: string) => Promise<TrainingProgress>;
    body?: () => Promise<BodySeries>;
    consents?: HealthConsentsApi['consents'];
    links?: HealthConsentsApi['links'];
} = {}) {
    const panel: HealthPanelApi = { summary: jest.fn(summary), nutrition: jest.fn(nutrition) };
    const progress: ProgressApi = { training: jest.fn(training), diet: jest.fn(), body: jest.fn(body) };
    const who: HealthConsentsApi = {
        consents: jest.fn(
            consents ??
                (async () => ({
                    termsVersion: 'v1',
                    termsText: 'Termo.',
                    consents: [
                        {
                            linkId: 'link-1',
                            professionalId: 'prof-1',
                            professionalType: 'PERSONAL_TRAINER' as const,
                            granted: true,
                        },
                        {
                            linkId: 'link-2',
                            professionalId: 'prof-2',
                            professionalType: 'NUTRITIONIST' as const,
                            granted: false,
                        },
                    ],
                })),
        ),
        links: jest.fn(
            links ??
                (async () => [
                    {
                        id: 'link-1',
                        professionalName: 'Ana Personal',
                        professionalType: 'PERSONAL_TRAINER' as const,
                    },
                    {
                        id: 'link-2',
                        professionalName: 'Caio Nutri',
                        professionalType: 'NUTRITIONIST' as const,
                    },
                ]),
        ),
        change: jest.fn(),
    };
    return { panel, progress, who };
}

const PLUS: ClientEntitlement = { plan: 'PLUS', reason: 'PAID', linkedUntil: null };
const FREE: ClientEntitlement = { plan: 'FREE', linkedUntil: null };

/** O painel com o período guardado fora dele, como na aba Evolução. */
function Panel({
    apis,
    initial = 'week',
    onOpenConsents = () => undefined,
    onConnect = () => undefined,
}: {
    apis: ReturnType<typeof fakeApis>;
    initial?: HealthPeriod;
    onOpenConsents?: () => void;
    onConnect?: () => void;
}) {
    const [period, setPeriod] = useState<HealthPeriod>(initial);
    return (
        <HealthPanelScreen
            api={apis.panel}
            progress={apis.progress}
            consents={apis.who}
            period={period}
            onPeriod={setPeriod}
            now={NOW}
            onOpenConsents={onOpenConsents}
            onConnect={onConnect}
        />
    );
}

/** O plano lido pela área (DEV-0237); `null` é o plano que não veio (a API decide). */
function withPlan(entitlement: ClientEntitlement | null, ui: ReactElement) {
    return <PlanProvider api={{ fetchEntitlement: async () => entitlement }}>{ui}</PlanProvider>;
}

/** Promessa resolvida à mão, para segurar uma resposta. */
function pending<T>() {
    return () => new Promise<T>(() => undefined);
}

/** O valor de uma linha do "Cruzando com o FitHub" ou da frequência cardíaca, pelo nome que o leitor de tela lê. */
async function row(label: string) {
    return screen.findByLabelText(label);
}

describe('painel "Saúde" no Plus (DEV-0324)', () => {
    // Critério 1: passos e sono com a média, atividades, FC de repouso; critério 4: o resumo em texto dos gráficos.
    it('a semana mostra passos e sono com a média e o resumo em texto, a distância, a FC e as atividades em português', async () => {
        await render(withPlan(PLUS, <Panel apis={fakeApis()} />));

        expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();
        expect(screen.getByText('média de 7.833 por dia')).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Passos por dia: média de 7.833 por dia. Maior dia: 12.000 em 08/12. 6 de 7 dias com dados.',
            ),
        ).toBeOnTheScreen();
        expect(screen.getByLabelText('Distância, média de 5,2 quilômetros por dia')).toHaveTextContent(
            'Distância: 5,2 km por dia',
        );

        expect(screen.getByRole('header', { name: 'Sono por noite' })).toBeOnTheScreen();
        expect(screen.getByText('média de 7 h 13 min')).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Sono por noite: média de 7 horas e 13 minutos. Maior dia: 8 horas e 0 minutos em 08/12. ' +
                    '3 de 7 dias com dados.',
            ),
        ).toBeOnTheScreen();

        // Os gráficos são imagens com nome para o leitor de tela; o dia sem dado é um traço, nunca uma barra de zero.
        const steps = screen.getByRole('image', { name: 'Gráfico de passos por dia' });
        expect(within(steps).getAllByTestId('bar')).toHaveLength(6);
        expect(within(steps).getAllByTestId('bar-missing')).toHaveLength(1);
        const sleep = screen.getByRole('image', { name: 'Gráfico de sono por noite' });
        expect(within(sleep).getAllByTestId('bar')).toHaveLength(3);
        expect(within(sleep).getAllByTestId('bar-missing')).toHaveLength(4);

        expect(screen.getByRole('header', { name: 'Frequência cardíaca' })).toBeOnTheScreen();
        for (const label of [
            'Frequência cardíaca de repouso, 58 batimentos por minuto',
            'Frequência cardíaca média, 70 batimentos por minuto',
            'Frequência cardíaca mínima, 50 batimentos por minuto',
            'Frequência cardíaca máxima, 150 batimentos por minuto',
        ]) {
            expect(screen.getByLabelText(label)).toBeOnTheScreen();
        }

        // Atividades da semana por tipo, em português e da que teve mais minutos para a que teve menos.
        expect(screen.getByRole('header', { name: 'Atividades da semana' })).toBeOnTheScreen();
        const names = ['Musculação', 'Corrida', 'Outra atividade'];
        expect(
            screen.getAllByText(new RegExp(`^(${names.join('|')})$`)).map((node) => node.props.children),
        ).toEqual(names);
        expect(screen.getByText('1 sessão · 1 h 0 min')).toBeOnTheScreen();
        expect(screen.getByText('2 sessões · 50 min')).toBeOnTheScreen();
        expect(screen.getByText('1 sessão · 10 min')).toBeOnTheScreen();
        expect(screen.queryByText(/kitesurfing|strength_training/)).not.toBeOnTheScreen();
        expect(screen.queryByText('Disponível no Plus')).not.toBeOnTheScreen();
    });

    // Critério 2: o bloco é composto no app, um serviço por linha, nas janelas do período.
    it('"Cruzando com o FitHub" junta treinos, dieta, proteína e peso do período, cada um do seu serviço', async () => {
        const apis = fakeApis();
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await screen.findByRole('header', { name: 'Cruzando com o FitHub' })).toBeOnTheScreen();
        expect(await row('Treinos feitos, 3 de 4')).toBeOnTheScreen();
        // A média só dos dias com o valor: o dia sem plano nem refeição marcada não entra como zero.
        expect(await row('Dieta seguida, 85%')).toBeOnTheScreen();
        expect(await row('Proteína (estimada), 125 g/dia')).toBeOnTheScreen();
        // Da pesagem mais antiga do período (80 kg em 08/12) para a mais nova (78,8 kg em 12/12).
        expect(await row('Peso, −1,2 kg')).toBeOnTheScreen();

        expect(apis.panel.summary).toHaveBeenCalledWith('week');
        expect(apis.panel.nutrition).toHaveBeenCalledWith('week');
        expect(apis.progress.training).toHaveBeenCalledWith('2026-12-07');
        expect(apis.progress.body).toHaveBeenCalledTimes(1);
    });

    it('o Mês e as 12 semanas leem o período escolhido, com as barras por semana nas 12 semanas', async () => {
        const user = userEvent.setup();
        const apis = fakeApis({
            summary: async (period) => (period === '12w' ? TWELVE_WEEKS : { ...WEEK, period }),
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));
        await screen.findByRole('header', { name: 'Passos por dia' });

        await user.press(screen.getByRole('checkbox', { name: 'Mês' }));
        await waitFor(() => expect(apis.panel.summary).toHaveBeenCalledWith('month'));
        expect(apis.panel.nutrition).toHaveBeenCalledWith('month');
        expect(apis.progress.training).toHaveBeenCalledWith('2026-11-14');
        expect(await screen.findByRole('header', { name: 'Atividades do mês' })).toBeOnTheScreen();

        await user.press(screen.getByRole('checkbox', { name: '12 semanas' }));
        expect(await screen.findByRole('header', { name: 'Passos por semana' })).toBeOnTheScreen();
        expect(apis.panel.nutrition).toHaveBeenCalledWith('12w');
        expect(apis.progress.training).toHaveBeenCalledWith('2026-09-21');
        expect(
            screen.getByText(
                'Passos por semana: média de 7.429 por dia. Maior semana: 54.000 de 07/12 a 13/12. ' +
                    '2 de 2 semanas com dados.',
            ),
        ).toBeOnTheScreen();
        // Sem distância e sem atividades no período: nada de "Distância", e as atividades dizem que não houve.
        expect(screen.queryByText(/Distância/)).not.toBeOnTheScreen();
        expect(screen.getByText('Nenhuma atividade registrada no período.')).toBeOnTheScreen();
        expect(screen.queryByText('Disponível no Plus')).not.toBeOnTheScreen();
    });

    // Critério 4: o modo escuro vem dos tokens.
    it('no modo escuro, as barras e os textos usam as cores do tema escuro', async () => {
        const dark: ThemeStore = { read: async () => 'dark', write: async () => undefined };
        await render(
            <ThemeProvider store={dark}>{withPlan(PLUS, <Panel apis={fakeApis()} />)}</ThemeProvider>,
        );

        await waitFor(() =>
            expect(
                within(screen.getByRole('image', { name: 'Gráfico de passos por dia' })).getAllByTestId(
                    'bar',
                )[0],
            ).toHaveStyle({ backgroundColor: paletteFor('dark').accent }),
        );
        expect(
            within(screen.getByRole('image', { name: 'Gráfico de sono por noite' })).getAllByTestId('bar')[0],
        ).toHaveStyle({ backgroundColor: paletteFor('dark').onAccentSoft });
        expect(screen.getByText('média de 7.833 por dia')).toHaveStyle({
            color: paletteFor('dark').textSecondary,
        });
    });
});

describe('painel "Saúde" no grátis (DEV-0324, DEV-0237)', () => {
    // Critério 3: o mês e as 12 semanas mostram "Disponível no Plus", sem preço nem link.
    it('o Mês e as 12 semanas mostram "Disponível no Plus", sem preço nem link, e não leem nada', async () => {
        const user = userEvent.setup();
        const apis = fakeApis();
        await render(withPlan(FREE, <Panel apis={apis} />));
        await screen.findByRole('header', { name: 'Passos por dia' });

        for (const period of ['Mês', '12 semanas']) {
            await user.press(screen.getByRole('checkbox', { name: period }));
            const notice = await screen.findByLabelText(
                'Disponível no Plus. Mês e 12 semanas: veja a tendência do seu sono e da sua atividade ao longo do tempo.',
            );
            expect(notice).toBeOnTheScreen();
            expect(within(notice).queryByRole('button')).not.toBeOnTheScreen();
            expect(within(notice).queryByRole('link')).not.toBeOnTheScreen();
            expect(screen.queryByText(/R\$|assin/i)).not.toBeOnTheScreen();
            expect(screen.queryByRole('header', { name: /^Passos/ })).not.toBeOnTheScreen();
            expect(screen.queryByRole('header', { name: 'Cruzando com o FitHub' })).not.toBeOnTheScreen();
        }
        // Só a semana foi lida; o "Quem vê" continua.
        for (const read of [apis.panel.summary, apis.panel.nutrition]) {
            expect(read).toHaveBeenCalledTimes(1);
            expect(read).toHaveBeenCalledWith('week');
        }
        expect(apis.progress.training).toHaveBeenCalledTimes(1);
        expect(apis.progress.body).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('header', { name: 'Quem vê' })).toBeOnTheScreen();
    });

    it('a semana mostra o painel inteiro', async () => {
        await render(withPlan(FREE, <Panel apis={fakeApis()} />));

        expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();
        expect(await row('Treinos feitos, 3 de 4')).toBeOnTheScreen();
        expect(screen.queryByText('Disponível no Plus')).not.toBeOnTheScreen();
    });

    it('com o plano que não veio, o mês vai à API, e o limite do grátis aparece com a explicação dela', async () => {
        const limit = async () => {
            throw new ApiProblemError(403, 'No plano grátis, só a última semana.', {});
        };
        const apis = fakeApis({ summary: limit, nutrition: limit });
        await render(withPlan(null, <Panel apis={apis} initial="month" />));

        expect((await screen.findAllByText('No plano grátis, só a última semana.')).length).toBeGreaterThan(
            0,
        );
        expect(apis.panel.summary).toHaveBeenCalledWith('month');
        expect(screen.queryByText('Disponível no Plus')).not.toBeOnTheScreen();
    });
});

describe('painel "Saúde" sem dados e só com o celular (DEV-0324)', () => {
    // Critério 5: sem dados.
    it('sem dados e sem sincronização, convida a conectar o app de saúde', async () => {
        const user = userEvent.setup();
        const onConnect = jest.fn();
        const empty: HealthSummary = {
            period: 'week',
            alerts: [],
            totals: [day('2026-12-13')],
            averages: {},
        };
        await render(
            withPlan(PLUS, <Panel apis={fakeApis({ summary: async () => empty })} onConnect={onConnect} />),
        );

        expect(await screen.findByRole('header', { name: 'Ainda sem dados de saúde' })).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Conectar app de saúde' }));
        expect(onConnect).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('image')).not.toBeOnTheScreen();
        // O resto do painel continua: o FitHub tem os próprios dados.
        expect(await row('Treinos feitos, 3 de 4')).toBeOnTheScreen();
    });

    it('sem dados no período, mas já sincronizado, diz que não há dados sem o convite', async () => {
        const empty: HealthSummary = {
            period: 'week',
            alerts: [],
            lastSyncedAt: '2026-11-01T10:00:00Z',
            totals: [day('2026-12-13')],
        };
        await render(withPlan(PLUS, <Panel apis={fakeApis({ summary: async () => empty })} />));

        expect(
            await screen.findByRole('header', { name: 'Sem dados de saúde no período' }),
        ).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Conectar app de saúde' })).not.toBeOnTheScreen();
    });

    // Critério 5: só celular (sem relógio).
    it('só com o celular, mostra passos e distância com o texto do relógio, sem sono nem coração', async () => {
        await render(withPlan(PLUS, <Panel apis={fakeApis({ summary: async () => PHONE_ONLY })} />));

        expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();
        expect(screen.getByText('Distância: 3,5 km por dia')).toBeOnTheScreen();
        expect(screen.getByText(/^Sem relógio\? Passos e distância vêm só do celular/)).toBeOnTheScreen();
        expect(screen.queryByRole('header', { name: 'Sono por noite' })).not.toBeOnTheScreen();
        expect(screen.queryByRole('header', { name: 'Frequência cardíaca' })).not.toBeOnTheScreen();
    });

    it('o relógio que só mede o sono, ou só o coração, não vira o painel do celular', async () => {
        const onlySleep: HealthSummary = {
            ...PHONE_ONLY,
            totals: [day('2026-12-13', { steps: 4000, sleep: { totalMinutes: 400 } })],
        };
        const view = await render(
            withPlan(PLUS, <Panel apis={fakeApis({ summary: async () => onlySleep })} />),
        );
        expect(await screen.findByRole('header', { name: 'Sono por noite' })).toBeOnTheScreen();
        expect(screen.queryByText(/^Sem relógio\?/)).not.toBeOnTheScreen();
        await view.unmount();

        const onlyHeart: HealthSummary = {
            ...PHONE_ONLY,
            totals: [day('2026-12-13', { steps: 4000, heartRate: { resting: 60 } })],
            averages: { steps: 4000, heartRate: { resting: 60 } },
        };
        await render(withPlan(PLUS, <Panel apis={fakeApis({ summary: async () => onlyHeart })} />));
        expect(await screen.findByRole('header', { name: 'Frequência cardíaca' })).toBeOnTheScreen();
        expect(
            screen.getByLabelText('Frequência cardíaca de repouso, 60 batimentos por minuto'),
        ).toBeOnTheScreen();
        // Só a FC que veio: a média, a mínima e a máxima que não vieram não aparecem, nem como "NaN bpm".
        expect(screen.queryByLabelText(/^Frequência cardíaca (média|mínima|máxima)/)).not.toBeOnTheScreen();
        expect(screen.queryByText(/NaN/)).not.toBeOnTheScreen();
        expect(screen.queryByText(/^Sem relógio\?/)).not.toBeOnTheScreen();
    });
});

describe('painel "Saúde": leituras, falhas e "Quem vê" (DEV-0324)', () => {
    it('carregando, cada bloco diz que carrega, sem afirmar que não há dado', async () => {
        const apis = fakeApis({
            summary: pending(),
            nutrition: pending(),
            training: pending(),
            body: pending(),
            consents: pending(),
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await screen.findByText('Carregando os dados de saúde…')).toBeOnTheScreen();
        expect(screen.getByText('Carregando quem vê seus dados…')).toBeOnTheScreen();
        for (const label of ['Treinos feitos', 'Dieta seguida', 'Proteína (estimada)', 'Peso']) {
            expect(screen.getByLabelText(`${label}, carregando`)).toBeOnTheScreen();
        }
        expect(screen.queryByText(/^Sem |^Nenhum|Ainda sem/)).not.toBeOnTheScreen();
    });

    it('a falha de uma leitura não derruba as outras, e o "Tentar de novo" relê', async () => {
        const user = userEvent.setup();
        let fail = true;
        const apis = fakeApis({
            summary: async () => {
                if (fail) throw new OfflineError();
                return WEEK;
            },
            body: async () => {
                if (fail) throw new ApiProblemError(500, 'Falhou.', {});
                return BODY;
            },
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await screen.findByText(/Sem conexão com o FitHub/)).toBeOnTheScreen();
        expect(await row('Peso, Não foi possível carregar')).toBeOnTheScreen();
        expect(await row('Treinos feitos, 3 de 4')).toBeOnTheScreen();
        expect(await row('Dieta seguida, 85%')).toBeOnTheScreen();

        fail = false;
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();
        expect(await row('Peso, −1,2 kg')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeOnTheScreen();
    });

    it('sem ficha, sem plano alimentar, sem refeição marcada e sem pesagem no período, cada linha diz o que falta', async () => {
        const apis = fakeApis({
            training: async () => ({}),
            nutrition: async () => ({ days: [{ from: '2026-12-13', to: '2026-12-13' }] }),
            body: async () => ({ weightKg: [{ date: '2026-11-01', value: 83 }] }),
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await row('Treinos feitos, Sem ficha no período')).toBeOnTheScreen();
        expect(await row('Dieta seguida, Sem plano alimentar no período')).toBeOnTheScreen();
        expect(await row('Proteína (estimada), Sem refeição marcada no período')).toBeOnTheScreen();
        expect(await row('Peso, Sem pesagem no período')).toBeOnTheScreen();
    });

    it('ficha publicada há pouco e uma pesagem só: os feitos sem fração e o peso da pesagem', async () => {
        const apis = fakeApis({
            training: async () => ({ adherence: { done: 1, expected: 0.4, percent: 100 } }),
            body: async () => ({ weightKg: [{ date: '2026-12-10', value: 78.8 }] }),
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await row('Treinos feitos, 1 feitos')).toBeOnTheScreen();
        expect(await row('Peso, 78,8 kg')).toBeOnTheScreen();
    });

    // Critério 1: o bloco "Quem vê" leva à tela dos aceites (DEV-0337).
    it('"Quem vê" lista cada profissional com o aceite e leva aos aceites', async () => {
        const user = userEvent.setup();
        const onOpenConsents = jest.fn();
        await render(withPlan(PLUS, <Panel apis={fakeApis()} onOpenConsents={onOpenConsents} />));

        expect(await screen.findByText('Ana Personal')).toBeOnTheScreen();
        expect(screen.getByText('ligado')).toBeOnTheScreen();
        expect(screen.getByText('Caio Nutri')).toBeOnTheScreen();
        expect(screen.getByText('desligado')).toBeOnTheScreen();
        // Cada aceite ao lado do seu profissional: a Ana aceitou, o Caio não.
        expect(
            screen
                .getAllByText(/^(Ana Personal|Caio Nutri|ligado|desligado)$/)
                .map((node) => node.props.children),
        ).toEqual(['Ana Personal', 'ligado', 'Caio Nutri', 'desligado']);
        expect(screen.queryByText('Nenhum profissional vinculado.')).not.toBeOnTheScreen();
        expect(screen.queryByText('Carregando quem vê seus dados…')).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Escolher quem vê' }));
        expect(onOpenConsents).toHaveBeenCalledTimes(1);
    });

    it('"Quem vê" que falha diz o erro no bloco, e o "Tentar de novo" relê os aceites', async () => {
        const user = userEvent.setup();
        let fail = true;
        const apis = fakeApis({
            consents: async () => {
                if (fail) throw new OfflineError();
                return { termsVersion: 'v1', termsText: 'Termo.', consents: [] };
            },
        });
        await render(withPlan(PLUS, <Panel apis={apis} />));

        expect(await screen.findByText(/Sem conexão com o FitHub/)).toBeOnTheScreen();
        expect(screen.queryByText('Carregando quem vê seus dados…')).not.toBeOnTheScreen();
        // Os outros blocos leram: o erro e o "Tentar de novo" vêm só dos aceites.
        expect(await screen.findByRole('header', { name: 'Passos por dia' })).toBeOnTheScreen();

        fail = false;
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText('Nenhum profissional vinculado.')).toBeOnTheScreen();
        expect(screen.queryByText(/Sem conexão com o FitHub/)).not.toBeOnTheScreen();
        expect(apis.who.consents).toHaveBeenCalledTimes(2);
    });

    it('"Quem vê" sem os nomes dos vínculos mostra o tipo, e sem vínculo diz que não há profissional', async () => {
        const failedLinks = fakeApis({
            links: async () => {
                throw new OfflineError();
            },
        });
        const view = await render(withPlan(PLUS, <Panel apis={failedLinks} />));
        expect(await screen.findByText('Personal trainer')).toBeOnTheScreen();
        expect(screen.getByText('Nutricionista')).toBeOnTheScreen();
        await view.unmount();

        const none = fakeApis({
            consents: async () => ({ termsVersion: 'v1', termsText: 'Termo.', consents: [] }),
        });
        await render(withPlan(PLUS, <Panel apis={none} />));
        expect(await screen.findByText('Nenhum profissional vinculado.')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Escolher quem vê' })).toBeOnTheScreen();
    });
});

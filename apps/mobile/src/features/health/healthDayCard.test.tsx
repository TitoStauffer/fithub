import { paletteFor } from '@fithub/design-tokens';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { ApiProblemError, OfflineError, type HealthSummary, type HealthSummaryTotals } from '../../lib/api';
import { ThemeProvider } from '../../ui';
import { disabledOpacity } from '../../ui/theme';
import type { ThemeStore } from '../../ui/ThemeProvider';
import { HealthDayCard } from './HealthDayCard';
import type { HealthReading } from './healthDays';
import type { HealthConnection, HealthPlatform } from './healthPlatform';
import { createHealthSync, type SyncMarkerStore } from './healthSync';
import { HealthSyncProvider } from './HealthSyncProvider';

jest.mock('expo-secure-store', () => ({ __esModule: true }));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

function fakePlatform(
    status: HealthConnection = 'connected',
    overrides: Partial<HealthPlatform> = {},
): HealthPlatform {
    return {
        name: 'Health Connect',
        reportsDenial: true,
        status: jest.fn(async () => status),
        requestPermission: jest.fn(async () => 'connected' as const),
        openSettings: jest.fn(async () => undefined),
        read: jest.fn(async (): Promise<HealthReading> => ({ daily: [], sleep: [], workouts: [] })),
        ...overrides,
    };
}

/** Promessa resolvida à mão, para segurar uma resposta. */
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

/** O último envio há 5 minutos: ao abrir, a sincronização automática espera o intervalo de 15 minutos. */
function recentStore(): SyncMarkerStore {
    return {
        read: jest.fn(async () => new Date(Date.now() - 5 * 60_000)),
        write: jest.fn(async () => undefined),
    };
}

/** A semana com o dia de hoje por último, como a API devolve (DEV-0319). */
function week(today: Partial<HealthSummaryTotals>, alerts: HealthSummary['alerts'] = []): HealthSummary {
    return {
        period: 'week',
        grouping: 'DAY',
        from: '2026-12-07',
        to: '2026-12-13',
        totals: [
            { from: '2026-12-12', to: '2026-12-12', steps: 3000 },
            { from: '2026-12-13', to: '2026-12-13', ...today },
        ],
        alerts,
    };
}

const FULL: Partial<HealthSummaryTotals> = {
    steps: 8432,
    distanceMeters: 5230,
    activeCalories: 320,
    sleep: { totalMinutes: 452 },
    heartRate: { resting: 58, average: 72 },
};

// O celular também estima calorias, mas o esboço mostra só passos e distância sem relógio.
const PHONE_ONLY: Partial<HealthSummaryTotals> = { steps: 6120, distanceMeters: 4100, activeCalories: 210 };

function setup({
    platform = fakePlatform(),
    loadWeek = jest.fn(async () => week(FULL)),
    store = recentStore(),
    enabled = true,
    wrap = (node: ReactElement) => node,
}: {
    platform?: HealthPlatform;
    loadWeek?: jest.Mock<Promise<HealthSummary>, []>;
    store?: SyncMarkerStore;
    enabled?: boolean;
    wrap?: (node: ReactElement) => ReactElement;
} = {}) {
    const onConnect = jest.fn();
    const sync = createHealthSync({ platform, send: jest.fn(async () => undefined), store });
    const ui = wrap(
        <HealthSyncProvider sync={sync} enabled={enabled}>
            <HealthDayCard platform={platform} loadWeek={loadWeek} onConnect={onConnect} />
        </HealthSyncProvider>,
    );
    return { ui, platform, loadWeek, onConnect };
}

describe('HealthDayCard', () => {
    // Critério 1 e 4: passos, sono, calorias ativas e FC de repouso do dia na grade 2×2 do esboço, cada número com o nome
    // para o leitor de tela, o último envio e o "Atualizar" no cabeçalho (aprendizado criterio-de-tela-por-item).
    it('completo: a grade 2×2 de hoje, com o nome no leitor de tela, o último envio e o "Atualizar"', async () => {
        const { ui, loadWeek } = setup();
        await render(ui);

        expect(await screen.findByRole('header', { name: 'Seu dia' })).toBeOnTheScreen();
        const steps = await screen.findByLabelText('Passos, 8.432');
        expect(steps).toHaveTextContent('Passos8.432');
        // Cada número é um elemento só para o leitor de tela: o rótulo e o valor lidos juntos.
        expect(steps).toHaveProp('accessible', true);
        // Com relógio, a grade é a do esboço, nessa ordem; a distância fica fora.
        expect(screen.queryByTestId('health-distance')).not.toBeOnTheScreen();
        expect(
            screen
                .getAllByTestId(/^health-(steps|sleep|calories|restingHeartRate)$/)
                .map((tile) => tile.props.testID as string),
        ).toEqual(['health-steps', 'health-sleep', 'health-calories', 'health-restingHeartRate']);
        expect(screen.getByLabelText('Calorias ativas, 320 quilocalorias')).toHaveTextContent(
            'Calorias ativas320 kcal',
        );
        expect(screen.getByLabelText('Sono, 7 horas e 32 minutos')).toHaveTextContent('Sono7 h 32 min');
        expect(
            screen.getByLabelText('Frequência cardíaca de repouso, 58 batimentos por minuto'),
        ).toHaveTextContent('FC repouso58 bpm');
        // O dia de ontem (3.000 passos) não entra: só o último dia da semana, que é hoje.
        expect(screen.queryByText('3.000')).not.toBeOnTheScreen();
        expect(screen.queryByText(/Sem relógio\?/)).not.toBeOnTheScreen();
        expect(screen.queryByText('Ainda sem dados de hoje.')).not.toBeOnTheScreen();
        // No cabeçalho, compacto: há quanto tempo foi o último envio e o "Atualizar" como ícone com nome.
        expect(screen.getByText('há 5 min')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled();
        expect(screen.queryByTestId('health-alert')).not.toBeOnTheScreen();
        expect(loadWeek).toHaveBeenCalledTimes(1);
    });

    it('carregando: o esqueleto no lugar dos números, com o "Atualizar" já na tela', async () => {
        const pending = deferred<HealthSummary>();
        const { ui } = setup({ loadWeek: jest.fn(() => pending.promise) });
        await render(ui);

        expect(await screen.findByRole('header', { name: 'Seu dia' })).toBeOnTheScreen();
        expect(screen.getByTestId('skeleton', { includeHiddenElements: true })).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Atualizar' })).toBeOnTheScreen();
        await act(async () => pending.resolve(week(FULL)));

        expect(await screen.findByLabelText('Passos, 8.432')).toBeOnTheScreen();
        expect(screen.queryByTestId('skeleton', { includeHiddenElements: true })).not.toBeOnTheScreen();
    });

    it('o leitor de tela ouve "1 hora e 1 minuto" no singular', async () => {
        const { ui } = setup({ loadWeek: jest.fn(async () => week({ sleep: { totalMinutes: 61 } })) });
        await render(ui);

        expect(await screen.findByLabelText('Sono, 1 hora e 1 minuto')).toHaveTextContent('Sono1 h 1 min');
    });

    // Critério 2: sem relógio, só passos e distância, sem buraco, e o texto de que sono e coração aparecem depois.
    it('só celular: passos e distância, sem as outras métricas, e o aviso de que sono e coração aparecem com dados', async () => {
        const { ui } = setup({ loadWeek: jest.fn(async () => week(PHONE_ONLY)) });
        await render(ui);

        expect(await screen.findByLabelText('Passos, 6.120')).toBeOnTheScreen();
        expect(screen.getByLabelText('Distância, 4,1 quilômetros')).toBeOnTheScreen();
        expect(screen.queryByTestId('health-calories')).not.toBeOnTheScreen();
        expect(screen.queryByTestId('health-sleep')).not.toBeOnTheScreen();
        expect(screen.queryByTestId('health-restingHeartRate')).not.toBeOnTheScreen();
        expect(screen.queryByText(/NaN|undefined|—/)).not.toBeOnTheScreen();
        expect(
            screen.getByText(
                'Sem relógio? Passos e distância vêm só do celular; sono e coração aparecem quando houver dados.',
            ),
        ).toBeOnTheScreen();
    });

    // Cada termo do "só celular": com um dos dois (sono ou coração), o texto não aparece.
    it.each([
        ['só o sono', { steps: 5000, sleep: { totalMinutes: 400 } }, 'health-sleep'],
        ['só o coração', { steps: 5000, heartRate: { resting: 60 } }, 'health-restingHeartRate'],
        // O relógio que manda a FC média sem a de repouso também é relógio.
        ['só a FC média', { steps: 5000, heartRate: { average: 72 } }, 'health-steps'],
    ])('com %s do relógio, mostra o que veio e não diz que falta relógio', async (_case, today, testId) => {
        const { ui } = setup({ loadWeek: jest.fn(async () => week(today)) });
        await render(ui);

        expect(await screen.findByTestId(testId)).toBeOnTheScreen();
        expect(screen.queryByText(/Sem relógio\?/)).not.toBeOnTheScreen();
    });

    // Cada termo do lado do celular: só os passos ou só a distância já bastam para o texto do relógio.
    it.each([
        ['só os passos', { steps: 5000 }, 'health-steps'],
        ['só a distância', { distanceMeters: 3200 }, 'health-distance'],
    ])(
        'com %s do celular, diz que sono e coração aparecem quando houver dados',
        async (_case, today, testId) => {
            const { ui } = setup({ loadWeek: jest.fn(async () => week(today)) });
            await render(ui);

            expect(await screen.findByTestId(testId)).toBeOnTheScreen();
            expect(screen.getByText(/Sem relógio\?/)).toBeOnTheScreen();
        },
    );

    it('sem nenhum dado hoje, diz que ainda não há dados, sem número nenhum', async () => {
        const { ui } = setup({ loadWeek: jest.fn(async () => week({})) });
        await render(ui);

        expect(await screen.findByText('Ainda sem dados de hoje.')).toBeOnTheScreen();
        expect(
            screen.queryByTestId(/^health-(steps|distance|calories|sleep|restingHeartRate)$/),
        ).not.toBeOnTheScreen();
        expect(screen.queryByText(/NaN|undefined/)).not.toBeOnTheScreen();
        // O dia vazio não é "só celular": nada de texto do relógio.
        expect(screen.queryByText(/Sem relógio\?/)).not.toBeOnTheScreen();
    });

    // Critério 3: sem conexão, o cartão vira um convite discreto, que leva à tela de conexão.
    it.each<HealthConnection>(['notConnected', 'denied'])(
        'sem conexão (%s), um convite discreto para conectar o app de saúde, sem ler o resumo',
        async (status) => {
            const user = userEvent.setup();
            const { ui, loadWeek, onConnect } = setup({ platform: fakePlatform(status) });
            await render(ui);

            const invite = await screen.findByRole('button', {
                name: 'Conectar app de saúde, Veja aqui seus passos, sono e coração do dia, pelo Health Connect.',
            });
            expect(screen.queryByRole('header', { name: 'Seu dia' })).not.toBeOnTheScreen();
            expect(screen.queryByRole('button', { name: 'Atualizar' })).not.toBeOnTheScreen();
            await user.press(invite);
            expect(onConnect).toHaveBeenCalledTimes(1);
            expect(loadWeek).not.toHaveBeenCalled();
        },
    );

    it('no aparelho sem app de saúde, o cartão não aparece', async () => {
        const { ui, platform, loadWeek } = setup({ platform: fakePlatform('unavailable') });
        await render(ui);

        await waitFor(() => expect(platform.status).toHaveBeenCalled());
        expect(screen.queryByRole('header', { name: 'Seu dia' })).not.toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: /Conectar app de saúde/ })).not.toBeOnTheScreen();
        expect(loadWeek).not.toHaveBeenCalled();
    });

    it('com a área em construção desligada, não consulta o app de saúde nem mostra o cartão', async () => {
        const { ui, platform, loadWeek } = setup({ enabled: false });
        await render(ui);

        await act(async () => undefined);
        expect(platform.status).not.toHaveBeenCalled();
        expect(loadWeek).not.toHaveBeenCalled();
        expect(screen.queryByRole('header', { name: 'Seu dia' })).not.toBeOnTheScreen();
    });

    // Critério 1: o aviso por regra (DEV-0320), quando houver, no destaque suave.
    it('com aviso: cada aviso em texto simples, no destaque suave; o de tipo desconhecido fica de fora', async () => {
        const { ui } = setup({
            loadWeek: jest.fn(async () =>
                week(FULL, [
                    { type: 'SLEEP_BELOW_NORMAL', current: 350, baseline: 450 },
                    { type: 'ACTIVITY_BELOW_NORMAL', current: 4200, baseline: 8000 },
                    { type: 'RESTING_HEART_RATE_HIGH', current: 68, baseline: 60 },
                    { type: 'DATA_STALE' },
                    { type: 'SOMETHING_NEW' as 'DATA_STALE' },
                ]),
            ),
        });
        await render(ui);

        expect(
            await screen.findByText(
                'Você dormiu menos que o normal nos últimos 3 dias: 5 h 50 min por noite (o normal é 7 h 30 min).',
            ),
        ).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Você andou menos que o normal na última semana: 4.200 passos por dia (o normal é 8.000).',
            ),
        ).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Sua frequência cardíaca de repouso está acima do normal nos últimos 3 dias: 68 bpm (o normal é 60 bpm).',
            ),
        ).toBeOnTheScreen();
        expect(
            screen.getByText(
                'Seus dados não chegam ao FitHub há 3 dias ou mais. Toque em "Atualizar" ou confira a conexão com o Health Connect.',
            ),
        ).toBeOnTheScreen();
        const boxes = screen.getAllByTestId('health-alert');
        expect(boxes).toHaveLength(4);
        expect(boxes[0]).toHaveStyle({ backgroundColor: paletteFor('light').accentSoft });
    });

    it('o aviso sem um dos valores mostra um traço, nunca zero', async () => {
        const { ui } = setup({
            loadWeek: jest.fn(async () => week(FULL, [{ type: 'ACTIVITY_BELOW_NORMAL', current: 4200 }])),
        });
        await render(ui);

        expect(
            await screen.findByText(
                'Você andou menos que o normal na última semana: 4.200 passos por dia (o normal é —).',
            ),
        ).toBeOnTheScreen();
    });

    // Critério 4: o modo escuro vem dos tokens.
    it('no modo escuro, o aviso e os rótulos usam as cores do tema escuro', async () => {
        const dark: ThemeStore = { read: async () => 'dark', write: async () => undefined };
        const { ui } = setup({
            loadWeek: jest.fn(async () => week(FULL, [{ type: 'DATA_STALE' }])),
            wrap: (node) => <ThemeProvider store={dark}>{node}</ThemeProvider>,
        });
        await render(ui);

        await waitFor(() =>
            expect(screen.getByTestId('health-alert')).toHaveStyle({
                backgroundColor: paletteFor('dark').accentSoft,
            }),
        );
        expect(screen.getByText(/Seus dados não chegam/)).toHaveStyle({
            color: paletteFor('dark').onAccentSoft,
        });
        expect(screen.getByText('Passos')).toHaveStyle({ color: paletteFor('dark').textSecondary });
        expect(screen.getByText('8.432')).toHaveStyle({ color: paletteFor('dark').text });
    });

    // Critério 5: erro na leitura do resumo, com o "Tentar de novo".
    it('erro: a falha do resumo aparece como alerta, e o "Tentar de novo" relê', async () => {
        const user = userEvent.setup();
        const loadWeek = jest
            .fn<Promise<HealthSummary>, []>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValue(week(FULL));
        const { ui } = setup({ loadWeek });
        await render(ui);

        expect(await screen.findByRole('alert')).toHaveTextContent(new OfflineError().message);
        expect(screen.queryByTestId('health-steps')).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Tentar de novo' }));

        expect(await screen.findByLabelText('Passos, 8.432')).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
        expect(loadWeek).toHaveBeenCalledTimes(2);
    });

    it('erro: a mensagem da API vale, e um resumo lido depois do erro o tira da tela', async () => {
        const loadWeek = jest
            .fn<Promise<HealthSummary>, []>()
            .mockRejectedValueOnce(new ApiProblemError(500, 'O FitHub não respondeu agora.', {}))
            .mockResolvedValue(week(FULL));
        const user = userEvent.setup();
        const { ui } = setup({ loadWeek });
        await render(ui);

        expect(await screen.findByRole('alert')).toHaveTextContent('O FitHub não respondeu agora.');
        // O "Atualizar" sincroniza e relê o resumo, que limpa o erro.
        await user.press(screen.getByRole('button', { name: 'Atualizar' }));

        expect(await screen.findByLabelText('Passos, 8.432')).toBeOnTheScreen();
        expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
    });

    it('erro: a falha da sincronização aparece no cartão, com os números da última leitura', async () => {
        const platform = fakePlatform('connected', {
            read: jest.fn(async () => {
                throw new Error('falhou');
            }),
        });
        const { ui } = setup({
            platform,
            store: { read: async () => undefined, write: async () => undefined },
        });
        await render(ui);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não deu para ler o Health Connect agora. Tente de novo em alguns minutos.',
        );
        expect(screen.getByText('não sincronizado')).toBeOnTheScreen();
        expect(await screen.findByLabelText('Passos, 8.432')).toBeOnTheScreen();
    });

    // A sincronização muda os totais: o cartão espera ela terminar e relê o resumo.
    it('depois do "Atualizar", relê o resumo só quando a sincronização termina', async () => {
        const user = userEvent.setup();
        const reading = deferred<HealthReading>();
        const platform = fakePlatform('connected', { read: jest.fn(() => reading.promise) });
        const loadWeek = jest
            .fn<Promise<HealthSummary>, []>()
            .mockResolvedValueOnce(week({ steps: 1000 }))
            .mockResolvedValue(week({ steps: 9000 }));
        const { ui } = setup({ platform, loadWeek });
        await render(ui);
        expect(await screen.findByLabelText('Passos, 1.000')).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Atualizar' }));
        expect(await screen.findByText('atualizando…')).toBeOnTheScreen();
        // Durante a sincronização, nenhuma leitura nova, e o "Atualizar" fica desabilitado e esmaecido.
        expect(loadWeek).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('button', { name: 'Atualizar' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Atualizar' })).toHaveStyle({ opacity: disabledOpacity });

        // Com um dia lido e enviado, o marco avança para agora (a leitura vazia não avança: DEV-0322).
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        await act(async () =>
            reading.resolve({ daily: [{ date: today, steps: 9000 }], sleep: [], workouts: [] }),
        );

        expect(await screen.findByLabelText('Passos, 9.000')).toBeOnTheScreen();
        expect(loadWeek).toHaveBeenCalledTimes(2);
        expect(screen.getByText('agora')).toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled();
    });

    it('a leitura que começou antes da sincronização e chega depois dela não volta o cartão para trás', async () => {
        const user = userEvent.setup();
        const first = deferred<HealthSummary>();
        const loadWeek = jest
            .fn<Promise<HealthSummary>, []>()
            .mockReturnValueOnce(first.promise)
            .mockResolvedValue(week({ steps: 9000 }));
        const { ui } = setup({ loadWeek });
        await render(ui);
        await waitFor(() => expect(loadWeek).toHaveBeenCalledTimes(1));

        await user.press(screen.getByRole('button', { name: 'Atualizar' }));
        expect(await screen.findByLabelText('Passos, 9.000')).toBeOnTheScreen();
        await act(async () => first.resolve(week({ steps: 1000 })));

        expect(screen.getByLabelText('Passos, 9.000')).toBeOnTheScreen();
        expect(screen.queryByLabelText('Passos, 1.000')).not.toBeOnTheScreen();
    });
});

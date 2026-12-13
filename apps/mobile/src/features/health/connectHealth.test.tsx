import { act, render, screen, userEvent } from '@testing-library/react-native';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AppState, type AppStateStatus } from 'react-native';

import { ConnectHealthScreen } from './ConnectHealthScreen';
import {
    HEALTH_CONNECT_READ_RECORDS,
    HEALTHKIT_READ_TYPES,
    nativeHealthPlatform,
    type HealthConnection,
    type HealthPlatform,
} from './healthPlatform';

function fakePlatform(overrides: Partial<HealthPlatform> = {}): HealthPlatform {
    return {
        name: 'Health Connect',
        reportsDenial: true,
        status: jest.fn(async (): Promise<HealthConnection> => 'notConnected'),
        requestPermission: jest.fn(async () => 'connected' as const),
        openSettings: jest.fn(async () => undefined),
        ...overrides,
    };
}

/** Promessa resolvida à mão, para segurar uma resposta do módulo. */
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

/** Guarda o ouvinte do `AppState` que a tela registra, para simular a volta dos ajustes. */
function captureAppState() {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
        listeners.push(listener as (state: AppStateStatus) => void);
        return { remove: jest.fn() };
    });
    return async (state: AppStateStatus) => {
        await act(async () => listeners.forEach((listener) => listener(state)));
    };
}

afterEach(() => jest.restoreAllMocks());

describe('ConnectHealthScreen', () => {
    // Critério 3: a tela explica o que é lido e quem vê, item por item (aprendizado criterio-de-tela-por-item).
    it('explica o que é lido, só para leitura, e quem vê, com o caminho para "Quem vê"', async () => {
        const user = userEvent.setup();
        const onOpenConsents = jest.fn();
        await render(<ConnectHealthScreen platform={fakePlatform()} onOpenConsents={onOpenConsents} />);

        expect(screen.getByRole('header', { name: 'O que o FitHub lê' })).toBeOnTheScreen();
        expect(screen.getByText('Do Health Connect, só para leitura:')).toBeOnTheScreen();
        for (const item of [
            '• Passos',
            '• Distância',
            '• Calorias ativas',
            '• Sono, com a duração e as fases',
            '• Atividades, com o tipo e a duração',
            '• Frequência cardíaca, com a de repouso',
        ]) {
            expect(screen.getByText(item)).toBeOnTheScreen();
        }
        expect(
            screen.getByText(/nunca escreve no Health Connect e guarda só o total de cada dia/),
        ).toBeOnTheScreen();
        expect(screen.getByRole('header', { name: 'Quem vê' })).toBeOnTheScreen();
        expect(screen.getByText(/Você vê todos os seus dados/)).toBeOnTheScreen();
        expect(screen.getByText(/só vê se você aceitar, um profissional de cada vez/)).toBeOnTheScreen();

        await user.press(screen.getByRole('button', { name: 'Escolher quem vê' }));
        expect(onOpenConsents).toHaveBeenCalledTimes(1);
    });

    it('sem conexão, pede a permissão e mostra conectado', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform();
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        expect(await screen.findByText('Não conectado')).toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Conectar ao Health Connect' }));

        expect(platform.requestPermission).toHaveBeenCalledTimes(1);
        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
        expect(screen.getByText(/tem permissão para ler o Health Connect/)).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Conectar ao Health Connect' })).not.toBeOnTheScreen();
    });

    it('já conectado ao abrir, mostra o estado e o caminho para os ajustes, sem pedir de novo', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform({ status: jest.fn(async () => 'connected' as const) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Conectar ao Health Connect' })).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Abrir ajustes' }));
        expect(platform.openSettings).toHaveBeenCalledTimes(1);
        expect(platform.requestPermission).not.toHaveBeenCalled();
    });

    // O HealthKit não conta a recusa: no iPhone, "conectado" só quer dizer que o pedido foi respondido.
    it('sem o aviso de recusa (iPhone), conectado diz que a leitura foi pedida, sem afirmar permissão', async () => {
        const platform = fakePlatform({
            name: 'Apple Saúde',
            reportsDenial: false,
            status: jest.fn(async () => 'connected' as const),
        });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
        expect(
            screen.getByText(
                'O FitHub já pediu a leitura do Apple Saúde. Para conferir ou mudar o que ele lê, use os ajustes do aparelho.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByText(/tem permissão/)).not.toBeOnTheScreen();
        expect(screen.getByRole('button', { name: 'Abrir ajustes' })).toBeOnTheScreen();
    });

    it('com o aviso de recusa (Android), conectado afirma a permissão', async () => {
        const platform = fakePlatform({ status: jest.fn(async () => 'connected' as const) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        expect(
            await screen.findByText(
                'O FitHub tem permissão para ler o Health Connect. Para mudar o que ele lê, use os ajustes do aparelho.',
            ),
        ).toBeOnTheScreen();
        expect(screen.queryByText(/já pediu a leitura/)).not.toBeOnTheScreen();
    });

    it('se os ajustes não abrem, avisa', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform({
            requestPermission: jest.fn(async () => 'denied' as const),
            openSettings: jest.fn(async () => {
                throw new Error('sem ajustes');
            }),
        });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);
        await user.press(await screen.findByRole('button', { name: 'Conectar ao Health Connect' }));

        await user.press(await screen.findByRole('button', { name: 'Abrir ajustes' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não deu para abrir os ajustes. Abra pelo próprio aparelho.',
        );
    });

    it('com a permissão negada, mostra o estado e leva aos ajustes do aparelho', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform({ requestPermission: jest.fn(async () => 'denied' as const) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Conectar ao Health Connect' }));

        expect(await screen.findByText('Permissão negada')).toBeOnTheScreen();
        expect(screen.getByText(/libere o FitHub nos ajustes do Health Connect/)).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Conectar ao Health Connect' })).not.toBeOnTheScreen();
        await user.press(screen.getByRole('button', { name: 'Abrir ajustes' }));
        expect(platform.openSettings).toHaveBeenCalledTimes(1);
    });

    it('indisponível no aparelho, diz isso e não oferece o pedido', async () => {
        const platform = fakePlatform({
            name: 'Apple Saúde',
            status: jest.fn(async () => 'unavailable' as const),
        });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        expect(await screen.findByText('Indisponível no aparelho')).toBeOnTheScreen();
        expect(screen.getByText(/O Apple Saúde não está disponível neste aparelho/)).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: /Conectar/ })).not.toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Abrir ajustes' })).not.toBeOnTheScreen();
    });

    it('se o pedido falhar, avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        const platform = fakePlatform({
            requestPermission: jest.fn(async () => {
                throw new Error('módulo');
            }),
        });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        await user.press(await screen.findByRole('button', { name: 'Conectar ao Health Connect' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não deu para pedir a permissão agora. Tente de novo.',
        );
        expect(screen.getByRole('button', { name: 'Conectar ao Health Connect' })).toBeEnabled();
    });

    it('um pedido por vez: o segundo toque com o pedido aberto não pede de novo', async () => {
        const user = userEvent.setup();
        const pending = deferred<'connected'>();
        const platform = fakePlatform({ requestPermission: jest.fn(() => pending.promise) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);

        const button = await screen.findByRole('button', { name: 'Conectar ao Health Connect' });
        await user.press(button);
        expect(button).toBeDisabled();
        await user.press(button);

        expect(platform.requestPermission).toHaveBeenCalledTimes(1);
        await act(async () => pending.resolve('connected'));
        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
    });

    it('ao voltar dos ajustes, relê o estado', async () => {
        const appState = captureAppState();
        const status = jest
            .fn<Promise<HealthConnection>, []>()
            .mockResolvedValueOnce('notConnected')
            .mockResolvedValue('connected');
        await render(<ConnectHealthScreen platform={fakePlatform({ status })} onOpenConsents={jest.fn()} />);
        expect(await screen.findByText('Não conectado')).toBeOnTheScreen();

        await appState('active');

        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
        expect(status).toHaveBeenCalledTimes(2);
    });

    // O aparelho não diz se a leitura foi negada antes: voltar dos ajustes sem liberar mantém o "negado".
    it('a releitura sem permissão não apaga o "negado" da resposta ao pedido', async () => {
        const user = userEvent.setup();
        const appState = captureAppState();
        const platform = fakePlatform({ requestPermission: jest.fn(async () => 'denied' as const) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);
        await user.press(await screen.findByRole('button', { name: 'Conectar ao Health Connect' }));
        expect(await screen.findByText('Permissão negada')).toBeOnTheScreen();

        await appState('active');

        expect(screen.getByText('Permissão negada')).toBeOnTheScreen();
        expect(screen.queryByRole('button', { name: 'Conectar ao Health Connect' })).not.toBeOnTheScreen();
    });

    // No Android, o pedido abre outra tela: a volta ao app acontece com o pedido ainda aberto, e a resposta dele decide.
    it('a volta ao app com o pedido aberto não relê o estado', async () => {
        const user = userEvent.setup();
        const appState = captureAppState();
        const pending = deferred<'denied'>();
        const platform = fakePlatform({ requestPermission: jest.fn(() => pending.promise) });
        await render(<ConnectHealthScreen platform={platform} onOpenConsents={jest.fn()} />);
        await user.press(await screen.findByRole('button', { name: 'Conectar ao Health Connect' }));

        await appState('active');
        expect(screen.queryByText('Não conectado')).toBeOnTheScreen();
        await act(async () => pending.resolve('denied'));

        expect(await screen.findByText('Permissão negada')).toBeOnTheScreen();
        expect(platform.status).toHaveBeenCalledTimes(1);
    });

    it('a leitura que começou antes do pedido e chega depois dele é descartada', async () => {
        const user = userEvent.setup();
        const appState = captureAppState();
        const late = deferred<HealthConnection>();
        const status = jest
            .fn<Promise<HealthConnection>, []>()
            .mockResolvedValueOnce('notConnected')
            .mockReturnValueOnce(late.promise);
        await render(<ConnectHealthScreen platform={fakePlatform({ status })} onOpenConsents={jest.fn()} />);
        const button = await screen.findByRole('button', { name: 'Conectar ao Health Connect' });

        await appState('active');
        await user.press(button);
        expect(await screen.findByText('Conectado')).toBeOnTheScreen();
        await act(async () => late.resolve('notConnected'));

        expect(screen.getByText('Conectado')).toBeOnTheScreen();
        expect(screen.queryByText('Não conectado')).not.toBeOnTheScreen();
    });
});

// Critério 1: sem os módulos nativos (Expo Go, Jest), a camada diz "indisponível" em vez de quebrar.
describe('nativeHealthPlatform sem os módulos nativos', () => {
    it.each([
        ['ios', 'Apple Saúde'],
        ['android', 'Health Connect'],
        ['web', 'app de saúde'],
    ])('no %s, o estado é indisponível', async (os, name) => {
        const platform = nativeHealthPlatform(os);

        expect(platform.name).toBe(name);
        await expect(platform.status()).resolves.toBe('unavailable');
    });

    it('a tela abre com o módulo de verdade e mostra "Indisponível no aparelho"', async () => {
        await render(
            <ConnectHealthScreen platform={nativeHealthPlatform('ios')} onOpenConsents={jest.fn()} />,
        );

        expect(await screen.findByText('Indisponível no aparelho')).toBeOnTheScreen();
    });
});

// Aprendizado configuracao-nativa-confere-o-que-o-teste-simula: os testes acima simulam o módulo; este confere que o
// app.json pede ao sistema as mesmas permissões, só de leitura, com o texto em português.
describe('configuração nativa da saúde', () => {
    type Plugin = string | [string, Record<string, unknown>];
    const config = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'app.json'), 'utf8')) as {
        expo: { plugins: Plugin[]; android?: { permissions?: string[] }; ios?: { infoPlist?: object } };
    };
    const pluginNames = config.expo.plugins.map((plugin) =>
        typeof plugin === 'string' ? plugin : plugin[0],
    );
    const healthKitOptions = (
        config.expo.plugins.find(
            (plugin) => Array.isArray(plugin) && plugin[0] === '@kingstinct/react-native-healthkit',
        ) as [string, Record<string, unknown>] | undefined
    )?.[1];

    it('no iOS, só pede leitura, com o texto em português e sem entrega em segundo plano', () => {
        expect(healthKitOptions?.NSHealthShareUsageDescription).toEqual(
            expect.stringContaining('O FitHub lê do Apple Saúde seus passos'),
        );
        expect(healthKitOptions?.NSHealthShareUsageDescription).toEqual(
            expect.stringContaining('nunca escreve no Apple Saúde'),
        );
        // `false` impede o plugin de pôr o texto de escrita padrão, em inglês.
        expect(healthKitOptions?.NSHealthUpdateUsageDescription).toBe(false);
        expect(healthKitOptions?.background).toBe(false);
        expect(JSON.stringify(config.expo.ios ?? {})).not.toContain('NSHealthUpdateUsageDescription');
        expect(HEALTHKIT_READ_TYPES).toHaveLength(HEALTH_CONNECT_READ_RECORDS.length);
    });

    it('no Android, declara a leitura de cada métrica que o app pede ao Health Connect, e nenhuma escrita', () => {
        const permissions = config.expo.android?.permissions ?? [];
        const health = permissions.filter((permission) =>
            permission.startsWith('android.permission.health.'),
        );
        const expected: Record<(typeof HEALTH_CONNECT_READ_RECORDS)[number], string> = {
            Steps: 'READ_STEPS',
            Distance: 'READ_DISTANCE',
            ActiveCaloriesBurned: 'READ_ACTIVE_CALORIES_BURNED',
            SleepSession: 'READ_SLEEP',
            ExerciseSession: 'READ_EXERCISE',
            HeartRate: 'READ_HEART_RATE',
            RestingHeartRate: 'READ_RESTING_HEART_RATE',
        };

        expect([...health].sort()).toEqual(
            HEALTH_CONNECT_READ_RECORDS.map(
                (record) => `android.permission.health.${expected[record]}`,
            ).sort(),
        );
        expect(health.some((permission) => permission.includes('WRITE_'))).toBe(false);
    });

    it('liga o development build, os plugins de saúde e o Android 8.0 que o Health Connect exige', () => {
        expect(pluginNames).toEqual(
            expect.arrayContaining([
                'expo-dev-client',
                '@kingstinct/react-native-healthkit',
                // O plugin do próprio pacote põe a tela de justificativa que o Health Connect exige.
                'react-native-health-connect',
                './plugins/withHealthConnectMinSdk',
            ]),
        );
        // O `expo-health-connect` foi incorporado ao `react-native-health-connect`: os dois juntos quebram o build
        // Android com a mesma classe nativa duas vezes.
        expect(pluginNames).not.toContain('expo-health-connect');
    });

    // O plugin próprio só sobe o mínimo do Android para a API 26; um mínimo maior fica como está.
    it.each([
        [undefined, '26'],
        ['24', '26'],
        ['28', '28'],
    ])('o plugin do Android mínimo leva %s a %s', async (initial, expected) => {
        type Property = { type: 'property'; key: string; value: string };
        type Mod = (config: object) => Promise<{ modResults: Property[] }>;
        const withMinSdk = jest.requireActual<
            (config: object) => { mods: { android: { gradleProperties: Mod } } }
        >('../../../plugins/withHealthConnectMinSdk');
        const config = withMinSdk({ name: 'FitHub', slug: 'fithub' });
        const modResults: Property[] = initial
            ? [{ type: 'property', key: 'android.minSdkVersion', value: initial }]
            : [];

        const result = await config.mods.android.gradleProperties({
            ...config,
            modResults,
            modRequest: {
                platform: 'android',
                modName: 'gradleProperties',
                projectRoot: '.',
                introspect: true,
            },
        });

        expect(result.modResults).toEqual([
            { type: 'property', key: 'android.minSdkVersion', value: expected },
        ]);
    });
});

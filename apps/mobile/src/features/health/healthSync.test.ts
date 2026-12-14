import * as SecureStore from 'expo-secure-store';

import { ApiProblemError, OfflineError, type HealthDayInput } from '../../lib/api';
import { InvalidSessionError } from '../auth/session';
import type { HealthReading } from './healthDays';
import type { HealthConnection, HealthPlatform } from './healthPlatform';
import {
    createHealthSync,
    secureSyncMarkerStore,
    syncedAgo,
    tokenSubject,
    type SyncMarkerStore,
} from './healthSync';

jest.mock('expo-secure-store', () => ({
    __esModule: true,
    getItemAsync: jest.fn(),
    setItemAsync: jest.fn(),
}));
jest.mock('expo-auth-session', () => ({ __esModule: true }));

const MINUTE = 60_000;

/** Um passo por dia, de 1º de novembro a 13 de dezembro: o que a janela deixa passar é o que vai. */
function everyDay(): HealthReading {
    const daily = Array.from({ length: 43 }, (_, index) => {
        const day = new Date(2026, 10, 1 + index);
        const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        return { date, steps: 1000 + index };
    });
    return { daily, sleep: [], workouts: [] };
}

function fakePlatform(overrides: Partial<HealthPlatform> = {}) {
    return {
        name: 'Health Connect',
        reportsDenial: true,
        status: jest.fn(async (): Promise<HealthConnection> => 'connected'),
        requestPermission: jest.fn(async () => 'connected' as const),
        openSettings: jest.fn(async () => undefined),
        read: jest.fn(async (_range: { from: Date; to: Date }) => everyDay()),
        ...overrides,
    } satisfies HealthPlatform;
}

function memoryStore(initial?: Date): SyncMarkerStore & { saved: Date[] } {
    const saved: Date[] = [];
    let marker = initial;
    return {
        saved,
        read: jest.fn(async () => marker),
        write: jest.fn(async (at: Date) => {
            saved.push(at);
            marker = at;
        }),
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

function setup({
    marker,
    platform = fakePlatform(),
    send = jest.fn(async (_days: HealthDayInput[]) => undefined),
}: {
    marker?: Date;
    platform?: ReturnType<typeof fakePlatform>;
    send?: jest.Mock<Promise<undefined>, [HealthDayInput[]]>;
} = {}) {
    const clock = { now: new Date(2026, 11, 13, 10, 0) };
    const store = memoryStore(marker);
    const sync = createHealthSync({ platform, send, store, now: () => clock.now });
    const advance = (minutes: number) => {
        clock.now = new Date(clock.now.getTime() + minutes * MINUTE);
    };
    return { sync, platform, send, store, clock, advance };
}

function sentDates(send: jest.Mock<Promise<undefined>, [HealthDayInput[]]>, call = 0): string[] {
    return (send.mock.calls[call]?.[0] ?? []).map((day) => day.date);
}

describe('createHealthSync', () => {
    it('a primeira conexão lê os últimos 30 dias, a partir da véspera, e envia num lote', async () => {
        const { sync, platform, send, store, clock } = setup();

        await sync.syncNow();

        // A véspera da janela entra na leitura, para a noite que termina no primeiro dia.
        expect(platform.read).toHaveBeenCalledWith({ from: new Date(2026, 10, 13), to: clock.now });
        expect(send).toHaveBeenCalledTimes(1);
        const dates = sentDates(send);
        expect(dates).toHaveLength(30);
        expect(dates[0]).toBe('2026-11-14');
        expect(dates.at(-1)).toBe('2026-12-13');
        expect(store.saved).toEqual([clock.now]);
        expect(sync.state()).toEqual({ syncing: false, lastSyncedAt: clock.now, error: undefined });
    });

    it('depois do primeiro envio, cada sincronização relê os últimos 7 dias', async () => {
        const { sync, platform, send } = setup({ marker: new Date(2026, 11, 13, 8, 0) });

        await sync.syncNow();

        expect(platform.read).toHaveBeenCalledWith(expect.objectContaining({ from: new Date(2026, 11, 6) }));
        expect(sentDates(send)).toEqual([
            '2026-12-07',
            '2026-12-08',
            '2026-12-09',
            '2026-12-10',
            '2026-12-11',
            '2026-12-12',
            '2026-12-13',
        ]);
    });

    it('sem envio há 10 dias, a leitura volta até o dia do último envio', async () => {
        const { sync, send } = setup({ marker: new Date(2026, 11, 3, 22, 0) });

        await sync.syncNow();

        expect(sentDates(send)[0]).toBe('2026-12-03');
        expect(sentDates(send)).toHaveLength(11);
    });

    it('uma falha de rede não perde nada: o marco fica, e o envio seguinte repete os mesmos dias', async () => {
        const send = jest
            .fn<Promise<undefined>, [HealthDayInput[]]>()
            .mockRejectedValueOnce(new OfflineError())
            .mockResolvedValue(undefined);
        const marker = new Date(2026, 11, 12, 21, 0);
        const { sync, store, clock, advance } = setup({ marker, send });

        await sync.syncNow();

        expect(store.saved).toEqual([]);
        expect(sync.state()).toEqual({
            syncing: false,
            lastSyncedAt: marker,
            error: 'Sem internet agora. Os dados continuam no Health Connect e vão no próximo envio.',
        });

        advance(15);
        await sync.syncIfDue();

        expect(send).toHaveBeenCalledTimes(2);
        expect(sentDates(send, 1)).toEqual(sentDates(send, 0));
        expect(store.saved).toEqual([clock.now]);
        expect(sync.state()).toEqual({ syncing: false, lastSyncedAt: clock.now, error: undefined });
    });

    it('no iPhone, a leitura sem nenhum dia não move o marco: a próxima ainda lê os 30 dias', async () => {
        // O HealthKit não conta a recusa: sem permissão, a leitura vem vazia, sem erro.
        const platform = fakePlatform({
            read: jest
                .fn<Promise<HealthReading>, [{ from: Date; to: Date }]>()
                .mockResolvedValueOnce({ daily: [], sleep: [], workouts: [] })
                .mockResolvedValue(everyDay()),
        });
        const { sync, send, store, clock, advance } = setup({ platform });

        await sync.syncNow();

        expect(send).not.toHaveBeenCalled();
        expect(store.saved).toEqual([]);
        // Nada foi enviado: a tela não diz "Sincronizado agora".
        expect(sync.state()).toEqual({ syncing: false, error: undefined });

        advance(15);
        await sync.syncIfDue();

        expect(sentDates(send)).toHaveLength(30);
        expect(store.saved).toEqual([clock.now]);
    });

    it('ao abrir o app, sincroniza no máximo uma vez a cada 15 minutos, mesmo depois de uma falha', async () => {
        const platform = fakePlatform({
            read: jest
                .fn<Promise<HealthReading>, [{ from: Date; to: Date }]>()
                .mockRejectedValueOnce(new Error('módulo'))
                .mockResolvedValue(everyDay()),
        });
        const { sync, advance } = setup({ platform });

        await sync.syncIfDue();
        expect(sync.state().error).toBe(
            'Não deu para ler o Health Connect agora. Tente de novo em alguns minutos.',
        );
        advance(14);
        await sync.syncIfDue();
        expect(platform.read).toHaveBeenCalledTimes(1);

        advance(1);
        await sync.syncIfDue();
        expect(platform.read).toHaveBeenCalledTimes(2);
        expect(sync.state().error).toBeUndefined();
    });

    it('o envio bem-sucedido de outra abertura do app, há menos de 15 minutos, também segura a sincronização', async () => {
        const marker = new Date(2026, 11, 13, 9, 50);
        const { sync, platform } = setup({ marker });

        await sync.syncIfDue();

        expect(platform.read).not.toHaveBeenCalled();
        expect(sync.state().lastSyncedAt).toEqual(marker);
    });

    it('o "Atualizar" sincroniza na hora, sem o intervalo', async () => {
        const { sync, platform, advance } = setup();

        await sync.syncIfDue();
        advance(1);
        await sync.syncNow();

        expect(platform.read).toHaveBeenCalledTimes(2);
    });

    it('sem a conexão feita, não lê nada e não conta como tentativa', async () => {
        const status = jest
            .fn<Promise<HealthConnection>, []>()
            .mockResolvedValueOnce('notConnected')
            .mockResolvedValue('connected');
        const { sync, platform, send } = setup({ platform: fakePlatform({ status }) });

        await sync.syncIfDue();
        expect(platform.read).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();

        await sync.syncIfDue();
        expect(platform.read).toHaveBeenCalledTimes(1);
    });

    it('uma sincronização por vez: o segundo pedido com uma em andamento não lê de novo', async () => {
        const pending = deferred<HealthReading>();
        const platform = fakePlatform({ read: jest.fn(() => pending.promise) });
        const { sync } = setup({ platform });

        const first = sync.syncNow();
        const second = sync.syncNow();
        await new Promise((done) => setTimeout(done, 0));
        expect(sync.state().syncing).toBe(true);
        pending.resolve(everyDay());
        await Promise.all([first, second]);

        expect(platform.read).toHaveBeenCalledTimes(1);
        expect(sync.state().syncing).toBe(false);
    });

    it('o marco lido ao abrir que chega depois de uma sincronização não volta o "há N min" para trás', async () => {
        const old = new Date(2026, 11, 12, 8, 0);
        const late = deferred<Date | undefined>();
        const { sync, store, clock } = setup();
        (store.read as jest.Mock).mockReturnValueOnce(late.promise);

        const loading = sync.load();
        await sync.syncNow();
        late.resolve(old);
        await loading;

        expect(sync.state().lastSyncedAt).toEqual(clock.now);
    });

    it('um marco mais novo no cofre (gravado por outra abertura do app) atualiza o "há N min"', async () => {
        const older = new Date(2026, 11, 13, 8, 0);
        const newer = new Date(2026, 11, 13, 9, 0);
        const { sync, store } = setup({ marker: older });

        await sync.load();
        expect(sync.state().lastSyncedAt).toEqual(older);

        await store.write(newer);
        await sync.load();

        expect(sync.state().lastSyncedAt).toEqual(newer);
    });

    it('avisa quem acompanha o estado', async () => {
        const { sync } = setup();
        const listener = jest.fn();
        const unsubscribe = sync.subscribe(listener);

        await sync.syncNow();
        unsubscribe();
        await sync.syncNow();

        // Começou e terminou: duas mudanças; depois de sair, nenhuma.
        expect(listener).toHaveBeenCalledTimes(2);
    });

    it.each([
        [
            'lote recusado',
            new ApiProblemError(400, 'Dados inválidos', {}),
            'O FitHub não aceitou os dados deste aparelho.',
        ],
        [
            'servidor fora',
            new ApiProblemError(503, 'Fora do ar', {}),
            'O FitHub não respondeu agora. Os dados vão no próximo envio.',
        ],
        [
            'sessão encerrada',
            new InvalidSessionError(),
            'Sua sessão terminou. Entre de novo para enviar os dados.',
        ],
        [
            'erro de fora da API do FitHub, mesmo com status 400',
            Object.assign(new Error('outra biblioteca'), { status: 400 }),
            'O FitHub não respondeu agora. Os dados vão no próximo envio.',
        ],
    ])('o erro do envio vira texto simples: %s', async (_case, failure, message) => {
        const send = jest.fn<Promise<undefined>, [HealthDayInput[]]>().mockRejectedValue(failure);
        const { sync } = setup({ send });

        await sync.syncNow();

        expect(sync.state().error).toContain(message);
    });
});

describe('syncedAgo', () => {
    const NOW = new Date(2026, 11, 13, 10, 0);
    const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);

    it.each([
        [0, 'Sincronizado agora'],
        [1, 'Sincronizado há 1 min'],
        [59, 'Sincronizado há 59 min'],
        [60, 'Sincronizado há 1 h'],
        [23 * 60 + 59, 'Sincronizado há 23 h'],
        [24 * 60, 'Sincronizado há 1 dia'],
        [3 * 24 * 60, 'Sincronizado há 3 dias'],
    ])('%i minutos atrás: %s', (minutes, text) => {
        expect(syncedAgo(minutesAgo(minutes), NOW)).toBe(text);
    });
});

describe('marco no cofre', () => {
    const token = (payload: object) =>
        `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;

    beforeEach(() => jest.clearAllMocks());

    it('o id da conta sai do access token', () => {
        expect(tokenSubject(token({ sub: 'conta-1', name: 'Ana' }))).toBe('conta-1');
        expect(() => tokenSubject(token({ name: 'Ana' }))).toThrow();
        expect(() => tokenSubject(token({ sub: '' }))).toThrow();
    });

    it('cada conta tem o seu marco: outra conta no aparelho começa pela primeira conexão', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('2026-12-13T13:00:00.000Z');
        const store = secureSyncMarkerStore(async () => 'conta-1');

        await expect(store.read()).resolves.toEqual(new Date('2026-12-13T13:00:00.000Z'));
        await store.write(new Date('2026-12-13T14:00:00.000Z'));

        expect(SecureStore.getItemAsync).toHaveBeenCalledWith('fithub.health.synced-at.conta-1');
        expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
            'fithub.health.synced-at.conta-1',
            '2026-12-13T14:00:00.000Z',
        );
    });

    it('sem marco guardado, a leitura do cofre devolve nenhum marco', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);

        await expect(secureSyncMarkerStore(async () => 'conta-1').read()).resolves.toBeUndefined();
    });

    it('um marco ilegível é como nenhum marco', async () => {
        (SecureStore.getItemAsync as jest.Mock).mockResolvedValue('ontem');

        await expect(secureSyncMarkerStore(async () => 'conta-1').read()).resolves.toBeUndefined();
    });
});

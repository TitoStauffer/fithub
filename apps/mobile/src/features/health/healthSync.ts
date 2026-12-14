import * as SecureStore from 'expo-secure-store';

import { ApiProblemError, OfflineError, type HealthDayInput } from '../../lib/api';
import { InvalidSessionError } from '../auth/session';
import {
    batches,
    buildHealthDays,
    localDateKey,
    startOfLocalDay,
    syncWindowDays,
    windowDates,
} from './healthDays';
import type { HealthPlatform } from './healthPlatform';

/** Ao abrir o app, a sincronização roda no máximo uma vez a cada 15 minutos (ADR-019, item 4). */
export const SYNC_INTERVAL_MS = 15 * 60_000;

/**
 * O marco do último envio bem-sucedido, guardado no aparelho por conta. É só um instante: nenhum dado de saúde fica no
 * aparelho fora do próprio app de saúde. Uma falha não mexe no marco, e a próxima leitura volta até ele.
 */
export interface SyncMarkerStore {
    read(): Promise<Date | undefined>;
    write(at: Date): Promise<void>;
}

/** O estado que a tela mostra: o último envio, o erro em linguagem simples e se há uma sincronização em andamento. */
export interface HealthSyncState {
    lastSyncedAt?: Date;
    error?: string;
    syncing: boolean;
}

export interface HealthSync {
    state(): HealthSyncState;
    subscribe(listener: () => void): () => void;
    /** Lê o marco guardado, para a tela mostrar "há N min" antes da primeira sincronização da sessão. */
    load(): Promise<void>;
    /** Ao abrir o app e ao voltar a ele: respeita o intervalo de 15 minutos. */
    syncIfDue(): Promise<void>;
    /** O botão "Atualizar" e a primeira conexão: sem o intervalo. */
    syncNow(): Promise<void>;
}

/** O erro em linguagem simples: nada de código, e a promessa de que o próximo envio repete. */
export function syncErrorMessage(error: unknown, platformName: string, phase: 'read' | 'send'): string {
    if (error instanceof InvalidSessionError)
        return 'Sua sessão terminou. Entre de novo para enviar os dados.';
    if (phase === 'read') return `Não deu para ler o ${platformName} agora. Tente de novo em alguns minutos.`;
    if (error instanceof OfflineError) {
        return `Sem internet agora. Os dados continuam no ${platformName} e vão no próximo envio.`;
    }
    if (error instanceof ApiProblemError && error.status === 400) {
        return 'O FitHub não aceitou os dados deste aparelho. Tente de novo mais tarde.';
    }
    return 'O FitHub não respondeu agora. Os dados vão no próximo envio.';
}

/**
 * Sincronização dos dados de saúde (DEV-0322, ADR-019, item 4): lê o app de saúde, soma por dia e envia em lotes de até
 * 31 dias. Só com a conexão feita; nunca em segundo plano (quem chama é o app aberto). Uma sincronização por vez.
 */
export function createHealthSync({
    platform,
    send,
    store,
    now = () => new Date(),
}: {
    platform: HealthPlatform;
    /** Um lote do `PUT /me/health/days`. */
    send: (days: HealthDayInput[]) => Promise<void>;
    store: SyncMarkerStore;
    now?: () => Date;
}): HealthSync {
    let state: HealthSyncState = { syncing: false };
    const listeners = new Set<() => void>();
    let running: Promise<void> | undefined;
    // A última tentativa nesta sessão do app, com sucesso ou não: o intervalo vale também depois de uma falha.
    let lastAttemptAt: number | undefined;

    const update = (next: Partial<HealthSyncState>) => {
        state = { ...state, ...next };
        listeners.forEach((listener) => listener());
    };

    // O marco lido do cofre que chega depois de uma sincronização não volta o "há N min" para trás.
    const showMarker = (marker: Date | undefined) => {
        if (marker && (state.lastSyncedAt === undefined || marker > state.lastSyncedAt)) {
            update({ lastSyncedAt: marker });
        }
    };

    // Sem tentativa (ou sem marco), sincroniza; com uma, só depois de 15 minutos.
    const due = (at: number | undefined, current: number) =>
        at === undefined || current - at >= SYNC_INTERVAL_MS;

    const run = async (force: boolean) => {
        const startedAt = now();
        if (!force && !due(lastAttemptAt, startedAt.getTime())) return;
        // Sem a conexão feita, não há o que ler, e não conta como tentativa: conectar sincroniza na hora.
        if ((await platform.status()) !== 'connected') return;
        const marker = await store.read().catch(() => undefined);
        showMarker(marker);
        if (!force && !due(marker?.getTime(), startedAt.getTime())) return;

        lastAttemptAt = startedAt.getTime();
        update({ syncing: true, error: undefined });
        const dates = windowDates(startedAt, syncWindowDays(startedAt, marker));
        // A noite que termina no primeiro dia da janela começou na véspera: a leitura começa um dia antes, e a soma só
        // devolve os dias da janela.
        const from = startOfLocalDay(dates[0] ?? localDateKey(startedAt));
        from.setDate(from.getDate() - 1);
        let phase: 'read' | 'send' = 'read';
        try {
            const reading = await platform.read({ from, to: startedAt });
            phase = 'send';
            const days = buildHealthDays(reading, dates);
            for (const batch of batches(days)) await send(batch);
            // O marco só anda com todos os lotes aceitos; se a gravação dele falhar, a próxima leitura só volta mais. Sem
            // nenhum dia lido, não anda: no iPhone, a leitura recusada vem vazia, sem erro, e o marco levaria a próxima
            // leitura aos 7 dias, sem o histórico dos 30.
            if (days.length > 0) await store.write(startedAt).catch(() => undefined);
            // Sem nenhum dia lido, nada foi enviado: o "há N min" continua no último envio de verdade.
            update(days.length > 0 ? { syncing: false, lastSyncedAt: startedAt } : { syncing: false });
        } catch (error) {
            update({ syncing: false, error: syncErrorMessage(error, platform.name, phase) });
        }
    };

    const start = (force: boolean) => {
        running ??= run(force).finally(() => {
            running = undefined;
        });
        return running;
    };

    return {
        state: () => state,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        load: async () => {
            showMarker(await store.read().catch(() => undefined));
        },
        syncIfDue: () => start(false),
        syncNow: () => start(true),
    };
}

/** O `sub` do access token: o id da conta, que separa o marco de cada conta no mesmo aparelho. */
export function tokenSubject(accessToken: string): string {
    const payload = accessToken.split('.')[1] ?? '';
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
        sub?: unknown;
    };
    if (typeof sub !== 'string' || sub === '') throw new Error('O token não traz a conta.');
    return sub;
}

/**
 * O marco no cofre do aparelho (o `expo-secure-store` que o app já usa), numa chave por conta: outra conta no mesmo
 * aparelho começa pela primeira conexão, com 30 dias.
 */
export function secureSyncMarkerStore(accountId: () => Promise<string>): SyncMarkerStore {
    const key = async () => `fithub.health.synced-at.${(await accountId()).replace(/[^A-Za-z0-9._-]/g, '_')}`;
    return {
        read: async () => {
            const saved = await SecureStore.getItemAsync(await key());
            const at = saved ? new Date(saved) : undefined;
            return at && !Number.isNaN(at.getTime()) ? at : undefined;
        },
        write: async (at) => SecureStore.setItemAsync(await key(), at.toISOString()),
    };
}

/** "Sincronizado há N min": o tempo desde o último envio, arredondado para baixo. */
export function syncedAgo(lastSyncedAt: Date, current: Date): string {
    const elapsedMinutes = Math.max(0, Math.floor((current.getTime() - lastSyncedAt.getTime()) / 60_000));
    if (elapsedMinutes < 1) return 'Sincronizado agora';
    if (elapsedMinutes < 60) return `Sincronizado há ${elapsedMinutes} min`;
    const hours = Math.floor(elapsedMinutes / 60);
    if (hours < 24) return `Sincronizado há ${hours} h`;
    const days = Math.floor(hours / 24);
    return `Sincronizado há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

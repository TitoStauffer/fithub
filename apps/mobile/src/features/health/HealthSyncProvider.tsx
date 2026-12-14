import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';

import type { HealthSync, HealthSyncState } from './healthSync';

interface HealthSyncContextValue {
    state: HealthSyncState;
    /** O botão "Atualizar" e a primeira conexão: sincroniza na hora, sem o intervalo de 15 minutos. */
    refresh: () => Promise<void>;
}

const HealthSyncContext = createContext<HealthSyncContextValue | undefined>(undefined);

/**
 * Liga a sincronização (DEV-0322) ao app aberto: sincroniza ao abrir e a cada volta ao app, no máximo uma vez a cada 15
 * minutos, e expõe o estado e o "Atualizar" a quem mostra a saúde (a tela "Conectar app de saúde" agora; o cartão "Seu
 * dia" da DEV-0323 depois, pelo `useHealthSync`). Desligada (`enabled` falso, a área em construção fora), não faz nada.
 */
export function HealthSyncProvider({
    sync,
    enabled,
    children,
}: {
    sync: HealthSync;
    enabled: boolean;
    children: ReactNode;
}) {
    if (!enabled) return children;
    return <ActiveHealthSync sync={sync}>{children}</ActiveHealthSync>;
}

function ActiveHealthSync({ sync, children }: { sync: HealthSync; children: ReactNode }) {
    const state = useSyncExternalStore(sync.subscribe, sync.state);

    useEffect(() => {
        void sync.load();
        void sync.syncIfDue();
        // Sem segundo plano: só a volta ao app (o app aberto de novo) sincroniza.
        const subscription = AppState.addEventListener('change', (next) => {
            if (next === 'active') void sync.syncIfDue();
        });
        return () => subscription.remove();
    }, [sync]);

    const value = useMemo(() => ({ state, refresh: sync.syncNow }), [state, sync]);
    return <HealthSyncContext value={value}>{children}</HealthSyncContext>;
}

/** O estado da sincronização e o "Atualizar"; `undefined` fora do provedor ou com a área em construção desligada. */
export function useHealthSync(): HealthSyncContextValue | undefined {
    return useContext(HealthSyncContext);
}

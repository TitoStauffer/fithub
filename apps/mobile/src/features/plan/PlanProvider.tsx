import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import type { ClientEntitlement } from '../../lib/api';
import type { PlanApi } from './plan';

interface PlanState {
    /** `undefined` enquanto carrega ou se a leitura falhou. */
    entitlement?: ClientEntitlement;
    failed: boolean;
    retry: () => void;
}

const PlanContext = createContext<PlanState>({ failed: false, retry: () => undefined });

/**
 * O plano do cliente para as abas (DEV-0237), lido uma vez ao abrir a área. Sem a leitura (carregando ou com erro),
 * nenhum recurso é travado pela tela: a API continua recusando o que é do Plus, com a explicação dela.
 */
export function PlanProvider({ api, children }: { api: PlanApi; children: ReactNode }) {
    const [entitlement, setEntitlement] = useState<ClientEntitlement>();
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        api.fetchEntitlement().then(
            (found) => {
                if (!active) return;
                if (found) setEntitlement(found);
                else setFailed(true);
            },
            () => active && setFailed(true),
        );
        return () => {
            active = false;
        };
    }, [api, attempt]);

    return (
        <PlanContext.Provider
            value={{
                entitlement,
                failed,
                retry: () => {
                    setFailed(false);
                    setAttempt((current) => current + 1);
                },
            }}
        >
            {children}
        </PlanContext.Provider>
    );
}

export function usePlan(): PlanState {
    return useContext(PlanContext);
}

/** Só `true` com o plano lido e grátis. */
export function useIsFree(): boolean {
    return usePlan().entitlement?.plan === 'FREE';
}

import { useMemo } from 'react';

import { useApiFetch } from '@/features/auth/useApiFetch';
import { config } from '@/lib/config';
import { healthApi, type HealthApi } from '@/lib/healthApi';

/** Cliente do health-service ligado à sessão atual. */
export function useHealthApi(): HealthApi {
    const apiFetch = useApiFetch();
    return useMemo(() => healthApi(apiFetch, config.healthApiUrl), [apiFetch]);
}

import {
    fetchMyClientExport,
    fetchMyHealthExport,
    fetchMyNutritionExport,
    fetchMyTrainingExport,
    type ClientExport,
    type HealthExport,
    type NutritionExport,
    type TrainingExport,
} from '../../lib/api';
import type { ApiFetch } from '../../lib/apiFetch';

/** As exportações que a tela junta (DEV-0168), com a do health desde a DEV-0337; injetável nos testes. */
export interface DataExportApi {
    profile(): Promise<ClientExport>;
    training(): Promise<TrainingExport>;
    nutrition(): Promise<NutritionExport>;
    health(): Promise<HealthExport>;
}

export function dataExportApiFrom(apiFetch: ApiFetch): DataExportApi {
    return {
        profile: () => fetchMyClientExport(apiFetch),
        training: () => fetchMyTrainingExport(apiFetch),
        nutrition: () => fetchMyNutritionExport(apiFetch),
        health: () => fetchMyHealthExport(apiFetch),
    };
}

/** O nome de cada parte, como a tela mostra quando ela falha. */
export const PART_LABELS = {
    profile: 'perfil, saúde, avaliações e vínculos',
    training: 'treinos',
    nutrition: 'alimentação',
    health: 'aceites e dados de saúde do aparelho',
} as const;

export type ExportPart = keyof typeof PART_LABELS;

/** Ou o arquivo completo, ou as partes que faltaram: nunca um arquivo incompleto como se estivesse completo. */
export type ExportResult = { complete: true; json: string } | { complete: false; missing: ExportPart[] };

/** Junta as quatro exportações num JSON legível, com a data em que foi gerado. */
export async function collectExport(
    api: DataExportApi,
    now: () => Date = () => new Date(),
): Promise<ExportResult> {
    const [profile, training, nutrition, health] = await Promise.allSettled([
        api.profile(),
        api.training(),
        api.nutrition(),
        api.health(),
    ]);
    const missing: ExportPart[] = [];
    if (profile.status === 'rejected') missing.push('profile');
    if (training.status === 'rejected') missing.push('training');
    if (nutrition.status === 'rejected') missing.push('nutrition');
    if (health.status === 'rejected') missing.push('health');
    if (
        profile.status === 'rejected' ||
        training.status === 'rejected' ||
        nutrition.status === 'rejected' ||
        health.status === 'rejected'
    ) {
        return { complete: false, missing };
    }
    const document = {
        exportedAt: now().toISOString(),
        profile: profile.value,
        training: training.value,
        nutrition: nutrition.value,
        health: health.value,
    };
    return { complete: true, json: JSON.stringify(document, null, 2) };
}

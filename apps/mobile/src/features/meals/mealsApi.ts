import { randomUUID } from 'expo-crypto';

import {
    confirmMealPhoto,
    fetchMealPlanToday,
    logMeal,
    putToPresignedUrl,
    requestMealPhotoUpload,
    type MealItem,
    type MealLog,
    type MealLogInput,
    type MealPhotoUpload,
    type MealPlanToday,
    type NutrientAmounts,
} from '../../lib/api';
import type { ApiFetch } from '../../lib/apiFetch';

/** O que as refeições de hoje precisam da API; injetável nos testes (DEV-0089). */
export interface MealsApi {
    /** O plano publicado com os registros de hoje; `null` quando ainda não há plano. */
    today(): Promise<MealPlanToday | null>;
    /** O id do registro vem do aparelho: repetir o envio corrige, não duplica (DEV-0090). */
    log(logId: string, body: MealLogInput): Promise<MealLog>;
    requestPhotoUpload(logId: string, contentType: string): Promise<MealPhotoUpload>;
    /** Lê o arquivo local e envia para a URL pré-assinada, sem o token. */
    uploadPhoto(uploadUrl: string, fileUri: string, contentType: string): Promise<void>;
    confirmPhoto(logId: string, uploadId: string): Promise<MealLog>;
}

export function mealsApiFrom(apiFetch: ApiFetch, fetchImpl: typeof fetch = fetch): MealsApi {
    return {
        today: () => fetchMealPlanToday(apiFetch),
        log: (logId, body) => logMeal(apiFetch, logId, body),
        requestPhotoUpload: (logId, contentType) => requestMealPhotoUpload(apiFetch, logId, contentType),
        uploadPhoto: async (uploadUrl, fileUri, contentType) => {
            // O arquivo local vira Blob pelo próprio fetch do React Native, sem passar pela rede.
            const file = await (await fetchImpl(fileUri)).blob();
            await putToPresignedUrl(uploadUrl, file, contentType, fetchImpl);
        },
        confirmPhoto: (logId, uploadId) => confirmMealPhoto(apiFetch, logId, uploadId),
    };
}

/** Id novo de registro, gerado no aparelho. */
export const newLogId = () => randomUUID();

/** Os estados do registro, na ordem dos botões ("Não comi" desde a DEV-0255; sem marcar é "sem registro"). */
export const LOG_STATUSES = [
    { value: 'DONE', label: 'Comi tudo' },
    { value: 'PARTIAL', label: 'Parcial' },
    { value: 'SKIPPED', label: 'Não comi' },
] as const;

export type LogStatus = (typeof LOG_STATUSES)[number]['value'];

export const MAX_DEVIATION = 500;

/** O estado do registro na tela. */
export const LOG_STATUS_LABELS: Record<string, string> = {
    DONE: 'comi tudo',
    PARTIAL: 'parcial',
    SKIPPED: 'não comi',
};

const decimal = (value: number | undefined) =>
    (value ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });

const oneDecimal = (value: number | undefined) =>
    (value ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const unitOf = (baseUnit: string | undefined) => (baseUnit === 'ML' ? 'ml' : 'g');

/** A quantidade como a nutricionista prescreveu: "100 g" ou, com a medida caseira, "2 Concha (50 g)". */
export function amountText(item: MealItem): string {
    const amount = `${decimal(item.amount)} ${unitOf(item.baseUnit)}`;
    return item.measureName ? `${decimal(item.measureCount)} ${item.measureName} (${amount})` : amount;
}

/** Os macros em uma linha: "128 kcal · P 2,5 g · C 28,1 g · G 0,2 g". */
export function macrosText(amounts: NutrientAmounts | undefined): string {
    return `${decimal(amounts?.energyKcal)} kcal · P ${oneDecimal(amounts?.proteinG)} g · C ${oneDecimal(
        amounts?.carbsG,
    )} g · G ${oneDecimal(amounts?.fatG)} g`;
}

const signed = (value: number | undefined) => {
    const number = value ?? 0;
    return `${number > 0 ? '+' : ''}${oneDecimal(number)}`;
};

/** Quanto da refeição conta no consumido estimado, pelo registro de hoje; a parcial sem porção vale metade. */
export const CONSUMED_SHARE: Record<string, number> = { DONE: 1, PARTIAL: 0.5, SKIPPED: 0 };

/** A parte da refeição que conta: a proporção comida da parcial com porções (DEV-0255), senão a do estado. */
export const consumedShare = (log: { status?: string; eatenFraction?: number }) =>
    log.status === 'PARTIAL' && log.eatenFraction !== undefined
        ? log.eatenFraction
        : (CONSUMED_SHARE[log.status ?? ''] ?? 0);

/**
 * O consumido estimado de hoje (DEV-0199), pelo que a pessoa marcou: a refeição feita conta inteira, a parcial pela
 * proporção comida (metade quando não tem porção) e a não comida não conta; o alimento trocado conta pelos macros da alternativa (o total da refeição mais a
 * diferença da alternativa para o principal). Refeição sem registro não conta.
 */
export function consumedToday(today: MealPlanToday): Required<Omit<NutrientAmounts, 'fiberG'>> {
    const total = { energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    for (const log of today.logs ?? []) {
        const meal = today.plan?.meals?.find((each) => each.position === log.mealPosition);
        const share = consumedShare(log);
        if (!meal || share === 0) continue;
        for (const key of Object.keys(total) as (keyof typeof total)[]) {
            const swaps = (log.substitutions ?? []).reduce((sum, swap) => {
                const item = meal.items?.[swap.itemPosition ?? -1];
                return sum + (item?.alternatives?.[swap.alternative ?? -1]?.difference?.[key] ?? 0);
            }, 0);
            total[key] += share * ((meal.total?.[key] ?? 0) + swaps);
        }
    }
    return total;
}

/** A diferença da alternativa para o principal, com sinal. */
export function differenceText(amounts: NutrientAmounts | undefined): string {
    return `${signed(amounts?.energyKcal)} kcal · P ${signed(amounts?.proteinG)} g · C ${signed(
        amounts?.carbsG,
    )} g · G ${signed(amounts?.fatG)} g`;
}

/** Os atalhos da quantidade comida na parcial (DEV-0255), sobre a quantidade prescrita. */
export const PORTION_SHORTCUTS = [
    { label: '¼', share: 0.25 },
    { label: '½', share: 0.5 },
    { label: '¾', share: 0.75 },
    { label: 'Tudo', share: 1 },
] as const;

/** A quantidade prescrita do alimento escolhido: a do principal ou a da alternativa usada. */
export function prescribedAmount(item: MealItem, alternative: number | undefined): number {
    const chosen = alternative === undefined ? undefined : item.alternatives?.[alternative];
    return (chosen ? chosen.amount : item.amount) ?? 0;
}

/** A quantidade com uma casa e vírgula, como a pessoa digita: "75" ou "37,5". */
// Sem separador de milhar: "1.500" seria lido como 1,5.
export const amountInput = (amount: number) => String(Math.round(amount * 10) / 10).replace('.', ',');

/** O número digitado ("37,5" ou "37.5"); vazio ou inválido vira `undefined`. */
export function parseAmount(text: string): number | undefined {
    const normalized = text.trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(normalized)) return undefined;
    return Number(normalized);
}

/** A proporção comida da refeição: a média do comido sobre o prescrito de cada alimento, como na API. */
export function eatenFraction(prescribed: number[], eaten: number[]): number {
    if (prescribed.length === 0) return 0;
    const sum = prescribed.reduce(
        (total, amount, index) => total + Math.min((eaten[index] ?? 0) / amount, 1),
        0,
    );
    return sum / prescribed.length;
}

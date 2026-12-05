import type { Food, MealPlan, MealPlanInput, NutrientAmounts } from '@/lib/nutritionApi';

/** Nome do estado do plano na tela. */
export const STATUS_LABELS: Record<string, string> = {
    DRAFT: 'Rascunho',
    PUBLISHED: 'Publicado',
    REPLACED: 'Substituído',
};

/** Chave dos planos do paciente no cache. */
export const mealPlansKey = (clientId: string) => ['nutritionist', 'client', clientId, 'meal-plans'] as const;

/** Alimento escolhido na busca: o id vai para a API; o nome e a unidade são só para a tela. */
export interface PickedFood {
    id: string;
    name: string;
    baseUnit: string;
}

/** Medida caseira escolhida: o id vai para a API; o nome é só para a tela. */
export interface PickedMeasure {
    id: string;
    name: string;
}

export interface AlternativeForm {
    food: PickedFood;
    amount: string;
}

/** Item da refeição como está na tela: os números ficam como texto até o envio. */
export interface ItemForm {
    food: PickedFood;
    amount: string;
    /** Com a medida, a quantidade sai dela (DEV-0081): a tela manda a medida e quantas. */
    measure: PickedMeasure | null;
    measureCount: string;
    alternatives: AlternativeForm[];
}

export interface MealForm {
    name: string;
    suggestedTime: string;
    note: string;
    items: ItemForm[];
}

/** Metas do dia (DEV-0262, contrato da DEV-0277), todas opcionais: texto até o envio, como os outros números. */
export interface TargetsForm {
    kcal: string;
    proteinG: string;
    carbsG: string;
    fatG: string;
}

export interface MealPlanForm {
    name: string;
    startsOn: string;
    note: string;
    targets: TargetsForm;
    meals: MealForm[];
}

export const NO_TARGETS: TargetsForm = { kcal: '', proteinG: '', carbsG: '', fatG: '' };

/** Limites do nutrition-service (DEV-0081 e DEV-0082), espelhados na tela. */
export const LIMITS = {
    minName: 2,
    maxName: 80,
    maxNote: 500,
    maxMeals: 10,
    minMealName: 2,
    maxMealName: 60,
    maxItems: 30,
    minAmount: 0.1,
    maxAmount: 5000,
    minMeasureCount: 0.1,
    maxMeasureCount: 100,
    maxAlternatives: 2,
} as const;

export const unitLabel = (baseUnit: string) => (baseUnit === 'ML' ? 'ml' : 'g');

export function emptyItem(food: PickedFood): ItemForm {
    return { food, amount: '100', measure: null, measureCount: '', alternatives: [] };
}

export function emptyMeal(): MealForm {
    return { name: '', suggestedTime: '', note: '', items: [] };
}

export function emptyForm(today: string): MealPlanForm {
    return { name: '', startsOn: today, note: '', targets: NO_TARGETS, meals: [emptyMeal()] };
}

const text = (value: number | undefined | null) =>
    value === undefined || value === null ? '' : String(value);

/** O plano salvo como formulário; os nomes vêm na própria resposta. */
export function formOf(plan: MealPlan): MealPlanForm {
    return {
        name: plan.name ?? '',
        startsOn: plan.startsOn ?? '',
        note: plan.note ?? '',
        targets: {
            kcal: text(plan.targets?.kcal),
            proteinG: text(plan.targets?.proteinG),
            carbsG: text(plan.targets?.carbsG),
            fatG: text(plan.targets?.fatG),
        },
        meals: (plan.meals ?? []).map((meal) => ({
            name: meal.name ?? '',
            suggestedTime: meal.suggestedTime ?? '',
            note: meal.note ?? '',
            items: (meal.items ?? []).map((item) => ({
                food: {
                    id: item.foodId ?? '',
                    name: item.foodName ?? 'Alimento',
                    baseUnit: item.baseUnit ?? 'G',
                },
                amount: text(item.amount),
                measure: item.measureId ? { id: item.measureId, name: item.measureName ?? 'Medida' } : null,
                measureCount: text(item.measureCount),
                alternatives: (item.alternatives ?? []).map((alternative) => ({
                    food: {
                        id: alternative.foodId ?? '',
                        name: alternative.foodName ?? 'Alimento',
                        baseUnit: alternative.baseUnit ?? 'G',
                    },
                    amount: text(alternative.amount),
                })),
            })),
        })),
    };
}

const toNumber = (value: string) => Number(value.trim().replace(',', '.'));

function checkDecimal(
    errors: Record<string, string>,
    key: string,
    value: string,
    min: number,
    max: number,
    message: string,
) {
    const number = toNumber(value);
    if (value.trim() === '' || Number.isNaN(number) || number < min || number > max) errors[key] = message;
}

function validateItem(errors: Record<string, string>, path: string, item: ItemForm) {
    if (item.measure) {
        checkDecimal(
            errors,
            `${path}.measureCount`,
            item.measureCount,
            LIMITS.minMeasureCount,
            LIMITS.maxMeasureCount,
            'A quantidade de medidas vai de 0,1 a 100.',
        );
    } else {
        checkDecimal(
            errors,
            `${path}.amount`,
            item.amount,
            LIMITS.minAmount,
            LIMITS.maxAmount,
            'A quantidade vai de 0,1 a 5000 g (ou ml).',
        );
    }
    if (item.alternatives.length > LIMITS.maxAlternatives) {
        errors[`${path}.alternatives`] = 'Cada alimento tem até 2 alternativas.';
    }
    item.alternatives.forEach((alternative, index) =>
        checkDecimal(
            errors,
            `${path}.alternatives[${index}].amount`,
            alternative.amount,
            LIMITS.minAmount,
            LIMITS.maxAmount,
            'A quantidade vai de 0,1 a 5000 g (ou ml).',
        ),
    );
}

/** Metas: kcal inteira de 1 a 10000; gramas maiores que zero e até 1000, com uma casa (DEV-0277). */
function validateTargets(errors: Record<string, string>, targets: TargetsForm) {
    const kcal = targets.kcal.trim();
    if (kcal !== '' && (!/^\d+$/.test(kcal) || Number(kcal) < 1 || Number(kcal) > 10000)) {
        errors['targets.kcal'] = 'A meta de calorias vai de 1 a 10000 kcal.';
    }
    for (const [key, label] of [
        ['proteinG', 'proteína'],
        ['carbsG', 'carboidrato'],
        ['fatG', 'gordura'],
    ] as const) {
        const value = targets[key].trim().replace(',', '.');
        if (value !== '' && (!/^\d+(\.\d)?$/.test(value) || Number(value) <= 0 || Number(value) > 1000)) {
            errors[`targets.${key}`] = `A meta de ${label} vai de 0,1 a 1000 g, com uma casa.`;
        }
    }
}

/** Erros por campo, com as chaves que a API usa em `errors[].field` (ex.: `meals[1].items[0].amount`). */
export function validate(form: MealPlanForm): Record<string, string> {
    const errors: Record<string, string> = {};
    const name = form.name.trim();
    if (name.length < LIMITS.minName || name.length > LIMITS.maxName) {
        errors.name = 'O nome do plano precisa ter de 2 a 80 caracteres.';
    }
    if (!form.startsOn) errors.startsOn = 'Informe a data de início.';
    if (form.note.trim().length > LIMITS.maxNote)
        errors.note = 'A observação do plano pode ter até 500 caracteres.';
    validateTargets(errors, form.targets);
    if (form.meals.length < 1 || form.meals.length > LIMITS.maxMeals) {
        errors.meals = 'O plano tem de 1 a 10 refeições.';
    }
    form.meals.forEach((meal, position) => {
        const path = `meals[${position}]`;
        const mealName = meal.name.trim();
        if (mealName.length < LIMITS.minMealName || mealName.length > LIMITS.maxMealName) {
            errors[`${path}.name`] = 'O nome da refeição precisa ter de 2 a 60 caracteres.';
        }
        if (
            meal.suggestedTime.trim() !== '' &&
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(meal.suggestedTime.trim())
        ) {
            errors[`${path}.suggestedTime`] = 'Informe o horário no formato HH:MM.';
        }
        if (meal.note.trim().length > LIMITS.maxNote) {
            errors[`${path}.note`] = 'A observação da refeição pode ter até 500 caracteres.';
        }
        if (meal.items.length > LIMITS.maxItems)
            errors[`${path}.items`] = 'Cada refeição tem até 30 alimentos.';
        meal.items.forEach((item, index) => validateItem(errors, `${path}.items[${index}]`, item));
    });
    return errors;
}

/** Publicar exige ao menos um alimento em cada refeição (BR-10). */
export function validateForPublishing(form: MealPlanForm): Record<string, string> {
    const errors: Record<string, string> = {};
    form.meals.forEach((meal, position) => {
        if (meal.items.length === 0) {
            errors[`meals[${position}].items`] = 'Cada refeição precisa de ao menos um alimento.';
        }
    });
    return errors;
}

const optional = (value: string) => (value.trim() === '' ? undefined : value.trim());

export function toInput(form: MealPlanForm, baseVersion?: number): MealPlanInput {
    return {
        baseVersion,
        name: form.name.trim(),
        startsOn: form.startsOn,
        note: optional(form.note),
        // Sempre que houver meta, ela vai junto: o PUT sem metas deixa a versão sem meta (DEV-0277).
        targets: targetsInput(form.targets),
        meals: form.meals.map((meal) => ({
            name: meal.name.trim(),
            suggestedTime: optional(meal.suggestedTime),
            note: optional(meal.note),
            items: meal.items.map((item) => ({
                foodId: item.food.id,
                amount: item.measure ? undefined : toNumber(item.amount),
                measureId: item.measure?.id,
                measureCount: item.measure ? toNumber(item.measureCount) : undefined,
                alternatives: item.alternatives.map((alternative) => ({
                    foodId: alternative.food.id,
                    amount: toNumber(alternative.amount),
                })),
            })),
        })),
    };
}

const decimal = (value: number | undefined) =>
    (value ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Os macros em uma linha: "128,0 kcal · P 2,5 g · C 28,1 g · G 0,2 g". */
export function macrosText(amounts: NutrientAmounts | undefined): string {
    return `${decimal(amounts?.energyKcal)} kcal · P ${decimal(amounts?.proteinG)} g · C ${decimal(
        amounts?.carbsG,
    )} g · G ${decimal(amounts?.fatG)} g`;
}

const signed = (value: number | undefined) => {
    const number = value ?? 0;
    return `${number > 0 ? '+' : ''}${decimal(number)}`;
};

/** A diferença da alternativa para o principal, com sinal: "−46,4 kcal · P +0,2 g · …". */
export function differenceText(amounts: NutrientAmounts | undefined): string {
    return `${signed(amounts?.energyKcal)} kcal · P ${signed(amounts?.proteinG)} g · C ${signed(
        amounts?.carbsG,
    )} g · G ${signed(amounts?.fatG)} g`;
}

/** As metas preenchidas, como a API recebe; sem nenhuma, nada (o plano fica sem meta). */
export function targetsInput(targets: TargetsForm): MealPlanInput['targets'] {
    const value = (text: string) => (text.trim() === '' ? undefined : toNumber(text));
    const input = {
        kcal: value(targets.kcal),
        proteinG: value(targets.proteinG),
        carbsG: value(targets.carbsG),
        fatG: value(targets.fatG),
    };
    return Object.values(input).some((part) => part !== undefined) ? input : undefined;
}

/** Calorias e gramas do dia, contando só o alimento principal de cada item (a alternativa é troca, não soma). */
export interface DayTotals {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    /** Todos os alimentos do plano já chegaram; sem isso, o total ainda não é o do dia. */
    complete: boolean;
}

/**
 * Total do dia calculado na tela enquanto a nutricionista monta o plano (DEV-0262): a quantidade de cada item (em
 * gramas ou ml, direto ou pela medida caseira) vezes os valores por 100 do alimento. Item com quantidade inválida não
 * soma; alimento que ainda não chegou deixa o total incompleto.
 */
export function dayTotals(form: MealPlanForm, foods: ReadonlyMap<string, Food>): DayTotals {
    const totals: DayTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, complete: true };
    for (const meal of form.meals) {
        for (const item of meal.items) {
            const food = foods.get(item.food.id);
            if (!food) {
                totals.complete = false;
                continue;
            }
            const measure = item.measure ? food.measures?.find((m) => m.id === item.measure?.id) : undefined;
            const amount = item.measure
                ? (measure?.amount ?? Number.NaN) * toNumber(item.measureCount)
                : toNumber(item.amount);
            if (!Number.isFinite(amount) || amount <= 0) continue;
            const factor = amount / 100;
            totals.kcal += (food.energyKcal ?? 0) * factor;
            totals.proteinG += (food.proteinG ?? 0) * factor;
            totals.carbsG += (food.carbsG ?? 0) * factor;
            totals.fatG += (food.fatG ?? 0) * factor;
        }
    }
    return totals;
}

/** Parte de cada macro nas calorias dos macros (proteína e carboidrato 4 kcal/g, gordura 9 kcal/g), em %. */
export function macroShares(totals: DayTotals): { protein: number; carbs: number; fat: number } {
    const protein = totals.proteinG * 4;
    const carbs = totals.carbsG * 4;
    const fat = totals.fatG * 9;
    const sum = protein + carbs + fat;
    if (sum === 0) return { protein: 0, carbs: 0, fat: 0 };
    return { protein: (protein / sum) * 100, carbs: (carbs / sum) * 100, fat: (fat / sum) * 100 };
}

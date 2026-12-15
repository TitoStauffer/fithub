// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Inventário dos campos de digitação da web (DEV-0260): todo número passa pelo `NumberInput` e todo horário pelo
 * `TimeInput`. Os campos comuns (`Input` ou `input`) que sobram estão listados aqui, por arquivo, com o que cada um
 * recebe. Campo novo em qualquer tela reprova este teste até alguém dizer o que ele é: se for número ou horário, ele vai
 * para o componente base; se não, entra na lista.
 */
const PLAIN_FIELDS: Record<string, string[]> = {
    'features/admin/PlansPage.tsx': ['sem limite de alunos ou pacientes (checkbox)'],
    'features/admin/PlusCourtesyCard.tsx': ['último dia do Plus de cortesia (date)'],
    'features/admin/UsersPage.tsx': ['busca do admin pelo e-mail ou pelo nome'],
    'features/assessments/AssessmentFormPage.tsx': ['data da medição (date)'],
    'features/clients/ClientsPage.tsx': ['só os inativos (checkbox)'],
    'features/clients/FollowUpActions.tsx': ['data de renovação do acompanhamento (date)'],
    'features/clients/InvitationsPage.tsx': ['e-mail do convidado (email)'],
    'features/exercises/ExerciseFormPage.tsx': ['nome', 'grupos musculares (checkbox)', 'vídeo (url)'],
    'features/exercises/ExercisesPage.tsx': ['busca pelo nome'],
    'features/foodRestrictions/FoodRestrictionsSection.tsx': ['descrição', 'termos separados por vírgula'],
    'features/foods/FoodFormPage.tsx': [
        'nome',
        'vegano (checkbox)',
        'é receita (checkbox)',
        'busca de ingrediente',
        'nome da medida caseira',
    ],
    'features/foods/FoodsPage.tsx': ['busca pelo nome'],
    'features/mealPlans/FoodPicker.tsx': ['busca de alimento'],
    'features/mealPlans/MealPlanEditorPage.tsx': [
        'nome do plano',
        'início (date)',
        'nome da refeição',
        'observação da refeição',
    ],
    'features/onboarding/OnboardingPage.tsx': ['tipo de profissional (radio)'],
    'features/progress/ClientProgressSection.tsx': ['busca de exercício nos recordes (search)'],
    'features/plans/ExercisePicker.tsx': ['busca de exercício'],
    'features/plans/ItemEditor.tsx': ['observação do exercício'],
    'features/plans/PlanEditorPage.tsx': ['nome e início da ficha (text e date)', 'nome da divisão'],
};

const SRC = fileURLToPath(new URL('..', import.meta.url));

/** As telas: todo `.tsx` de `src`, menos os testes e a camada base (`components/ui`), que define os campos. */
function screens(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return path.endsWith(join('components', 'ui')) ? [] : screens(path);
        return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : [];
    });
}

const files = screens(SRC).map((path) => ({
    name: relative(SRC, path).replaceAll('\\', '/'),
    source: readFileSync(path, 'utf8'),
}));

describe('campos de número e de horário da web (DEV-0260)', () => {
    it('acha as telas', () => {
        expect(files.map((file) => file.name)).toContain('features/plans/ItemEditor.tsx');
    });

    it('nenhuma tela usa campo de número ou de hora do navegador fora dos componentes base', () => {
        for (const { name, source } of files) {
            expect(source, name).not.toMatch(/type=["{']*number|type=["{']*time|inputMode=/);
        }
    });

    it('os campos comuns que sobram são os do inventário, nenhum de número ou de horário', () => {
        const found = Object.fromEntries(
            files
                .map(({ name, source }) => [name, (source.match(/<(Input|input)\b/g) ?? []).length] as const)
                .filter(([, count]) => count > 0),
        );
        const expected = Object.fromEntries(
            Object.entries(PLAIN_FIELDS).map(([name, fields]) => [name, fields.length]),
        );

        expect(found).toEqual(expected);
    });

    it('as telas com número ou horário usam os componentes base', () => {
        const using = files
            .filter(({ source }) => /<(NumberInput|TimeInput)\b/.test(source))
            .map(({ name }) => name)
            .sort();

        expect(using).toEqual([
            'features/admin/PlansPage.tsx',
            'features/assessments/AssessmentFormPage.tsx',
            'features/clients/ClientsPage.tsx',
            'features/foods/FoodFormPage.tsx',
            'features/mealPlans/MealItemEditor.tsx',
            'features/mealPlans/MealPlanEditorPage.tsx',
            'features/onboarding/OnboardingPage.tsx',
            'features/plans/ItemEditor.tsx',
            'features/plans/PlanEditorPage.tsx',
        ]);
    });
});

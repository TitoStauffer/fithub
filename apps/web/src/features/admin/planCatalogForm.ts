import { MONEY } from '@/features/subscription/subscription';

import type { PlanCatalogTerms } from './adminPlanCatalogApi';

export type PlanKey = keyof PlanCatalogTerms;

/** Os planos do profissional, do mais barato ao mais caro, com a chave do corpo da API e o nome na tela. */
export const PLANS: { key: PlanKey; label: string }[] = [
    { key: 'start', label: 'Início' },
    { key: 'professional', label: 'Profissional' },
    { key: 'unlimited', label: 'Ilimitado' },
];

/** Um plano no formulário: o texto como a pessoa digitou e o "Sem limite" à parte do número. */
export type PlanForm = { price: string; maxActiveClients: string; unlimited: boolean };
export type CatalogForm = Record<PlanKey, PlanForm>;

/** Uma diferença entre dois catálogos, já escrita para a tela. */
export type Difference = { plan: string; term: string; from: string; to: string };

export const priceText = (price: number) => (price === 0 ? 'Grátis' : MONEY.format(price));
export const limitText = (max: number | null | undefined) => (max == null ? 'sem limite' : `até ${max}`);

export function formOf(plans: PlanCatalogTerms): CatalogForm {
    const plan = (key: PlanKey): PlanForm => {
        const max = plans[key].maxActiveClients;
        return {
            price: plans[key].price.toFixed(2).replace('.', ','),
            maxActiveClients: max == null ? '' : String(max),
            unlimited: max == null,
        };
    };
    return { start: plan('start'), professional: plan('professional'), unlimited: plan('unlimited') };
}

const PRICE = /^\d+([.,]\d{1,2})?$/;
const WHOLE = /^\d+$/;

/**
 * Validação de formato, só para a pessoa corrigir antes de enviar; as regras do catálogo (Início grátis, plano maior
 * com mais alunos ou pacientes) são do account-service, e o erro dele aparece no campo. As chaves são as da API
 * (`professional.price`).
 */
export function validate(form: CatalogForm): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const { key } of PLANS) {
        if (!PRICE.test(form[key].price)) {
            errors[`${key}.price`] = 'Informe o preço em reais, com até duas casas decimais.';
        }
        if (!form[key].unlimited && !WHOLE.test(form[key].maxActiveClients)) {
            errors[`${key}.maxActiveClients`] =
                'Informe quantos alunos ou pacientes ativos o plano permite, ou marque "Sem limite".';
        }
    }
    return errors;
}

export function toTerms(form: CatalogForm): PlanCatalogTerms {
    const plan = (key: PlanKey) => ({
        price: Number(form[key].price.replace(',', '.')),
        maxActiveClients: form[key].unlimited ? null : Number(form[key].maxActiveClients),
    });
    return { start: plan('start'), professional: plan('professional'), unlimited: plan('unlimited') };
}

/** O que muda de um catálogo para o outro, plano a plano; vazio quando nada muda. */
export function differences(previous: PlanCatalogTerms, next: PlanCatalogTerms): Difference[] {
    const found: Difference[] = [];
    for (const { key, label } of PLANS) {
        const before = previous[key];
        const after = next[key];
        if (before.price !== after.price) {
            found.push({
                plan: label,
                term: 'preço por mês',
                from: priceText(before.price),
                to: priceText(after.price),
            });
        }
        if ((before.maxActiveClients ?? null) !== (after.maxActiveClients ?? null)) {
            found.push({
                plan: label,
                term: 'alunos ou pacientes ativos',
                from: limitText(before.maxActiveClients),
                to: limitText(after.maxActiveClients),
            });
        }
    }
    return found;
}

/** "Profissional, preço por mês: R$ 49,90 → R$ 59,90", numa linha só (o JSX não come o espaço). */
export const differenceText = (difference: Difference) =>
    `${difference.plan}, ${difference.term}: ${difference.from} → ${difference.to}`;

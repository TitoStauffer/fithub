/**
 * Planos e preços mostrados na landing (DEV-0355): a única fonte deles no site. Seguem a tabela do PRD, seção 9.2
 * (decisão do Tito em 30/11/2026), e os padrões do account-service (`fithub.plus.price.*` e os planos do
 * profissional). Os preços em produção mudam por configuração, sem código: quando mudarem, esta tabela muda junto,
 * e o teste `plans.test.ts` obriga a conferir o PRD.
 */
export interface Plan {
    name: string;
    /** Preço em centavos; zero é grátis. */
    priceCents: number;
    /** "/mês" nos planos mensais; vazio nos grátis. */
    period: '' | '/mês';
    summary: string;
}

export const professionalPlans: readonly Plan[] = [
    {
        name: 'Início',
        priceCents: 0,
        period: '',
        summary:
            'Até 3 alunos ou pacientes ativos, sem prazo, com o registro no CREF ou CRN conferido pela nossa equipe.',
    },
    {
        name: 'Profissional',
        priceCents: 4990,
        period: '/mês',
        summary: 'Até 15 alunos ou pacientes ativos.',
    },
    {
        name: 'Ilimitado',
        priceCents: 9990,
        period: '/mês',
        summary: 'Alunos e pacientes ativos sem limite.',
    },
];

/** O Plus do cliente sem vínculo ativo: mensal ou anual, assinado pela web. */
export const clientPlus = { monthlyCents: 1490, yearlyCents: 11990 } as const;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 49,90", com o espaço fixo do formato brasileiro; grátis é "R$ 0". */
export function formatPrice(cents: number): string {
    return cents === 0 ? 'R$ 0' : brl.format(cents / 100);
}

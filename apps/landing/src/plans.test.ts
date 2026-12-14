import { describe, expect, it } from 'vitest';

import { clientPlus, formatPrice, professionalPlans } from './plans';

describe('planos da landing', () => {
    // Os números do PRD, seção 9.2 (decisão do Tito em 30/11/2026). Mudou o preço? Atualize o PRD, a tabela de
    // plans.ts e este teste juntos.
    it('seguem os preços do PRD', () => {
        expect(professionalPlans.map((plan) => [plan.name, plan.priceCents, plan.period])).toEqual([
            ['Início', 0, ''],
            ['Profissional', 4990, '/mês'],
            ['Ilimitado', 9990, '/mês'],
        ]);
        expect(clientPlus).toEqual({ monthlyCents: 1490, yearlyCents: 11990 });
    });

    it('seguem os limites de alunos e pacientes ativos do PRD', () => {
        expect(professionalPlans.map((plan) => plan.summary)).toEqual([
            expect.stringContaining('Até 3 alunos ou pacientes ativos'),
            expect.stringContaining('Até 15 alunos ou pacientes ativos'),
            expect.stringContaining('sem limite'),
        ]);
    });

    it('formata o preço em reais', () => {
        expect(formatPrice(4990)).toBe('R$ 49,90');
        expect(formatPrice(11990)).toBe('R$ 119,90');
        expect(formatPrice(0)).toBe('R$ 0');
    });
});

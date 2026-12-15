import { render, screen, userEvent } from '@testing-library/react-native';

import type { ClientEntitlement } from '../../lib/api';
import { lastPlusDay, PLUS_FEATURES, planSummary, type PlanApi } from './plan';
import { PlanCard } from './PlanCard';
import { PlanProvider } from './PlanProvider';
import { PlusNotice } from './PlusNotice';

// Telas inteiras no Jest: com os testes em paralelo, o primeiro render passa dos 5 s padrão.
jest.setTimeout(20_000);

const FREE: ClientEntitlement = { plan: 'FREE', linkedUntil: null };
const LINKED: ClientEntitlement = { plan: 'PLUS', reason: 'LINKED', linkedUntil: '2027-02-28' };
// 00h de 09/01 em São Paulo: o Plus vale até 08/01.
const AFTER_LINK: ClientEntitlement = {
    plan: 'PLUS',
    reason: 'AFTER_LINK',
    linkedUntil: null,
    plusUntil: '2027-01-09T03:00:00Z',
};
const PAID: ClientEntitlement = {
    plan: 'PLUS',
    reason: 'PAID',
    linkedUntil: null,
    plusUntil: '2027-12-01T03:00:00Z',
};

function planApi(found: ClientEntitlement | null | Error): PlanApi & { fetchEntitlement: jest.Mock } {
    return {
        fetchEntitlement: jest.fn(async () => {
            if (found instanceof Error) throw found;
            return found;
        }),
    };
}

async function renderCard(api: PlanApi) {
    await render(
        <PlanProvider api={api}>
            <PlanCard />
        </PlanProvider>,
    );
}

/** Nada de preço nem de link de pagamento no app (PRD 9.2, regra das lojas). */
function expectNoPriceNorLink() {
    const tree = JSON.stringify(screen.toJSON());
    expect(tree).not.toMatch(/R\$|preço|https?:|assine|assinar/i);
    expect(screen.queryByRole('link')).toBeNull();
}

describe('o plano em texto', () => {
    it('o último dia do Plus é o anterior ao instante em que ele acaba, no calendário de São Paulo', () => {
        expect(lastPlusDay('2027-01-09T03:00:00Z')).toBe('08/01/2027');
        // 02h59 de 10/01 em UTC ainda é 09/01 em São Paulo.
        expect(lastPlusDay('2027-01-10T02:59:00Z')).toBe('09/01/2027');
    });

    it('cada motivo do Plus tem o próprio texto, com até quando', () => {
        expect(planSummary(FREE).title).toBe('Plano grátis');
        expect(planSummary(LINKED)).toEqual({
            title: 'Plus, pelo seu acompanhamento',
            detail: 'Pago pelo seu profissional, até 28/02/2027.',
        });
        expect(planSummary(AFTER_LINK)).toEqual({
            title: 'Plus, nos 30 dias depois do acompanhamento',
            detail: 'Até 08/01/2027.',
        });
        expect(planSummary(PAID)).toEqual({ title: 'Plus, pela sua assinatura', detail: 'Até 30/11/2027.' });
        expect(
            planSummary({
                plan: 'PLUS',
                reason: 'COURTESY',
                linkedUntil: null,
                plusUntil: '2027-02-01T03:00:00Z',
            }),
        ).toEqual({ title: 'Plus, de cortesia do FitHub', detail: 'Sem cobrança, até 31/01/2027.' });
    });
});

describe('cartão "Seu plano" no Perfil', () => {
    it('no grátis, diz o plano em texto e o que o Plus libera, sem preço nem link', async () => {
        await renderCard(planApi(FREE));

        expect(await screen.findByText('Plano grátis')).toBeOnTheScreen();
        expect(screen.getByText('O Plus libera:')).toBeOnTheScreen();
        for (const feature of PLUS_FEATURES) expect(screen.getByText(`• ${feature}`)).toBeOnTheScreen();
        expect(screen.getByText('Seu plano')).toBeOnTheScreen();
        expectNoPriceNorLink();
    });

    it('com acompanhamento, mostra o Plus pago pelo profissional e o último dia', async () => {
        await renderCard(planApi(LINKED));

        expect(await screen.findByText('Plus, pelo seu acompanhamento')).toBeOnTheScreen();
        expect(screen.getByText('Pago pelo seu profissional, até 28/02/2027.')).toBeOnTheScreen();
        expect(screen.getByText('O Plus inclui:')).toBeOnTheScreen();
        expectNoPriceNorLink();
    });

    it('nos 30 dias depois do acompanhamento, mostra até quando', async () => {
        await renderCard(planApi(AFTER_LINK));

        expect(await screen.findByText('Plus, nos 30 dias depois do acompanhamento')).toBeOnTheScreen();
        expect(screen.getByText('Até 08/01/2027.')).toBeOnTheScreen();
        expectNoPriceNorLink();
    });

    it('com a assinatura, mostra o Plus pago e até quando, sem preço nem link', async () => {
        await renderCard(planApi(PAID));

        expect(await screen.findByText('Plus, pela sua assinatura')).toBeOnTheScreen();
        expect(screen.getByText('Até 30/11/2027.')).toBeOnTheScreen();
        expectNoPriceNorLink();
    });

    it('sem a leitura do plano, avisa e tenta de novo', async () => {
        const user = userEvent.setup();
        const api = planApi(new Error('fora do ar'));
        await renderCard(api);

        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o seu plano.');
        api.fetchEntitlement.mockResolvedValueOnce(FREE);
        await user.press(screen.getByText('Tentar de novo'));

        expect(await screen.findByText('Plano grátis')).toBeOnTheScreen();
        expect(api.fetchEntitlement).toHaveBeenCalledTimes(2);
    });

    it('sem direito publicado (404), avisa como falha', async () => {
        await renderCard(planApi(null));

        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o seu plano.');
    });
});

describe('aviso "Disponível no Plus"', () => {
    it('o leitor de tela lê o aviso e o que ele libera juntos', async () => {
        await render(<PlusNotice>Lançar recorde à mão.</PlusNotice>);

        // Um só elemento para o leitor de tela, com o aviso e o que ele libera.
        expect(screen.getByLabelText('Disponível no Plus. Lançar recorde à mão.')).toHaveProp(
            'accessible',
            true,
        );
        expect(screen.getByText('Disponível no Plus')).toBeOnTheScreen();
    });
});

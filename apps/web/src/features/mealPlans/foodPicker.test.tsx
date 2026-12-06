import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { FoodPicker } from './FoodPicker';

const BASE = 'http://localhost:8084';
const SEARCH = (name: string) => `${BASE}/foods?name=${encodeURIComponent(name)}&size=10&sort=relevance`;

const RESULTS = {
    items: [
        { id: 'own-1', name: 'Arroz integral da casa', kind: 'OWN', baseUnit: 'G', energyKcal: 124 },
        { id: 'taco-1', name: 'Arroz, tipo 1, cozido', kind: 'TACO', baseUnit: 'G', energyKcal: 128 },
        { id: 'own-2', name: 'Bebida de arroz', kind: 'OWN', baseUnit: 'ML', energyKcal: 47.6 },
        { id: 'taco-2', name: 'Arroz-doce', kind: 'TACO', baseUnit: 'G', energyKcal: 163 },
    ],
    page: 0,
    size: 10,
    total: 4,
};

let replies: Map<string, { status: number; body?: unknown }>;
let requested: string[];

beforeEach(() => {
    replies = new Map();
    requested = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            requested.push(url);
            const reply = replies.get(url);
            if (!reply) return Promise.reject(new Error(`rota inesperada: ${url}`));
            return Promise.resolve(
                new Response(JSON.stringify(reply.body), {
                    status: reply.status,
                    headers: { 'Content-Type': 'application/json' },
                }),
            );
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function renderPicker() {
    const onPick = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('nutritionist') })}>
                <FoodPicker label="Buscar alimento para a refeição 1" onPick={onPick} />
            </AuthProvider>
        </QueryClientProvider>,
    );
    return onPick;
}

const field = () => screen.getByRole('combobox', { name: 'Alimento: Buscar alimento para a refeição 1' });

describe('busca de alimento com autocomplete (DEV-0261)', () => {
    it('campo "Alimento" com o placeholder; a lista só aparece a partir de 2 letras, depois da pausa', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH('arr'), { status: 200, body: RESULTS });
        renderPicker();

        expect(screen.getByText('Alimento')).toBeInTheDocument();
        expect(field()).toHaveAttribute('placeholder', 'Buscar alimento (ex.: arroz)');
        expect(field()).toHaveAttribute('aria-expanded', 'false');
        await user.type(field(), 'a');
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(requested).toHaveLength(0);

        await user.type(field(), 'rr');
        expect(await screen.findByRole('option', { name: /Arroz integral da casa/ })).toBeInTheDocument();
        expect(field()).toHaveAttribute('aria-expanded', 'true');
        // Uma busca só, pelo texto da pausa, com a ordem de relevância da DEV-0278.
        expect(requested).toEqual([SEARCH('arr')]);
    });

    it('os próprios vêm primeiro, e cada linha mostra a origem e as kcal por 100 g ou ml', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH('arroz'), { status: 200, body: RESULTS });
        renderPicker();

        await user.type(field(), 'arroz');
        const list = await screen.findByRole('listbox', { name: 'Sugestões' });
        const groups = within(list).getAllByRole('group');
        expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
            'Seus alimentos',
            'Tabela TACO',
        ]);
        expect(
            within(groups[0]!)
                .getAllByRole('option')
                .map((option) => option.textContent),
        ).toEqual([
            'Arroz integral da casaPróprio124 kcal / 100 g',
            'Bebida de arrozPróprio48 kcal / 100 ml',
        ]);
        expect(
            within(groups[1]!)
                .getAllByRole('option')
                .map((option) => option.textContent),
        ).toEqual(['Arroz, tipo 1, cozidoTACO128 kcal / 100 g', 'Arroz-doceTACO163 kcal / 100 g']);
    });

    it('setas escolhem, Enter adiciona e a busca volta vazia', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH('arroz'), { status: 200, body: RESULTS });
        const onPick = renderPicker();

        await user.type(field(), 'arroz');
        await screen.findByRole('listbox', { name: 'Sugestões' });
        await user.keyboard('{ArrowDown}');
        const first = screen.getByRole('option', { name: /Arroz integral da casa/ });
        expect(first).toHaveAttribute('aria-selected', 'true');
        expect(field()).toHaveAttribute('aria-activedescendant', first.id);
        await user.keyboard('{ArrowDown}');
        expect(screen.getByRole('option', { name: /Bebida de arroz/ })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(first).toHaveAttribute('aria-selected', 'false');
        // A seta para cima no primeiro dá a volta até o último.
        await user.keyboard('{ArrowUp}{ArrowUp}');
        expect(screen.getByRole('option', { name: /Arroz-doce/ })).toHaveAttribute('aria-selected', 'true');
        await user.keyboard('{Enter}');

        expect(onPick).toHaveBeenCalledWith({ id: 'taco-2', name: 'Arroz-doce', baseUnit: 'G' });
        expect(field()).toHaveValue('');
        expect(field()).toHaveAttribute('aria-expanded', 'false');
        expect(field()).not.toHaveAttribute('aria-activedescendant');
    });

    it('Enter sem escolha não adiciona, Esc fecha a lista e o clique também adiciona', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH('arroz'), { status: 200, body: RESULTS });
        const onPick = renderPicker();

        await user.type(field(), 'arroz');
        await screen.findByRole('listbox', { name: 'Sugestões' });
        await user.keyboard('{Enter}');
        expect(onPick).not.toHaveBeenCalled();
        // Com a lista aberta, o Esc só fecha: o padrão do navegador (apagar o campo de busca) fica cancelado.
        expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(false);
        expect(field()).toHaveAttribute('aria-expanded', 'false');
        expect(field()).toHaveValue('arroz');
        // Já fechada, o Esc segue o navegador.
        expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(true);
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

        await user.keyboard('{ArrowDown}');
        expect(field()).toHaveAttribute('aria-expanded', 'true');
        await user.click(screen.getByRole('option', { name: /Arroz, tipo 1, cozido/ }));
        expect(onPick).toHaveBeenCalledWith({ id: 'taco-1', name: 'Arroz, tipo 1, cozido', baseUnit: 'G' });
    });

    it('sem resultado, diz que não achou', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH('xyz'), { status: 200, body: { items: [], page: 0, size: 10, total: 0 } });
        renderPicker();

        await user.type(field(), 'xyz');
        expect(await screen.findByText('Nenhum alimento encontrado.')).toBeInTheDocument();
        await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    });
});

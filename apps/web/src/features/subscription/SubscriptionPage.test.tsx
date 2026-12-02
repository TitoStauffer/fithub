import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { offerText } from './subscription';
import { SubscriptionPage } from './SubscriptionPage';

const BASE = 'http://localhost:8081/professionals/me/subscription';
const LAUNCH_OFFER = { value: 150, launchPrice: true, launchMonths: 3, regularValue: 200 };

function subscription(overrides: Record<string, unknown> = {}) {
    return {
        plan: 'START',
        status: 'FREE',
        paidUntil: null,
        maxActiveClients: 3,
        registration: 'VERIFIED',
        offer: LAUNCH_OFFER,
        ...overrides,
    };
}

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
let calls: string[];
const assign = vi.fn();

beforeEach(() => {
    replies = new Map();
    calls = [];
    assign.mockReset();
    vi.stubGlobal('location', { ...window.location, assign });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url.replace(BASE, '') || '/'}`;
            calls.push(key);
            const reply = replies.get(key);
            if (!reply) return Promise.reject(new Error(`chamada inesperada: ${key}`));
            return Promise.resolve(
                new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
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

function renderAt(path: string) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('personal') })}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/app/assinatura" element={<SubscriptionPage />} />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

describe('tela de plano e assinatura (DEV-0102)', () => {
    it('no Início, mostra o limite de clientes, o preço de lançamento e o botão de assinar (DEV-0230)', async () => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(/plano Início, grátis, com até 3 clientes ativos\./),
        ).toBeInTheDocument();
        // O plano vai em etiqueta, com a frase ao lado (DEV-0217).
        expect(screen.getByText('Início')).toHaveClass('rounded-full');
        expect(
            screen.getByText(/R\$\s?150,00 por mês nos 3 primeiros meses, depois R\$\s?200,00 por mês\./),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Assinar com cartão' })).toBeInTheDocument();
        // O estado, o plano e o botão de assinar ficam no cartão da camada base (DEV-0217).
        const card = screen.getByText('Início').closest('section');
        expect(card).toHaveClass('rounded-lg', 'border-border', 'bg-card');
        expect(card).toHaveTextContent(/plano Início, grátis/);
        expect(card).toHaveTextContent(/Plano mensal:/);
        expect(
            within(card as HTMLElement).getByRole('button', { name: 'Assinar com cartão' }),
        ).toBeInTheDocument();
    });

    it('ativa, mostra o plano, até quando vale e o limite, sem oferecer outro checkout', async () => {
        replies.set('GET /', {
            status: 200,
            body: subscription({
                plan: 'UNLIMITED',
                status: 'ACTIVE',
                paidUntil: '2027-01-11T03:00:00Z',
                maxActiveClients: null,
            }),
        });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(
                /plano Ilimitado ativo, até 11\/01\/2027, sem limite de clientes ativos\./,
            ),
        ).toBeInTheDocument();
        expect(screen.getByText('Ilimitado')).toHaveClass('rounded-full');
        expect(screen.queryByRole('button', { name: 'Assinar com cartão' })).not.toBeInTheDocument();
    });

    // FR-60, DEV-0231: sem o registro conferido, a tela explica por que o Início não libera clientes.
    it('no Início com o registro em conferência ou recusado, explica por que não libera clientes', async () => {
        replies.set('GET /', {
            status: 200,
            body: subscription({ maxActiveClients: 0, registration: 'DECLARED' }),
        });
        const first = renderAt('/app/assinatura');
        expect(
            await screen.findByText(/Seu registro no conselho ainda está em conferência/),
        ).toBeInTheDocument();
        first.unmount();

        replies.set('GET /', {
            status: 200,
            body: subscription({ maxActiveClients: 0, registration: 'REJECTED' }),
        });
        renderAt('/app/assinatura');
        expect(await screen.findByText(/Não conseguimos conferir seu registro/)).toBeInTheDocument();
        expect(screen.queryByText(/ainda está em conferência/)).not.toBeInTheDocument();
    });

    // O Início pode ficar sem nenhum cliente (decisão do Tito em 01/12/2026): a frase não diz "até 0".
    it('no Início sem clientes, diz que nenhum cliente ativo cabe e mostra o preço cheio fora do lançamento', async () => {
        replies.set('GET /', {
            status: 200,
            body: subscription({
                maxActiveClients: 0,
                offer: { value: 200, launchPrice: false, launchMonths: 3, regularValue: 200 },
            }),
        });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/plano Início, grátis, sem clientes ativos\./)).toBeInTheDocument();
        expect(screen.getByText(/R\$\s?200,00 por mês\./)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Assinar com cartão' })).toBeInTheDocument();
    });

    it('assinar pede o checkout e leva ao link do Asaas', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: subscription() });
        replies.set('POST /checkout', {
            status: 201,
            body: {
                checkoutUrl: 'https://sandbox.asaas.com/checkoutSession/abc',
                value: 150,
                launchPrice: true,
            },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Assinar com cartão' }));

        await waitFor(() =>
            expect(assign).toHaveBeenCalledWith('https://sandbox.asaas.com/checkoutSession/abc'),
        );
        expect(calls).toContain('POST /checkout');
    });

    it('o erro do checkout aparece com a mensagem da API, sem sair da tela', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: subscription() });
        replies.set('POST /checkout', {
            status: 409,
            body: { detail: 'Já existe uma assinatura no Asaas para esta conta.' },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Assinar com cartão' }));

        expect(
            await screen.findByText('Já existe uma assinatura no Asaas para esta conta.'),
        ).toBeInTheDocument();
        expect(assign).not.toHaveBeenCalled();
    });

    it('o erro ao carregar a assinatura avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 500, body: { detail: 'Falhou.' } });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/Não foi possível carregar a assinatura/)).toBeInTheDocument();
        replies.set('GET /', { status: 200, body: subscription() });
        await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText(/plano Início, grátis/)).toBeInTheDocument();
    });

    it('na volta com sucesso, avisa que a confirmação vem do Asaas, põe o foco no aviso e lê o estado de novo', async () => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura?retorno=sucesso');

        const notice = await screen.findByText(/A confirmação chega do Asaas em instantes/);
        await waitFor(() => expect(notice).toHaveFocus());
        // O retorno do pagamento vai no aviso da camada base (DEV-0217).
        expect(notice).toHaveClass('bg-accent');
        await waitFor(() =>
            expect(calls.filter((call) => call === 'GET /').length).toBeGreaterThanOrEqual(1),
        );
    });

    it('na volta cancelada, avisa que nada foi cobrado, com o foco no aviso', async () => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura?retorno=cancelado');

        const notice = await screen.findByText('Pagamento cancelado. Nada foi cobrado.');
        await waitFor(() => expect(notice).toHaveFocus());
        expect(notice).toHaveClass('rounded-md', 'border-border');
    });
});

describe('regras de texto da assinatura', () => {
    it('o preço de lançamento de 1 mês vira o 1º mês', () => {
        expect(offerText({ value: 150, launchPrice: true, launchMonths: 1, regularValue: 200 })).toMatch(
            /nos 1º mês/,
        );
    });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { App } from '@/App';
import type { Role } from '@/features/auth/authClient';

import { PlusPage } from './PlusPage';

const PLUS = 'http://localhost:8081/clients/me/plus';
const ENTITLEMENT = 'GET http://localhost:8082/clients/me/entitlement';
const PAID_UNTIL = '2027-01-11T03:00:00Z';
const PRICES = [
    { cycle: 'MONTHLY', price: 14.9 },
    { cycle: 'YEARLY', price: 119.9 },
];

function plus(overrides: Record<string, unknown> = {}) {
    return { paidUntil: null, active: false, renewingCycle: null, prices: PRICES, ...overrides };
}

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
let calls: string[];
let bodies: Map<string, unknown>;
const assign = vi.fn();

beforeEach(() => {
    replies = new Map();
    calls = [];
    bodies = new Map();
    assign.mockReset();
    replies.set(ENTITLEMENT, { status: 200, body: { plan: 'FREE', linkedUntil: null } });
    vi.stubGlobal('location', { ...window.location, assign });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url.replace(PLUS, '') || '/'}`;
            calls.push(key);
            if (typeof init?.body === 'string') bodies.set(key, JSON.parse(init.body));
            const reply = replies.get(key);
            if (!reply) return Promise.reject(new Error(`chamada inesperada: ${key}`));
            // Status 0: a resposta nunca chega, para ver a tela enquanto a chamada roda.
            if (reply.status === 0) return new Promise<Response>(() => undefined);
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
            <AuthProvider client={fakeAuthClient({ user: userWith('client') })}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/plus" element={<PlusPage />} />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

/** A frase do estado, depois que o Plus chega. */
async function expectStatus(text: RegExp) {
    await waitFor(() => expect(screen.getByText('Estado:').parentElement).toHaveTextContent(text));
}

describe('página do Plus (DEV-0303)', () => {
    it('no grátis, mostra o estado, os preços da API e assina mensal ou anual pelo checkout do Asaas', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: plus() });
        replies.set('POST /checkout', {
            status: 201,
            body: { checkoutUrl: 'https://asaas.test/c/1', cycle: 'MONTHLY', value: 14.9 },
        });
        renderAt('/plus');

        await expectStatus(/Estado: Você está no plano grátis\.$/);
        // O estado vai em etiqueta, com a frase ao lado, dentro do cartão da camada base.
        const badge = screen.getByText('Grátis');
        expect(badge).toHaveClass('rounded-full');
        expect(badge.closest('section')).toHaveClass('rounded-lg', 'border-border', 'bg-card');
        expect(screen.queryByRole('button', { name: 'Cancelar a assinatura' })).not.toBeInTheDocument();

        await user.click(
            screen.getByRole('button', { name: /^Assinar o Plus mensal por R\$\s?14,90 por mês$/ }),
        );
        await waitFor(() => expect(assign).toHaveBeenCalledWith('https://asaas.test/c/1'));
        expect(bodies.get('POST /checkout')).toEqual({ cycle: 'MONTHLY' });

        await user.click(
            screen.getByRole('button', { name: /^Assinar o Plus anual por R\$\s?119,90 por ano$/ }),
        );
        await waitFor(() => expect(bodies.get('POST /checkout')).toEqual({ cycle: 'YEARLY' }));
    });

    it('o erro do checkout é anunciado como alerta, sem sair da página', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: plus() });
        replies.set('POST /checkout', {
            status: 409,
            body: { detail: 'Já existe uma assinatura do Plus no Asaas para esta conta.' },
        });
        renderAt('/plus');

        await user.click(await screen.findByRole('button', { name: /^Assinar o Plus mensal/ }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Já existe uma assinatura do Plus no Asaas para esta conta.',
        );
        expect(assign).not.toHaveBeenCalled();
    });

    it('enquanto o checkout abre, os dois botões ficam desligados para não criar duas assinaturas', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: plus() });
        replies.set('POST /checkout', { status: 0 });
        renderAt('/plus');

        await user.click(await screen.findByRole('button', { name: /^Assinar o Plus mensal/ }));

        await waitFor(() =>
            expect(screen.getByRole('button', { name: /^Assinar o Plus mensal/ })).toBeDisabled(),
        );
        expect(screen.getByRole('button', { name: /^Assinar o Plus anual/ })).toBeDisabled();
    });

    it('enquanto cancela, confirmar e voltar ficam desligados', async () => {
        const user = userEvent.setup();
        replies.set('GET /', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: 'MONTHLY' }),
        });
        replies.set('DELETE /subscription', { status: 0 });
        renderAt('/plus');

        await user.click(await screen.findByRole('button', { name: 'Cancelar a assinatura' }));
        await user.click(screen.getByRole('button', { name: 'Confirmar o cancelamento' }));

        expect(await screen.findByRole('button', { name: 'Cancelando…' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Voltar' })).toBeDisabled();
    });

    it('com o Plus ativo e renovando, mostra até quando vale e o cancelar, sem oferecer outra assinatura', async () => {
        replies.set('GET /', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: 'MONTHLY' }),
        });
        renderAt('/plus');

        await expectStatus(/Plus ativo até 11\/01\/2027, renovando no plano mensal\.$/);
        expect(screen.getByText('Plus')).toHaveClass('rounded-full');
        expect(screen.getByRole('button', { name: 'Cancelar a assinatura' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Assinar o Plus/ })).not.toBeInTheDocument();
    });

    it('cancela com confirmação, e a página mostra até quando o Plus vale', async () => {
        const user = userEvent.setup();
        replies.set('GET /', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: 'YEARLY' }),
        });
        replies.set('DELETE /subscription', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: null }),
        });
        renderAt('/plus');

        await user.click(await screen.findByRole('button', { name: 'Cancelar a assinatura' }));
        const panel = screen.getByRole('group', { name: 'Cancelar a assinatura do Plus?' });
        expect(panel).toHaveFocus();
        expect(panel).toHaveTextContent('Nada mais é cobrado. O Plus continua valendo até 11/01/2027.');
        expect(calls).not.toContain('DELETE /subscription');

        await user.click(within(panel).getByRole('button', { name: 'Confirmar o cancelamento' }));

        const done = await screen.findByText(/^Pronto: a assinatura foi cancelada/);
        expect(done).toHaveAttribute('role', 'status');
        expect(done).toHaveTextContent(
            'Pronto: a assinatura foi cancelada e nada mais é cobrado. O Plus vale até 11/01/2027.',
        );
        await waitFor(() => expect(done).toHaveFocus());
        await expectStatus(/Plus ativo até 11\/01\/2027\. A assinatura foi cancelada: o Plus não renova\.$/);
        expect(screen.queryByRole('button', { name: 'Cancelar a assinatura' })).not.toBeInTheDocument();
        // O Plus pago ainda vale: não há checkout novo até ele acabar.
        expect(screen.queryByRole('button', { name: /^Assinar o Plus/ })).not.toBeInTheDocument();
    });

    it('voltar fecha a confirmação sem cancelar, e o erro do cancelamento é anunciado no painel', async () => {
        const user = userEvent.setup();
        replies.set('GET /', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: 'MONTHLY' }),
        });
        replies.set('DELETE /subscription', {
            status: 409,
            body: { detail: 'Não há assinatura do Plus para cancelar.' },
        });
        renderAt('/plus');

        await user.click(await screen.findByRole('button', { name: 'Cancelar a assinatura' }));
        await user.click(screen.getByRole('button', { name: 'Voltar' }));
        expect(screen.queryByRole('group')).not.toBeInTheDocument();
        expect(calls).not.toContain('DELETE /subscription');

        await user.click(screen.getByRole('button', { name: 'Cancelar a assinatura' }));
        const panel = screen.getByRole('group', { name: 'Cancelar a assinatura do Plus?' });
        await user.click(within(panel).getByRole('button', { name: 'Confirmar o cancelamento' }));

        expect(await within(panel).findByRole('alert')).toHaveTextContent(
            'Não há assinatura do Plus para cancelar.',
        );
    });

    it('com a assinatura ainda sem pagamento confirmado, avisa que o Plus começa com a confirmação', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: plus({ renewingCycle: 'YEARLY' }) });
        renderAt('/plus');

        await expectStatus(
            /Assinatura anual em andamento: o Plus começa quando o Asaas confirmar o pagamento\.$/,
        );
        expect(screen.getByText('Grátis')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Assinar o Plus/ })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Cancelar a assinatura' }));
        expect(screen.getByRole('group')).toHaveTextContent('Nada mais é cobrado. O Plus não começa.');
    });

    it('com o Plus pago já terminado, diz quando terminou e deixa assinar de novo', async () => {
        replies.set('GET /', { status: 200, body: plus({ paidUntil: '2026-10-01T03:00:00Z' }) });
        renderAt('/plus');

        await expectStatus(/Você está no plano grátis\. O seu Plus terminou em 01\/10\/2026\.$/);
        expect(screen.getAllByRole('button', { name: /^Assinar o Plus/ })).toHaveLength(2);
    });

    it('com vínculo ativo, avisa que o acompanhamento já cobre tudo e, para quem assina, que pode cancelar', async () => {
        replies.set(ENTITLEMENT, {
            status: 200,
            body: { plan: 'PLUS', reason: 'LINKED', linkedUntil: '2027-03-10' },
        });
        replies.set('GET /', {
            status: 200,
            body: plus({ active: true, paidUntil: PAID_UNTIL, renewingCycle: 'MONTHLY' }),
        });
        renderAt('/plus');

        const note = await screen.findByText(/^Você tem acompanhamento ativo até 10\/03\/2027/);
        expect(note).toHaveAttribute('role', 'note');
        await waitFor(() =>
            expect(note).toHaveTextContent(
                'Você tem acompanhamento ativo até 10/03/2027: o seu profissional já cobre tudo o que o Plus libera. Se não quiser pagar pelos dois, cancele a assinatura do Plus abaixo.',
            ),
        );
    });

    it('com vínculo ativo e sem assinatura, só avisa; sem vínculo, nem avisa', async () => {
        replies.set(ENTITLEMENT, {
            status: 200,
            body: { plan: 'PLUS', reason: 'LINKED', linkedUntil: '2027-03-10' },
        });
        replies.set('GET /', { status: 200, body: plus() });
        const first = renderAt('/plus');

        const note = await screen.findByText(/^Você tem acompanhamento ativo até 10\/03\/2027/);
        await expectStatus(/Você está no plano grátis\.$/);
        expect(note).toHaveTextContent(/o Plus libera\.$/);
        first.unmount();

        replies.set(ENTITLEMENT, { status: 200, body: { plan: 'FREE', linkedUntil: null } });
        renderAt('/plus');
        await expectStatus(/Você está no plano grátis\.$/);
        await waitFor(() => expect(calls.filter((call) => call === ENTITLEMENT)).toHaveLength(2));
        expect(screen.queryByText(/acompanhamento ativo/)).not.toBeInTheDocument();
    });

    it('se o direito do cliente não carrega, a página segue sem o aviso', async () => {
        replies.set(ENTITLEMENT, { status: 500, body: { detail: 'Falhou.' } });
        replies.set('GET /', { status: 200, body: plus() });
        renderAt('/plus');

        await expectStatus(/Você está no plano grátis\.$/);
        expect(screen.getAllByRole('button', { name: /^Assinar o Plus/ })).toHaveLength(2);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('na volta do checkout, avisa o que aconteceu, leva o foco ao aviso e lê o estado', async () => {
        replies.set('GET /', { status: 200, body: plus() });
        const first = renderAt('/plus?retorno=sucesso');

        const sent = await screen.findByText(/^Pagamento enviado\./);
        expect(sent).toHaveAttribute('role', 'status');
        expect(sent).toHaveFocus();
        await expectStatus(/Você está no plano grátis\.$/);
        expect(calls).toContain('GET /');
        first.unmount();

        renderAt('/plus?retorno=cancelado');
        const cancelled = await screen.findByText('Pagamento cancelado. Nada foi cobrado.');
        expect(cancelled).toHaveAttribute('role', 'status');
        expect(cancelled).toHaveFocus();
    });

    it('o erro ao carregar o Plus avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 500, body: { detail: 'Falhou.' } });
        renderAt('/plus');

        expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível carregar o Plus\./);
        replies.set('GET /', { status: 200, body: plus() });
        await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        await expectStatus(/Você está no plano grátis\.$/);
    });
});

describe('rota /plus (DEV-0303)', () => {
    function renderApp(...roles: Role[]) {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        return render(
            <QueryClientProvider client={queryClient}>
                <AuthProvider client={fakeAuthClient({ user: userWith(...roles) })}>
                    <MemoryRouter initialEntries={['/plus']}>
                        <App />
                    </MemoryRouter>
                </AuthProvider>
            </QueryClientProvider>,
        );
    }

    it('a conta de cliente chega à página do Plus', async () => {
        replies.set('GET /', { status: 200, body: plus() });
        renderApp('client', 'personal');

        expect(await screen.findByRole('heading', { name: 'FitHub Plus' })).toBeInTheDocument();
        await expectStatus(/Você está no plano grátis.$/);
    });

    it('sem o papel de cliente, a rota avisa e não lê o Plus', async () => {
        renderApp('admin');

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Esta página é só para quem usa o app do FitHub.',
        );
        expect(screen.queryByRole('heading', { name: 'FitHub Plus' })).not.toBeInTheDocument();
        expect(calls).not.toContain('GET /');
    });
});

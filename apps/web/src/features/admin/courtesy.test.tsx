import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { todayInSaoPaulo, twelveMonthsAfter } from './adminAccountsApi';

const ID = '0b7e6f4c-1111-4c3a-9a55-6b1f2d3e4a5b';
const CLIENT_DETAIL = `GET http://localhost:8082/admin/accounts/${ID}`;
const BILLING = `GET http://localhost:8081/admin/accounts/${ID}`;
const GRANT = `POST http://localhost:8082/admin/accounts/${ID}/plus-courtesy`;
const END = `POST http://localhost:8082/admin/accounts/${ID}/plus-courtesy/end`;

const ACTIVE = {
    until: '2027-01-31',
    reason: 'Compensação pela falha',
    grantedAt: '2026-11-23T12:00:00Z',
    active: true,
};

function detailWith(client: Record<string, unknown> | undefined) {
    return { id: ID, name: 'Helena Souza', ...(client ? { client } : {}), links: [] };
}

const FREE_CLIENT = { createdAt: '2026-10-01T12:00:00Z', plan: 'FREE' };

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply[]>;
let requests: { key: string; body?: string }[];

/** Cada chamada leva a próxima resposta da fila; a última se repete. */
function reply(key: string, ...queue: Reply[]) {
    replies.set(key, queue);
}

beforeEach(() => {
    // Só o relógio: hoje é 23/11/2026 em São Paulo.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T12:00:00Z'));
    replies = new Map();
    requests = [];
    reply(BILLING, { status: 200, body: { payments: [] } });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url}`;
            requests.push({ key, body: typeof init?.body === 'string' ? init.body : undefined });
            const queue = replies.get(key);
            if (!queue || queue.length === 0) return Promise.resolve(new Response(null, { status: 404 }));
            const next = queue.length > 1 ? queue.shift()! : queue[0]!;
            return Promise.resolve(
                new Response(JSON.stringify(next.body ?? {}), {
                    status: next.status,
                    headers: { 'Content-Type': 'application/json' },
                }),
            );
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

function renderDetail() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('client', 'admin') })}>
                <MemoryRouter initialEntries={[`/admin/usuarios/${ID}`]}>
                    <App />
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const courtesyCard = async () =>
    (await screen.findByText('Plus de cortesia', { selector: 'h3' })).closest('section') as HTMLElement;
const sent = (key: string) => requests.filter((request) => request.key === key);

describe('Plus de cortesia no detalhe da conta (DEV-0333)', () => {
    it('sem cortesia, concede de hoje a 12 meses com a data e o motivo no corpo e lê o detalhe de novo', async () => {
        reply(
            CLIENT_DETAIL,
            { status: 200, body: detailWith(FREE_CLIENT) },
            {
                status: 200,
                body: detailWith({
                    ...FREE_CLIENT,
                    plan: 'PLUS',
                    plusReason: 'COURTESY',
                    plusCourtesy: ACTIVE,
                }),
            },
        );
        reply(GRANT, { status: 200, body: ACTIVE });
        renderDetail();
        const card = await courtesyCard();
        const user = userEvent.setup();

        expect(card).toHaveTextContent('Nenhuma cortesia concedida.');
        expect(card).toHaveTextContent(
            'Não escreva dado de saúde no motivo. Ele fica na auditoria e o cliente o vê na exportação dos dados dele.',
        );
        const date = within(card).getByLabelText('Até (último dia)');
        expect(date).toHaveAttribute('min', '2026-11-23');
        expect(date).toHaveAttribute('max', '2027-11-23');
        expect(within(card).getByLabelText('Motivo da cortesia')).toHaveAttribute('maxLength', '200');
        // Sem cortesia valendo, não há o que encerrar.
        expect(within(card).queryByRole('button', { name: 'Encerrar a cortesia' })).not.toBeInTheDocument();

        fireEvent.change(date, { target: { value: '2027-01-31' } });
        await user.type(within(card).getByLabelText('Motivo da cortesia'), 'Compensação pela falha');
        await user.click(within(card).getByRole('button', { name: 'Conceder Plus de cortesia' }));

        expect(await within(card).findByRole('status')).toHaveTextContent(
            'Plus de cortesia concedido até 31/01/2027.',
        );
        expect(sent(GRANT).map((request) => JSON.parse(request.body ?? '{}') as unknown)).toEqual([
            { until: '2027-01-31', reason: 'Compensação pela falha' },
        ]);
        await waitFor(() => expect(sent(CLIENT_DETAIL)).toHaveLength(2));
        expect(await within(card).findByText('Vale até 31/01/2027, sem cobrança.')).toBeInTheDocument();
        const plan = (await screen.findByText('Plano e assinatura', { selector: 'h3' })).closest('section');
        expect(plan).toHaveTextContent('Cliente: Plus de cortesia');
    });

    it('com a cortesia valendo, mostra até quando e o motivo, e encerra com o motivo no corpo', async () => {
        reply(
            CLIENT_DETAIL,
            {
                status: 200,
                body: detailWith({
                    ...FREE_CLIENT,
                    plan: 'PLUS',
                    plusReason: 'COURTESY',
                    plusCourtesy: ACTIVE,
                }),
            },
            {
                status: 200,
                body: detailWith({
                    ...FREE_CLIENT,
                    plusCourtesy: {
                        ...ACTIVE,
                        active: false,
                        endedAt: '2026-11-23T12:00:00Z',
                        endReason: 'Pedido do cliente',
                    },
                }),
            },
        );
        reply(END, { status: 200, body: {} });
        renderDetail();
        const card = await courtesyCard();
        const user = userEvent.setup();

        expect(card).toHaveTextContent('Vale até 31/01/2027, sem cobrança.');
        expect(card).toHaveTextContent(
            'Concedida em 23/11/2026 até 31/01/2027. Motivo: Compensação pela falha',
        );
        expect(within(card).getByRole('button', { name: 'Trocar a cortesia' })).toBeInTheDocument();

        await user.type(within(card).getByLabelText('Motivo do encerramento'), 'Pedido do cliente');
        await user.click(within(card).getByRole('button', { name: 'Encerrar a cortesia' }));

        expect(await within(card).findByRole('status')).toHaveTextContent('Cortesia encerrada.');
        expect(sent(END).map((request) => JSON.parse(request.body ?? '{}') as unknown)).toEqual([
            { reason: 'Pedido do cliente' },
        ]);
        expect(await within(card).findByText('Encerrada em 23/11/2026.')).toBeInTheDocument();
        expect(card).toHaveTextContent('Motivo do encerramento: Pedido do cliente');
        expect(within(card).queryByRole('button', { name: 'Encerrar a cortesia' })).not.toBeInTheDocument();
    });

    it('sem data ou sem motivo, avisa no campo e não envia; o erro de campo da API aparece no campo', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: detailWith(FREE_CLIENT) });
        reply(GRANT, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [{ field: 'until', message: 'A data não pode ser passada.' }],
            },
        });
        renderDetail();
        const card = await courtesyCard();
        const user = userEvent.setup();

        await user.type(within(card).getByLabelText('Motivo da cortesia'), '   ');
        await user.click(within(card).getByRole('button', { name: 'Conceder Plus de cortesia' }));

        expect(within(card).getByText('Escolha até quando vale a cortesia.')).toBeInTheDocument();
        expect(within(card).getByText('Escreva o motivo.')).toBeInTheDocument();
        expect(within(card).getByLabelText('Até (último dia)')).toHaveAttribute('aria-invalid', 'true');
        expect(sent(GRANT)).toHaveLength(0);

        fireEvent.change(within(card).getByLabelText('Até (último dia)'), {
            target: { value: '2026-11-22' },
        });
        await user.type(within(card).getByLabelText('Motivo da cortesia'), 'Motivo');
        await user.click(within(card).getByRole('button', { name: 'Conceder Plus de cortesia' }));

        expect(await within(card).findByText('A data não pode ser passada.')).toBeInTheDocument();
        expect(within(card).queryByText('Escreva o motivo.')).not.toBeInTheDocument();
        expect(sent(GRANT)).toHaveLength(1);
    });

    it('o encerramento sem motivo não é enviado, e a recusa da API aparece como alerta', async () => {
        reply(CLIENT_DETAIL, {
            status: 200,
            body: detailWith({ ...FREE_CLIENT, plan: 'PLUS', plusReason: 'COURTESY', plusCourtesy: ACTIVE }),
        });
        reply(END, {
            status: 409,
            body: { detail: 'A conta não tem Plus de cortesia valendo.', reason: 'PLUS_COURTESY_NOT_ACTIVE' },
        });
        renderDetail();
        const card = await courtesyCard();
        const user = userEvent.setup();

        await user.click(within(card).getByRole('button', { name: 'Encerrar a cortesia' }));
        expect(within(card).getByText('Escreva o motivo.')).toBeInTheDocument();
        expect(sent(END)).toHaveLength(0);

        await user.type(within(card).getByLabelText('Motivo do encerramento'), 'Motivo');
        await user.click(within(card).getByRole('button', { name: 'Encerrar a cortesia' }));

        expect(
            await within(card).findByText('A conta não tem Plus de cortesia valendo.'),
        ).toBeInTheDocument();
    });

    it('a cortesia vencida diz quando terminou e não oferece encerrar', async () => {
        reply(CLIENT_DETAIL, {
            status: 200,
            body: detailWith({
                ...FREE_CLIENT,
                plusCourtesy: { ...ACTIVE, until: '2026-11-20', active: false },
            }),
        });
        renderDetail();
        const card = await courtesyCard();

        expect(card).toHaveTextContent('Terminou em 20/11/2026.');
        expect(within(card).getByRole('button', { name: 'Conceder Plus de cortesia' })).toBeInTheDocument();
        expect(within(card).queryByRole('button', { name: 'Encerrar a cortesia' })).not.toBeInTheDocument();
    });

    it('a conta sem o lado cliente não mostra a cortesia', async () => {
        reply(CLIENT_DETAIL, {
            status: 200,
            body: { ...detailWith(undefined), professional: { type: 'PERSONAL_TRAINER' } },
        });
        renderDetail();

        expect(await screen.findByRole('heading', { name: 'Helena Souza' })).toBeInTheDocument();
        await waitFor(() => expect(sent(BILLING)).toHaveLength(1));
        expect(screen.queryByText('Plus de cortesia', { selector: 'h3' })).not.toBeInTheDocument();
    });
});

describe('datas da cortesia', () => {
    it('hoje é o dia de São Paulo, e 12 meses depois de 29/02 é 28/02', () => {
        // 02h59 de 24/11 em UTC ainda é 23/11 em São Paulo.
        expect(todayInSaoPaulo(new Date('2026-11-24T02:59:00Z'))).toBe('2026-11-23');
        expect(twelveMonthsAfter('2026-11-23')).toBe('2027-11-23');
        expect(twelveMonthsAfter('2028-02-29')).toBe('2029-02-28');
    });
});

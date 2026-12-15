import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

const ID = '0b7e6f4c-2222-4c3a-9a55-6b1f2d3e4a5b';
const CLIENT_DETAIL = `GET http://localhost:8082/admin/accounts/${ID}`;
const BILLING = `GET http://localhost:8081/admin/accounts/${ID}`;
const STATE = `GET http://localhost:8081/admin/accounts/${ID}/block`;
const BLOCK = `POST http://localhost:8081/admin/accounts/${ID}/block`;
const UNBLOCK = `POST http://localhost:8081/admin/accounts/${ID}/unblock`;

const UNBLOCKED = { blocked: false, pending: false };
const BLOCKED = {
    blocked: true,
    reason: 'Fraude no pagamento',
    changedAt: '2026-11-23T12:00:00Z',
    pending: false,
};

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply[]>;
let requests: { key: string; body?: string }[];

/** Cada chamada leva a próxima resposta da fila; a última se repete. */
function reply(key: string, ...queue: Reply[]) {
    replies.set(key, queue);
}

beforeEach(() => {
    replies = new Map();
    requests = [];
    reply(CLIENT_DETAIL, { status: 200, body: { id: ID, name: 'Helena Souza', links: [] } });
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

const blockCard = async () =>
    (await screen.findByText('Bloqueio da conta', { selector: 'h3' })).closest('section') as HTMLElement;
const sent = (key: string) => requests.filter((request) => request.key === key);
const bodies = (key: string) => sent(key).map((request) => JSON.parse(request.body ?? '{}') as unknown);

describe('bloqueio da conta no detalhe (DEV-0334)', () => {
    it('bloqueia com o motivo no corpo, avisa e passa a oferecer o desbloqueio', async () => {
        reply(STATE, { status: 200, body: UNBLOCKED });
        reply(BLOCK, { status: 200, body: BLOCKED });
        renderDetail();
        const card = await blockCard();
        const user = userEvent.setup();

        expect(await within(card).findByText('A conta não está bloqueada.')).toBeInTheDocument();
        expect(card).toHaveTextContent(
            'Bloquear desativa o login e encerra as sessões abertas no app e na web; nenhum dado é apagado. Quem já está com o app ou a web aberta perde o acesso em até 5 minutos. Não escreva dado de saúde no motivo: ele fica na auditoria do admin.',
        );
        expect(within(card).getByLabelText('Motivo do bloqueio')).toHaveAttribute('maxLength', '200');

        await user.type(within(card).getByLabelText('Motivo do bloqueio'), 'Fraude no pagamento');
        await user.click(within(card).getByRole('button', { name: 'Bloquear a conta' }));

        expect(await within(card).findByRole('status')).toHaveTextContent(
            'Conta bloqueada. As sessões abertas foram encerradas.',
        );
        expect(bodies(BLOCK)).toEqual([{ reason: 'Fraude no pagamento' }]);
        expect(card).toHaveTextContent('Bloqueada desde 23/11/2026. Motivo: Fraude no pagamento');
        expect(within(card).getByLabelText('Motivo do desbloqueio')).toHaveValue('');
        expect(within(card).getByRole('button', { name: 'Desbloquear a conta' })).toBeInTheDocument();
    });

    it('desbloqueia com o motivo e mostra quando o login ainda vai voltar', async () => {
        reply(STATE, { status: 200, body: BLOCKED });
        reply(UNBLOCK, {
            status: 200,
            body: { blocked: false, changedAt: '2026-11-24T12:00:00Z', pending: true },
        });
        renderDetail();
        const card = await blockCard();
        const user = userEvent.setup();

        expect(
            await within(card).findByText('Bloqueada desde 23/11/2026. Motivo: Fraude no pagamento'),
        ).toBeVisible();
        await user.type(within(card).getByLabelText('Motivo do desbloqueio'), 'Pagamento conferido');
        await user.click(within(card).getByRole('button', { name: 'Desbloquear a conta' }));

        expect(await within(card).findByRole('status')).toHaveTextContent('Conta desbloqueada.');
        expect(bodies(UNBLOCK)).toEqual([{ reason: 'Pagamento conferido' }]);
        expect(card).toHaveTextContent(
            'Desbloqueada. O login volta assim que o serviço de login responder; o FitHub tenta de novo sozinho.',
        );
        expect(within(card).getByRole('button', { name: 'Bloquear a conta' })).toBeInTheDocument();
    });

    it('sem motivo não envia, e o erro do campo vindo da API aparece no campo', async () => {
        reply(STATE, { status: 200, body: UNBLOCKED });
        reply(BLOCK, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [{ field: 'reason', message: 'O motivo tem até 200 caracteres.' }],
            },
        });
        renderDetail();
        const card = await blockCard();
        const user = userEvent.setup();

        await user.type(await within(card).findByLabelText('Motivo do bloqueio'), '   ');
        await user.click(within(card).getByRole('button', { name: 'Bloquear a conta' }));
        expect(within(card).getByText('Escreva o motivo.')).toBeInTheDocument();
        expect(within(card).getByLabelText('Motivo do bloqueio')).toHaveAttribute('aria-invalid', 'true');
        expect(sent(BLOCK)).toHaveLength(0);

        await user.type(within(card).getByLabelText('Motivo do bloqueio'), 'Motivo');
        await user.click(within(card).getByRole('button', { name: 'Bloquear a conta' }));
        expect(await within(card).findByText('O motivo tem até 200 caracteres.')).toBeInTheDocument();
        expect(within(card).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('a recusa da API (autobloqueio, conta administrativa, login fora do ar) aparece com a mensagem dela', async () => {
        reply(STATE, { status: 200, body: UNBLOCKED });
        reply(
            BLOCK,
            {
                status: 403,
                body: { detail: 'Você não pode bloquear a própria conta.', reason: 'SELF_BLOCK' },
            },
            {
                status: 503,
                body: { detail: 'O serviço de login não respondeu. Tente de novo em instantes.' },
            },
        );
        renderDetail();
        const card = await blockCard();
        const user = userEvent.setup();

        await user.type(await within(card).findByLabelText('Motivo do bloqueio'), 'Teste');
        await user.click(within(card).getByRole('button', { name: 'Bloquear a conta' }));
        expect(await within(card).findByRole('alert')).toHaveTextContent(
            'Você não pode bloquear a própria conta.',
        );

        await user.click(within(card).getByRole('button', { name: 'Bloquear a conta' }));
        await waitFor(() =>
            expect(within(card).getByRole('alert')).toHaveTextContent(
                'O serviço de login não respondeu. Tente de novo em instantes.',
            ),
        );
        // Nada mudou: a conta continua desbloqueada.
        expect(card).toHaveTextContent('A conta não está bloqueada.');
    });

    it('a falha ao ler o bloqueio não esconde o resto do detalhe', async () => {
        reply(STATE, { status: 500, body: { detail: 'Erro interno.' } });
        renderDetail();
        const card = await blockCard();

        expect(await within(card).findByRole('alert')).toHaveTextContent('Bloqueio:');
        expect(within(card).queryByRole('button', { name: 'Bloquear a conta' })).not.toBeInTheDocument();
        expect(await screen.findByText('Vínculos', { selector: 'h3' })).toBeInTheDocument();
    });
});

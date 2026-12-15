import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

const ID = '0b7e6f4c-2222-4c3a-9a55-6b1f2d3e4a5b';
const INVITATION = '0193a1b2-3333-7c3a-9a55-6b1f2d3e4a5b';
const CLIENT_DETAIL = `GET http://localhost:8082/admin/accounts/${ID}`;
const BILLING = `GET http://localhost:8081/admin/accounts/${ID}`;
const RESEND = `POST http://localhost:8082/admin/accounts/${ID}/invitations/${INVITATION}/resend`;

const PENDING = {
    id: INVITATION,
    email: 'convidada@exemplo.com',
    createdAt: '2026-11-17T12:00:00Z',
    expiresAt: '2026-11-24T12:00:00Z',
};

function professionalDetail(type: string, pendingInvitations: unknown[]) {
    return {
        id: ID,
        name: 'Paula Personal',
        professional: { type, registeredAt: '2026-09-01T12:00:00Z', pendingInvitations },
        links: [],
    };
}

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply[]>;
let requests: { key: string; body?: string }[];

/** Cada chamada leva a próxima resposta da fila; a última se repete. */
function reply(key: string, ...queue: Reply[]) {
    replies.set(key, queue);
}

beforeEach(() => {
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

const invitationsCard = async () =>
    (await screen.findByText('Convites pendentes', { selector: 'h3' })).closest('section') as HTMLElement;
const sent = (key: string) => requests.filter((request) => request.key === key);

describe('Convites pendentes no detalhe da conta (DEV-0364)', () => {
    it('lista o e-mail do aluno convidado, a criação e a validade de cada convite pendente', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) });
        renderDetail();
        const card = await invitationsCard();

        const table = within(card).getByRole('table', { name: 'Convites pendentes' });
        expect(within(table).getByRole('columnheader', { name: 'E-mail do aluno' })).toBeInTheDocument();
        const row = within(table).getByRole('row', { name: /convidada@exemplo\.com/ });
        expect(row).toHaveTextContent('convidada@exemplo.com17/11/202624/11/2026');
        expect(card).toHaveTextContent(
            'Reenviar gera um link e um código novos, que valem por 7 dias, e o link anterior deixa de valer. O motivo fica na auditoria: não escreva dado de saúde.',
        );
    });

    it('para a nutricionista, a coluna fala do paciente; sem convite pendente, diz que não há', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('NUTRITIONIST', [PENDING]) });
        const { unmount } = renderDetail();
        const card = await invitationsCard();
        expect(within(card).getByRole('columnheader', { name: 'E-mail do paciente' })).toBeInTheDocument();
        unmount();

        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('NUTRITIONIST', []) });
        renderDetail();
        const empty = await invitationsCard();
        expect(empty).toHaveTextContent('Nenhum convite por e-mail pendente.');
        expect(within(empty).queryByRole('table')).not.toBeInTheDocument();
    });

    it('reenvia com o motivo no corpo, avisa a validade nova e lê o detalhe de novo', async () => {
        reply(
            CLIENT_DETAIL,
            { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) },
            {
                status: 200,
                body: professionalDetail('PERSONAL_TRAINER', [
                    { ...PENDING, expiresAt: '2026-11-30T12:00:00Z' },
                ]),
            },
        );
        reply(RESEND, {
            status: 200,
            body: { invitation: { ...PENDING, expiresAt: '2026-11-30T12:00:00Z' }, emailSent: true },
        });
        renderDetail();
        const card = await invitationsCard();
        const user = userEvent.setup();

        await user.click(
            within(card).getByRole('button', { name: 'Reenviar o convite para convidada@exemplo.com' }),
        );
        const form = within(card).getByRole('form', { name: 'Reenviar o convite' });
        expect(form).toHaveTextContent('Reenviar o convite para convidada@exemplo.com.');
        expect(within(form).getByLabelText('Motivo do reenvio')).toHaveAttribute('maxLength', '200');
        await user.type(within(form).getByLabelText('Motivo do reenvio'), 'O aluno não recebeu');
        await user.click(within(form).getByRole('button', { name: 'Reenviar o convite' }));

        expect(await within(card).findByRole('status')).toHaveTextContent(
            'Convite reenviado para convidada@exemplo.com. O link novo vale até 30/11/2026.',
        );
        expect(sent(RESEND).map((request) => JSON.parse(request.body ?? '{}') as unknown)).toEqual([
            { reason: 'O aluno não recebeu' },
        ]);
        await waitFor(() => expect(sent(CLIENT_DETAIL)).toHaveLength(2));
        expect(await within(card).findByText('30/11/2026')).toBeInTheDocument();
        expect(within(card).queryByRole('form', { name: 'Reenviar o convite' })).not.toBeInTheDocument();
    });

    it('sem motivo, ou só com espaços, avisa no campo e não envia; o erro de campo da API aparece no campo', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) });
        reply(RESEND, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [{ field: 'reason', message: 'O motivo tem no máximo 200 caracteres.' }],
            },
        });
        renderDetail();
        const card = await invitationsCard();
        const user = userEvent.setup();

        await user.click(
            within(card).getByRole('button', { name: 'Reenviar o convite para convidada@exemplo.com' }),
        );
        const form = within(card).getByRole('form', { name: 'Reenviar o convite' });
        await user.click(within(form).getByRole('button', { name: 'Reenviar o convite' }));
        expect(within(form).getByText('Escreva o motivo.')).toBeInTheDocument();
        await user.type(within(form).getByLabelText('Motivo do reenvio'), '   ');
        await user.click(within(form).getByRole('button', { name: 'Reenviar o convite' }));
        expect(within(form).getByLabelText('Motivo do reenvio')).toHaveAttribute('aria-invalid', 'true');
        expect(sent(RESEND)).toHaveLength(0);

        await user.type(within(form).getByLabelText('Motivo do reenvio'), 'Motivo');
        await user.click(within(form).getByRole('button', { name: 'Reenviar o convite' }));

        expect(await within(form).findByText('O motivo tem no máximo 200 caracteres.')).toBeInTheDocument();
        expect(sent(RESEND)).toHaveLength(1);
    });

    it('o envio em dobro sai uma vez só', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) });
        reply(RESEND, { status: 200, body: { invitation: PENDING, emailSent: true } });
        renderDetail();
        const card = await invitationsCard();
        const user = userEvent.setup();

        await user.click(
            within(card).getByRole('button', { name: 'Reenviar o convite para convidada@exemplo.com' }),
        );
        const form = within(card).getByRole('form', { name: 'Reenviar o convite' });
        await user.type(within(form).getByLabelText('Motivo do reenvio'), 'Motivo');
        fireEvent.submit(form);
        fireEvent.submit(form);

        expect(await within(card).findByRole('status')).toBeInTheDocument();
        expect(sent(RESEND)).toHaveLength(1);
    });

    it('quando o e-mail não sai, avisa que o link anterior já não vale', async () => {
        reply(CLIENT_DETAIL, { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) });
        reply(RESEND, { status: 200, body: { invitation: PENDING, emailSent: false } });
        renderDetail();
        const card = await invitationsCard();
        const user = userEvent.setup();

        await user.click(
            within(card).getByRole('button', { name: 'Reenviar o convite para convidada@exemplo.com' }),
        );
        await user.type(within(card).getByLabelText('Motivo do reenvio'), 'Motivo');
        await user.click(within(card).getByRole('button', { name: 'Reenviar o convite' }));

        expect(
            await within(card).findByText(
                'O link do convite para convidada@exemplo.com foi trocado, mas o e-mail não saiu. O link anterior já não vale: reenvie de novo mais tarde.',
            ),
        ).toBeInTheDocument();
        expect(within(card).queryByRole('status')).not.toBeInTheDocument();
    });

    it('o convite que deixou de estar pendente mostra o aviso da API e a lista é lida de novo', async () => {
        reply(
            CLIENT_DETAIL,
            { status: 200, body: professionalDetail('PERSONAL_TRAINER', [PENDING]) },
            { status: 200, body: professionalDetail('PERSONAL_TRAINER', []) },
        );
        reply(RESEND, {
            status: 409,
            body: {
                detail: 'Este convite não está mais pendente: foi aceito, venceu ou foi cancelado.',
                reason: 'INVITATION_NOT_PENDING',
            },
        });
        renderDetail();
        const card = await invitationsCard();
        const user = userEvent.setup();

        await user.click(
            within(card).getByRole('button', { name: 'Reenviar o convite para convidada@exemplo.com' }),
        );
        await user.type(within(card).getByLabelText('Motivo do reenvio'), 'Motivo');
        await user.click(within(card).getByRole('button', { name: 'Reenviar o convite' }));

        expect(
            await within(card).findByText(
                'Este convite não está mais pendente: foi aceito, venceu ou foi cancelado.',
            ),
        ).toBeInTheDocument();
        await waitFor(() => expect(sent(CLIENT_DETAIL)).toHaveLength(2));
        expect(await within(card).findByText('Nenhum convite por e-mail pendente.')).toBeInTheDocument();
    });

    it('a conta só de cliente não mostra os convites', async () => {
        reply(CLIENT_DETAIL, {
            status: 200,
            body: {
                id: ID,
                name: 'Helena Souza',
                client: { createdAt: '2026-10-01T12:00:00Z', plan: 'FREE' },
                links: [],
            },
        });
        renderDetail();

        expect(await screen.findByRole('heading', { name: 'Helena Souza' })).toBeInTheDocument();
        await waitFor(() => expect(sent(BILLING)).toHaveLength(1));
        expect(screen.queryByText('Convites pendentes', { selector: 'h3' })).not.toBeInTheDocument();
    });
});

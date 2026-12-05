import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import type { Role } from '@/features/auth/authClient';

// O onboarding tem os testes dele; aqui só importa ser levado até ele.
vi.mock('@/features/onboarding/OnboardingPage', () => ({ OnboardingPage: () => <h2>Onboarding</h2> }));

const API = 'http://localhost:8081';
const QUEUE = `GET ${API}/admin/professionals?situation=DECLARED`;
const REVIEW = (id: string) => `POST ${API}/admin/professionals/${id}/registration`;

const PAULA = {
    id: 'p-1',
    name: 'Paula Souza',
    type: 'PERSONAL',
    registration: {
        council: 'CREF',
        number: '012345',
        category: 'G',
        state: 'SP',
        display: 'CREF 012345-G/SP',
    },
    situation: 'DECLARED',
    createdAt: '2026-11-30T12:00:00Z',
};
const MARINA = {
    id: 'p-2',
    name: 'Marina Costa',
    type: 'NUTRITIONIST',
    registration: { council: 'CRN', number: '54321', state: 'SP', display: 'CRN-3 54321' },
    situation: 'DECLARED',
    createdAt: '2026-12-01T12:00:00Z',
};

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply[]>;
let requests: { key: string; body?: unknown }[];

beforeEach(() => {
    replies = new Map();
    requests = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url}`;
            requests.push({
                key,
                body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
            });
            // Cada rota responde em ordem; a última resposta se repete.
            const queue = replies.get(key) ?? [];
            const reply = queue.length > 1 ? queue.shift() : queue[0];
            if (!reply) return Promise.resolve(new Response(null, { status: 404 }));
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

function renderAt(path: string, ...roles: Role[]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith(...roles) })}>
                <MemoryRouter initialEntries={[path]}>
                    <App />
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const sent = (key: string) => requests.filter((request) => request.key === key);

describe('admin confere os registros (DEV-0269)', () => {
    it('mostra a fila com nome, tipo, conselho e número, cadastro e a consulta pública do conselho', async () => {
        replies.set(QUEUE, [{ status: 200, body: [PAULA, MARINA] }]);
        renderAt('/admin/registros', 'admin');

        const table = await screen.findByRole('table', { name: 'Registros a conferir' });
        expect(screen.getByRole('heading', { name: 'Registros a conferir' })).toBeInTheDocument();
        expect(screen.getByText('2 na fila · mais antigo primeiro')).toBeInTheDocument();
        const rows = within(table).getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('Paula SouzaPersonalCREF 012345-G/SP30/11/2026');
        expect(rows[1]).toHaveTextContent('Marina CostaNutricionistaCRN-3 5432101/12/2026');

        const cref = within(rows[0]!).getByRole('link', { name: /Abrir consulta do CREF/ });
        expect(cref).toHaveAttribute('href', 'https://www.confef.org.br/registrados/');
        expect(cref).toHaveAttribute('target', '_blank');
        expect(cref).toHaveAttribute('rel', 'noopener noreferrer');
        expect(cref).toHaveAccessibleName('Abrir consulta do CREF de Paula Souza (abre em nova aba)');
        expect(within(rows[1]!).getByRole('link', { name: /Abrir consulta do CRN/ })).toHaveAttribute(
            'href',
            'https://cnn.cfn.org.br/application/index/consulta-nacional',
        );
    });

    it('"Confere" grava VERIFIED, a fila se atualiza e a pessoa sai dela', async () => {
        const user = userEvent.setup();
        replies.set(QUEUE, [
            { status: 200, body: [PAULA, MARINA] },
            { status: 200, body: [MARINA] },
        ]);
        replies.set(REVIEW('p-1'), [{ status: 200, body: { ...PAULA, situation: 'VERIFIED' } }]);
        renderAt('/admin/registros', 'admin');

        await user.click(await screen.findByRole('button', { name: 'Confere: Paula Souza' }));

        await waitFor(() => expect(sent(REVIEW('p-1'))).toHaveLength(1));
        expect(sent(REVIEW('p-1'))[0]?.body).toEqual({ situation: 'VERIFIED' });
        expect(await screen.findByRole('status')).toHaveTextContent('Paula Souza: registro conferido.');
        await waitFor(() => expect(screen.queryByText('Paula Souza')).not.toBeInTheDocument());
        expect(sent(QUEUE)).toHaveLength(2);
        expect(screen.getByText('1 na fila · mais antigo primeiro')).toBeInTheDocument();
    });

    it('"Não confere" grava REJECTED e, com a fila vazia, diz que não há registro a conferir', async () => {
        const user = userEvent.setup();
        replies.set(QUEUE, [
            { status: 200, body: [MARINA] },
            { status: 200, body: [] },
        ]);
        replies.set(REVIEW('p-2'), [{ status: 200, body: { ...MARINA, situation: 'REJECTED' } }]);
        renderAt('/admin/registros', 'admin');

        await user.click(await screen.findByRole('button', { name: 'Não confere: Marina Costa' }));

        await waitFor(() => expect(sent(REVIEW('p-2'))[0]?.body).toEqual({ situation: 'REJECTED' }));
        expect(await screen.findByText('Nenhum registro a conferir.')).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('Marina Costa: registro não confere.');
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('enquanto grava, os botões ficam desligados para não mandar duas vezes', async () => {
        const user = userEvent.setup();
        replies.set(QUEUE, [{ status: 200, body: [PAULA, MARINA] }]);
        let release: (value: Response) => void = () => undefined;
        const fetchMock = vi.mocked(fetch);
        const original = fetchMock.getMockImplementation()!;
        fetchMock.mockImplementation((input, init) =>
            init?.method === 'POST'
                ? new Promise<Response>((resolve) => {
                      release = resolve;
                  })
                : original(input, init),
        );
        renderAt('/admin/registros', 'admin');

        await user.click(await screen.findByRole('button', { name: 'Confere: Paula Souza' }));
        expect(screen.getByRole('button', { name: 'Não confere: Paula Souza' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Confere: Marina Costa' })).toBeDisabled();
        release(
            new Response(JSON.stringify(PAULA), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            }),
        );
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Confere: Marina Costa' })).toBeEnabled(),
        );
    });

    it('a fila sai do cadastro mais antigo para o mais novo, mesmo se a API mandar em outra ordem', async () => {
        replies.set(QUEUE, [{ status: 200, body: [MARINA, PAULA] }]);
        renderAt('/admin/registros', 'admin');

        const table = await screen.findByRole('table', { name: 'Registros a conferir' });
        const rows = within(table).getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('Paula Souza');
        expect(rows[1]).toHaveTextContent('Marina Costa');
    });

    it('se o resultado não grava, o erro da API aparece e não fica aviso de sucesso', async () => {
        const user = userEvent.setup();
        replies.set(QUEUE, [{ status: 200, body: [PAULA] }]);
        replies.set(REVIEW('p-1'), [{ status: 409, body: { detail: 'Esse registro já foi conferido.' } }]);
        renderAt('/admin/registros', 'admin');

        await user.click(await screen.findByRole('button', { name: 'Confere: Paula Souza' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Esse registro já foi conferido.');
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(screen.getByText('Paula Souza')).toBeInTheDocument();
    });

    it('sem id não há botão, e o id vai codificado no endereço', async () => {
        const user = userEvent.setup();
        const odd = { ...PAULA, id: 'p/3', name: 'Rafael Nunes' };
        replies.set(QUEUE, [{ status: 200, body: [{ ...MARINA, id: undefined }, odd] }]);
        replies.set(`POST ${API}/admin/professionals/p%2F3/registration`, [{ status: 200, body: odd }]);
        renderAt('/admin/registros', 'admin');

        await user.click(await screen.findByRole('button', { name: 'Confere: Rafael Nunes' }));
        expect(screen.queryByRole('button', { name: 'Confere: Marina Costa' })).not.toBeInTheDocument();
        await waitFor(() =>
            expect(sent(`POST ${API}/admin/professionals/p%2F3/registration`)).toHaveLength(1),
        );
    });

    it('o erro da API aparece na tela', async () => {
        replies.set(QUEUE, [{ status: 403, body: { detail: 'Só o admin confere os registros.' } }]);
        renderAt('/admin/registros', 'admin');

        expect(await screen.findByRole('alert')).toHaveTextContent('Só o admin confere os registros.');
    });

    it.each([[['personal']], [['nutritionist']], [['client']]] as const)(
        'sem o papel admin (%j), a rota nega o acesso e não lê a fila',
        async (roles) => {
            renderAt('/admin/registros', ...roles);

            expect(await screen.findByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument();
            expect(sent(QUEUE)).toHaveLength(0);
            expect(screen.queryByRole('link', { name: 'Registros a conferir' })).not.toBeInTheDocument();
        },
    );

    it('o admin tem o link no cabeçalho e, se também é profissional, no menu da área', async () => {
        replies.set(QUEUE, [{ status: 200, body: [] }]);
        const { unmount } = renderAt('/admin/registros', 'admin');
        expect(await screen.findByRole('link', { name: 'Registros a conferir' })).toHaveAttribute(
            'href',
            '/admin/registros',
        );
        unmount();

        // O profissional sem o papel admin não vê o link no menu.
        const professional = renderAt('/app/convites', 'personal');
        expect(
            within(await screen.findByRole('complementary'))
                .getAllByRole('link')
                .map((link) => link.textContent),
        ).not.toContain('Registros a conferir');
        professional.unmount();

        renderAt('/app/convites', 'personal', 'admin');
        const sidebar = await screen.findByRole('complementary');
        expect(within(sidebar).getByRole('link', { name: 'Registros a conferir' })).toHaveAttribute(
            'href',
            '/admin/registros',
        );
    });

    it('na entrada, quem é só admin vai para a fila; o admin que é profissional vai para a área', async () => {
        replies.set(QUEUE, [{ status: 200, body: [] }]);
        const { unmount } = renderAt('/', 'admin');
        expect(await screen.findByText('Nenhum registro a conferir.')).toBeInTheDocument();
        unmount();

        renderAt('/', 'nutritionist', 'admin');
        expect(await screen.findByText('Área do profissional')).toBeInTheDocument();
    });
});

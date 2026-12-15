import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

const ID = '0b7e6f4c-1111-4c3a-9a55-6b1f2d3e4a5b';
const PERSONAL = '5c2d8e9f-2222-4b1a-8c33-7d4e5f6a7b8c';
const NUTRI = '9a8b7c6d-3333-4e5f-a1b2-c3d4e5f6a7b8';
const SEARCH = 'POST http://localhost:8082/admin/accounts/search';
const CLIENT_DETAIL = `GET http://localhost:8082/admin/accounts/${ID}`;
const BILLING = `GET http://localhost:8081/admin/accounts/${ID}`;
const LIST = 'POST http://localhost:8082/admin/accounts/list';
const BILLING_LIST = 'POST http://localhost:8081/admin/accounts/billing';
const EMPTY_LIST = { accounts: [], page: 0, pageSize: 50, hasNext: false };

const DETAIL = {
    id: ID,
    name: 'Helena Souza',
    email: 'helena@teste.fithub',
    client: {
        createdAt: '2026-10-01T12:00:00Z',
        lastAccessOn: '2026-11-20',
        plan: 'PLUS',
        plusReason: 'LINKED',
    },
    professional: { type: 'NUTRITIONIST', registeredAt: '2026-09-01T12:00:00Z' },
    links: [
        {
            id: 'l1',
            side: 'CLIENT',
            otherPartyId: PERSONAL,
            otherPartyName: 'Paulo Lima',
            professionalType: 'PERSONAL_TRAINER',
            startedAt: '2026-10-02T12:00:00Z',
            followUpUntil: '2026-12-31',
            state: 'ACTIVE',
        },
        {
            id: 'l2',
            side: 'PROFESSIONAL',
            otherPartyId: NUTRI,
            otherPartyName: 'Joana Reis',
            professionalType: 'NUTRITIONIST',
            startedAt: '2026-08-02T12:00:00Z',
            followUpUntil: '2026-10-31',
            state: 'ENDED',
            endedAt: '2026-09-01T12:00:00Z',
        },
    ],
};

const BILLING_BODY = {
    professional: {
        type: 'NUTRITIONIST',
        registration: 'VERIFIED',
        createdAt: '2026-09-01T12:00:00Z',
        plan: 'PROFESSIONAL',
        status: 'ACTIVE',
        paidUntil: '2026-12-20T12:00:00Z',
        billingPlan: 'PROFESSIONAL',
    },
    plus: { active: true, paidUntil: '2027-01-10T12:00:00Z', renewingCycle: 'YEARLY' },
    payments: [
        {
            product: 'PROFESSIONAL_PLAN',
            value: 49.9,
            dueDate: '2026-11-05',
            confirmedAt: '2026-11-05T02:00:00Z',
            status: 'REFUNDED',
        },
        {
            product: 'PLUS',
            value: 149.9,
            dueDate: '2026-01-10',
            confirmedAt: '2026-01-10T15:00:00Z',
            status: 'CONFIRMED',
        },
    ],
};

type Reply = { status: number; body?: unknown } | 'pending';
let replies: Map<string, Reply>;
let requests: { key: string; body?: string }[];

beforeEach(() => {
    replies = new Map();
    requests = [];
    // A tela "Usuários" abre com a lista (DEV-0354); os testes da busca a deixam vazia.
    replies.set(LIST, { status: 200, body: EMPTY_LIST });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url}`;
            requests.push({ key, body: typeof init?.body === 'string' ? init.body : undefined });
            const reply = replies.get(key);
            if (reply === 'pending') return new Promise<Response>(() => {});
            if (!reply) return Promise.resolve(new Response(null, { status: 404 }));
            return Promise.resolve(
                new Response(JSON.stringify(reply.body ?? {}), {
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
            <AuthProvider client={fakeAuthClient({ user: userWith('client', 'admin') })}>
                <MemoryRouter initialEntries={[path]}>
                    <App />
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

async function searchFor(term: string) {
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'E-mail ou nome' }), term);
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    return user;
}

const card = (title: string) => screen.getByText(title, { selector: 'h3' }).closest('section') as HTMLElement;

describe('busca de usuários no admin (DEV-0330)', () => {
    it('pelo menu, o admin abre "Usuários", busca com o termo no corpo do POST e abre o detalhe da conta', async () => {
        const user = userEvent.setup();
        replies.set(SEARCH, {
            status: 200,
            body: [
                {
                    id: ID,
                    name: 'Helena Souza',
                    email: 'helena@teste.fithub',
                    client: true,
                    professionalType: 'NUTRITIONIST',
                },
                { id: PERSONAL, name: 'Paulo Lima', client: false, professionalType: 'PERSONAL_TRAINER' },
            ],
        });
        replies.set(CLIENT_DETAIL, { status: 200, body: DETAIL });
        replies.set(BILLING, { status: 200, body: BILLING_BODY });
        renderAt('/admin');

        await user.click(await screen.findByRole('link', { name: 'Usuários' }));
        expect(await screen.findByRole('heading', { name: 'Usuários' })).toBeInTheDocument();
        expect(screen.queryByText('Nenhuma conta encontrada.')).not.toBeInTheDocument();
        // Nada sai antes do "Buscar": a busca não roda a cada tecla.
        await user.type(screen.getByRole('textbox', { name: 'E-mail ou nome' }), 'Helena@Teste.fithub');
        expect(requests.filter((request) => request.key === SEARCH)).toHaveLength(0);
        await user.click(screen.getByRole('button', { name: 'Buscar' }));

        const table = await screen.findByRole('table', { name: 'Contas encontradas' });
        const rows = within(table).getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('Helena Souzahelena@teste.fithubCliente e NutricionistaVer conta');
        expect(rows[1]).toHaveTextContent('Paulo Lima—PersonalVer conta');
        expect(screen.queryByText(/Mostrando as 20 primeiras/)).not.toBeInTheDocument();
        const search = requests.filter((request) => request.key === SEARCH);
        expect(search).toEqual([{ key: SEARCH, body: JSON.stringify({ query: 'Helena@Teste.fithub' }) }]);

        await user.click(screen.getByRole('link', { name: 'Ver conta de Helena Souza' }));
        expect(await screen.findByRole('heading', { name: 'Helena Souza' })).toBeInTheDocument();
        const menu = screen.getByRole('navigation', { name: 'Administração' });
        expect(within(menu).getByRole('link', { name: 'Usuários' })).toHaveClass('bg-accent');
    });

    it('sem resultado, diz que nenhuma conta foi encontrada', async () => {
        replies.set(SEARCH, { status: 200, body: [] });
        renderAt('/admin/usuarios');

        await searchFor('ninguém');

        expect(await screen.findByText('Nenhuma conta encontrada.')).toBeInTheDocument();
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });

    it('enquanto busca, mostra o carregando e trava o botão', async () => {
        replies.set(SEARCH, 'pending');
        renderAt('/admin/usuarios');

        await searchFor('helena');

        expect(await screen.findByText('Buscando…')).toHaveAttribute('role', 'status');
        expect(screen.getByRole('button', { name: 'Buscar' })).toBeDisabled();
    });

    it('o termo recusado mostra a mensagem do campo, e a falha do serviço, a mensagem dele', async () => {
        replies.set(SEARCH, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [
                    { field: 'query', message: 'Digite o e-mail completo ou pelo menos 2 letras do nome.' },
                ],
            },
        });
        renderAt('/admin/usuarios');

        const user = await searchFor('a');

        expect(
            await screen.findByText('Digite o e-mail completo ou pelo menos 2 letras do nome.'),
        ).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'E-mail ou nome' })).toHaveAttribute(
            'aria-invalid',
            'true',
        );

        replies.set(SEARCH, { status: 503, body: { detail: 'Serviço indisponível.' } });
        await user.click(screen.getByRole('button', { name: 'Buscar' }));
        expect(await screen.findByText('Serviço indisponível.')).toBeInTheDocument();
        expect(screen.getByRole('textbox', { name: 'E-mail ou nome' })).not.toHaveAttribute('aria-invalid');
    });

    it('com 20 contas, avisa que são as 20 primeiras', async () => {
        replies.set(SEARCH, {
            status: 200,
            body: Array.from({ length: 20 }, (_, index) => ({
                id: `id-${index}`,
                name: `Ana ${index}`,
                client: true,
            })),
        });
        renderAt('/admin/usuarios');

        await searchFor('ana');

        expect(
            await screen.findByText('Mostrando as 20 primeiras. Refine a busca para achar outra conta.'),
        ).toBeInTheDocument();
    });
});

describe('detalhe da conta no admin (DEV-0330)', () => {
    it('junta os dois serviços: papéis, desde quando, último acesso, plano, pagamentos e vínculos', async () => {
        replies.set(CLIENT_DETAIL, { status: 200, body: DETAIL });
        replies.set(BILLING, { status: 200, body: BILLING_BODY });
        renderAt(`/admin/usuarios/${ID}`);

        expect(await screen.findByRole('heading', { name: 'Helena Souza' })).toBeInTheDocument();
        expect(screen.getByText('helena@teste.fithub')).toBeInTheDocument();
        const account = card('Conta');
        expect(account).toHaveTextContent('Papéis: Cliente e Nutricionista');
        expect(account).toHaveTextContent('Cliente desde 01/10/2026');
        expect(account).toHaveTextContent('Profissional desde 01/09/2026');
        expect(account).toHaveTextContent('Último acesso como cliente: 20/11/2026');
        expect(account).toHaveTextContent('Último acesso como profissional: nenhum registrado');

        const plan = await screen.findByText('Plano e assinatura', { selector: 'h3' });
        const planCard = plan.closest('section') as HTMLElement;
        expect(planCard).toHaveTextContent('Profissional: Profissional, pago até 20/12/2026');
        expect(planCard).toHaveTextContent('Assinatura no Asaas: renova no Profissional');
        expect(planCard).toHaveTextContent('Registro no conselho: conferido');
        expect(planCard).toHaveTextContent('Cliente: Plus pelo vínculo com o profissional');
        expect(planCard).toHaveTextContent('Plus pago: vale até 10/01/2027, renova no ciclo anual');

        const payments = within(screen.getByRole('table', { name: 'Últimos pagamentos' })).getAllByRole(
            'row',
        );
        expect(payments[1]).toHaveTextContent(/^04\/11\/2026Plano do profissionalR\$\s49,90Estornado$/);
        expect(payments[2]).toHaveTextContent(/^10\/01\/2026PlusR\$\s149,90Confirmado$/);

        const links = within(screen.getByRole('table', { name: 'Vínculos' })).getAllByRole('row');
        expect(links[1]).toHaveTextContent('Paulo LimaCliente (Personal)02/10/202631/12/2026Ativo');
        expect(links[2]).toHaveTextContent(
            'Joana ReisNutricionista02/08/202631/10/2026Encerrado em 01/09/2026',
        );
        expect(within(links[1]!).getByRole('link', { name: 'Paulo Lima' })).toHaveAttribute(
            'href',
            `/admin/usuarios/${PERSONAL}`,
        );
        // Lê só o /admin/accounts/{id} de cada serviço e o bloqueio da conta (DEV-0334), que não é auditado.
        expect([...new Set(requests.map((request) => request.key))].sort()).toEqual([
            BILLING,
            `${BILLING}/block`,
            CLIENT_DETAIL,
        ]);
    });

    it('sem pagamentos nem vínculos, diz que não há; o grátis e o Início aparecem como tal', async () => {
        replies.set(CLIENT_DETAIL, {
            status: 200,
            body: {
                id: ID,
                name: 'Lia',
                client: { createdAt: '2026-10-01T12:00:00Z', plan: 'FREE' },
                links: [],
            },
        });
        replies.set(BILLING, {
            status: 200,
            body: {
                // O período pago já passou: vale o Início, sem "pago até".
                professional: {
                    type: 'PERSONAL',
                    registration: 'DECLARED',
                    plan: 'START',
                    status: 'FREE',
                    paidUntil: '2026-10-01T12:00:00Z',
                },
                plus: { active: false, paidUntil: '2026-10-01T12:00:00Z' },
                payments: [],
            },
        });
        renderAt(`/admin/usuarios/${ID}`);

        expect(await screen.findByText('Nenhum pagamento confirmado.')).toBeInTheDocument();
        expect(screen.getByText('Nenhum vínculo.')).toBeInTheDocument();
        expect(card('Conta')).toHaveTextContent('Último acesso como cliente: nenhum registrado');
        const planCard = card('Plano e assinatura');
        expect(planCard).toHaveTextContent('Profissional: Início (grátis)Assinatura');
        expect(planCard).toHaveTextContent('Assinatura no Asaas: nenhuma ativa');
        expect(planCard).toHaveTextContent('Cliente: Grátis');
        expect(planCard).toHaveTextContent('Plus pago: não vale agora, sem renovação');
    });

    it('enquanto carrega, mostra o carregando', async () => {
        replies.set(CLIENT_DETAIL, 'pending');
        replies.set(BILLING, 'pending');
        renderAt(`/admin/usuarios/${ID}`);

        expect(await screen.findByText('Carregando a conta…')).toHaveAttribute('role', 'status');
    });

    it('a conta que o client-service não conhece aparece como não encontrada', async () => {
        replies.set(CLIENT_DETAIL, { status: 404, body: { detail: 'Conta não encontrada.' } });
        replies.set(BILLING, { status: 200, body: { payments: [] } });
        renderAt(`/admin/usuarios/${ID}`);

        expect(await screen.findByText('Conta não encontrada.')).toBeInTheDocument();
        expect(screen.queryByText(/Papéis, vínculos e último acesso/)).not.toBeInTheDocument();
    });

    it('quando um serviço falha, mostra o erro dele e mantém a parte do outro', async () => {
        replies.set(CLIENT_DETAIL, { status: 200, body: DETAIL });
        replies.set(BILLING, { status: 503, body: { detail: 'Serviço indisponível.' } });
        renderAt(`/admin/usuarios/${ID}`);

        expect(await screen.findByText('Assinatura e pagamentos: Serviço indisponível.')).toBeInTheDocument();
        expect(card('Conta')).toHaveTextContent('Papéis: Cliente e Nutricionista');
        expect(screen.getByRole('table', { name: 'Vínculos' })).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Últimos pagamentos' })).not.toBeInTheDocument();
    });

    it('quando o client-service falha, os pagamentos continuam na tela', async () => {
        replies.set(CLIENT_DETAIL, { status: 503, body: { detail: 'Serviço indisponível.' } });
        replies.set(BILLING, { status: 200, body: BILLING_BODY });
        renderAt(`/admin/usuarios/${ID}`);

        expect(
            await screen.findByText('Papéis, vínculos e último acesso: Serviço indisponível.'),
        ).toBeInTheDocument();
        expect(screen.getByRole('table', { name: 'Últimos pagamentos' })).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Vínculos' })).not.toBeInTheDocument();
    });
});

const LISTED = [
    {
        id: ID,
        name: 'Helena Souza',
        email: 'helena@teste.fithub',
        createdAt: '2026-10-01T12:00:00Z',
        lastAccessOn: '2026-11-20',
        client: { plan: 'PLUS' },
    },
    {
        id: PERSONAL,
        name: 'Paulo Lima',
        // 02:00 UTC ainda é 31/08 em São Paulo.
        createdAt: '2026-09-01T02:00:00Z',
        professional: { type: 'PERSONAL_TRAINER', paid: true },
    },
    {
        id: NUTRI,
        name: 'Joana Reis',
        email: 'joana@teste.fithub',
        createdAt: '2026-08-01T12:00:00Z',
        client: { plan: 'FREE' },
        professional: { type: 'NUTRITIONIST', paid: false },
    },
];

const LISTED_BILLING = [
    { accountId: ID, plus: { nextChargeOn: '2027-01-09', overdue: false } },
    // O Plus cancelado, sem cobrança, não aparece na próxima cobrança.
    {
        accountId: PERSONAL,
        professional: { plan: 'UNLIMITED', nextChargeOn: '2026-12-19', overdue: false },
        plus: { overdue: false },
    },
    {
        accountId: NUTRI,
        professional: { plan: 'START', nextChargeOn: '2026-11-29', overdue: true },
        plus: { overdue: true },
    },
];

const bodiesOf = (key: string): unknown[] =>
    requests
        .filter((request) => request.key === key)
        .map((request): unknown => JSON.parse(request.body ?? '{}'));
const listBodies = () => bodiesOf(LIST);

const listRows = async () =>
    within(await screen.findByRole('table', { name: 'Lista de contas' }))
        .getAllByRole('row')
        .slice(1);

describe('lista de contas no admin (DEV-0354)', () => {
    it('abre com a primeira página e junta os dois serviços: plano, criação, último acesso e próxima cobrança', async () => {
        const user = userEvent.setup();
        replies.set(LIST, { status: 200, body: { ...EMPTY_LIST, accounts: LISTED } });
        replies.set(BILLING_LIST, { status: 200, body: LISTED_BILLING });
        replies.set(CLIENT_DETAIL, { status: 200, body: DETAIL });
        replies.set(BILLING, { status: 200, body: BILLING_BODY });
        renderAt('/admin/usuarios');

        const rows = await listRows();
        await waitFor(() => expect(rows[0]).toHaveTextContent('09/01/2027'));
        expect(rows[0]).toHaveTextContent(
            /^Helena Souzahelena@teste\.fithubClientePlus01\/10\/202620\/11\/202609\/01\/2027$/,
        );
        expect(rows[1]).toHaveTextContent(/^Paulo Lima—PersonalIlimitado31\/08\/2026Nenhum19\/12\/2026$/);
        expect(rows[2]).toHaveTextContent(
            /^Joana Reisjoana@teste\.fithubCliente e NutricionistaCliente: Grátis · Profissional: Início \(grátis\)01\/08\/2026NenhumProfissional: 29\/11\/2026 \(atrasado\) · Plus: Atrasado$/,
        );
        expect(listBodies()).toEqual([{ sort: 'CREATED_AT', page: 0 }]);
        expect(bodiesOf(BILLING_LIST)).toEqual([{ accountIds: [ID, PERSONAL, NUTRI] }]);
        // Sem exportação: os dados pessoais não saem do sistema.
        expect(screen.queryByRole('button', { name: /export|planilha|csv/i })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: /export|planilha|csv/i })).not.toBeInTheDocument();

        await user.click(screen.getByRole('link', { name: 'Abrir a conta de Helena Souza' }));
        expect(await screen.findByRole('heading', { name: 'Helena Souza' })).toBeInTheDocument();
    });

    it('os filtros da URL vão no corpo do pedido, e trocar um filtro volta à primeira página', async () => {
        const user = userEvent.setup();
        renderAt('/admin/usuarios?tipo=cliente&plano=plus&ativo=nao&ordem=pagamento&pagina=3');

        await waitFor(() =>
            expect(listBodies()).toEqual([
                { type: 'CLIENT', plan: 'PLUS', active: false, sort: 'PAID_UNTIL', page: 2 },
            ]),
        );
        expect(screen.getByRole('combobox', { name: 'Tipo' })).toHaveValue('cliente');
        expect(screen.getByRole('combobox', { name: 'Plano' })).toHaveValue('plus');
        expect(screen.getByRole('combobox', { name: 'Ativo' })).toHaveValue('nao');
        expect(screen.getByRole('combobox', { name: 'Ordem' })).toHaveValue('pagamento');

        await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'profissional');
        await waitFor(() =>
            expect(listBodies().at(-1)).toEqual({
                type: 'PROFESSIONAL',
                plan: 'PLUS',
                active: false,
                sort: 'PAID_UNTIL',
                page: 0,
            }),
        );
        await user.selectOptions(screen.getByRole('combobox', { name: 'Ativo' }), '');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Plano' }), 'gratis');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Ordem' }), 'acesso');
        await waitFor(() =>
            expect(listBodies().at(-1)).toEqual({
                type: 'PROFESSIONAL',
                plan: 'FREE',
                sort: 'LAST_ACCESS',
                page: 0,
            }),
        );
    });

    it('um valor desconhecido na URL vale como "qualquer"', async () => {
        renderAt('/admin/usuarios?tipo=admin&plano=ouro&ativo=talvez&ordem=nome&pagina=-2');
        expect(await screen.findByRole('combobox', { name: 'Tipo' })).toBeInTheDocument();

        await waitFor(() => expect(listBodies()).toEqual([{ sort: 'CREATED_AT', page: 0 }]));
    });

    it('anda pelas páginas enquanto há próxima', async () => {
        const user = userEvent.setup();
        replies.set(LIST, {
            status: 200,
            body: { ...EMPTY_LIST, accounts: LISTED.slice(0, 1), hasNext: true },
        });
        replies.set(BILLING_LIST, { status: 200, body: [] });
        renderAt('/admin/usuarios');

        await listRows();
        expect(screen.getByText('Página 1')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Próxima' }));
        await waitFor(() => expect(listBodies().at(-1)).toEqual({ sort: 'CREATED_AT', page: 1 }));
        expect(await screen.findByText('Página 2')).toBeInTheDocument();

        replies.set(LIST, { status: 200, body: { ...EMPTY_LIST, page: 0, accounts: LISTED.slice(0, 1) } });
        await user.click(screen.getByRole('button', { name: 'Anterior' }));
        expect(await screen.findByText('Página 1')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled());
    });

    it('enquanto carrega, mostra o carregando; vazia, diz que não há conta; com falha, a mensagem', async () => {
        replies.set(LIST, 'pending');
        const first = renderAt('/admin/usuarios');
        expect(await screen.findByText('Carregando as contas…')).toHaveAttribute('role', 'status');
        first.unmount();

        replies.set(LIST, { status: 200, body: EMPTY_LIST });
        const second = renderAt('/admin/usuarios');
        expect(await screen.findByText('Nenhuma conta com esses filtros.')).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Lista de contas' })).not.toBeInTheDocument();
        // Sem conta na página, o account-service não é chamado.
        expect(requests.filter((request) => request.key === BILLING_LIST)).toHaveLength(0);
        second.unmount();

        replies.set(LIST, { status: 503, body: { detail: 'Serviço indisponível.' } });
        renderAt('/admin/usuarios');
        expect(await screen.findByText('Serviço indisponível.')).toBeInTheDocument();
    });

    it('quando o account-service falha, a lista fica, com o plano do client-service e sem a cobrança', async () => {
        replies.set(LIST, { status: 200, body: { ...EMPTY_LIST, accounts: LISTED.slice(1) } });
        replies.set(BILLING_LIST, { status: 503, body: { detail: 'Serviço indisponível.' } });
        renderAt('/admin/usuarios');

        expect(await screen.findByText('Cobranças: Serviço indisponível.')).toBeInTheDocument();
        const rows = await listRows();
        expect(rows[0]).toHaveTextContent(/^Paulo Lima—PersonalPago31\/08\/2026Nenhum—$/);
        expect(rows[1]).toHaveTextContent('Cliente: Grátis · Profissional: Início (grátis)01/08/2026Nenhum—');
    });
});

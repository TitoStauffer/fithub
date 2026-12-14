import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

const ACCOUNT = 'GET http://localhost:8081/admin/metrics';
const CLIENT = 'GET http://localhost:8082/admin/metrics';

const MONTHS = [
    '2025-12',
    '2026-01',
    '2026-02',
    '2026-03',
    '2026-04',
    '2026-05',
    '2026-06',
    '2026-07',
    '2026-08',
    '2026-09',
    '2026-10',
    '2026-11',
];

const emptyMonth = (month: string) => ({
    month,
    newProfessionals: 0,
    newSubscriptions: 0,
    revenue: 0,
    professionalConversions: 0,
    plusConversions: 0,
    cancellations: 0,
});

const ACCOUNT_METRICS = {
    professionals: 40,
    subscriptions: { start: 28, professional: 7, unlimited: 5, plus: 9 },
    months: MONTHS.map((month) =>
        month === '2026-10'
            ? {
                  ...emptyMonth(month),
                  newProfessionals: 4,
                  newSubscriptions: 3,
                  revenue: 1234.5,
                  professionalConversions: 2,
                  plusConversions: 1,
                  cancellations: 1,
              }
            : month === '2026-11'
              ? {
                    ...emptyMonth(month),
                    newProfessionals: 6,
                    newSubscriptions: 5,
                    revenue: 2049.9,
                    professionalConversions: 3,
                    plusConversions: 2,
                    cancellations: 2,
                }
              : emptyMonth(month),
    ),
};

const CLIENT_METRICS = {
    clients: 120,
    activeClients: 75,
    activeProfessionals: 31,
    activeSince: '2026-10-25',
    activeLinks: { personalTrainer: 50, nutritionist: 22 },
    months: MONTHS.map((month) => ({
        month,
        newClients: month === '2026-11' ? 18 : month === '2026-10' ? 11 : 0,
    })),
};

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
let requests: string[];

beforeEach(() => {
    replies = new Map();
    requests = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url}`;
            requests.push(key);
            const reply = replies.get(key);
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

const card = (name: string) => screen.getByRole('region', { name });

describe('números do negócio no admin (DEV-0329)', () => {
    it('pelo menu, o admin abre "Números", que lê só o /admin/metrics de cada serviço', async () => {
        const user = userEvent.setup();
        replies.set(ACCOUNT, { status: 200, body: ACCOUNT_METRICS });
        replies.set(CLIENT, { status: 200, body: CLIENT_METRICS });
        renderAt('/admin');

        await user.click(await screen.findByRole('link', { name: 'Números' }));

        expect(await screen.findByRole('heading', { name: 'Números' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Números' })).toHaveClass('bg-accent');
        expect(await screen.findByRole('table', { name: 'Evolução mensal' })).toBeInTheDocument();
        expect([...new Set(requests)].sort()).toEqual([ACCOUNT, CLIENT]);
    });

    it('mostra contas, ativos, pagantes, vínculos, assinaturas por plano, receita e cancelamentos', async () => {
        replies.set(ACCOUNT, { status: 200, body: ACCOUNT_METRICS });
        replies.set(CLIENT, { status: 200, body: CLIENT_METRICS });
        renderAt('/admin/numeros');

        await screen.findByRole('table', { name: 'Evolução mensal' });
        expect(card('Profissionais')).toHaveTextContent('40');
        expect(card('Profissionais')).toHaveTextContent('31 ativos');
        expect(card('Profissionais')).toHaveTextContent('12 pagantes');
        expect(card('Clientes')).toHaveTextContent('120');
        expect(card('Clientes')).toHaveTextContent('75 ativos');
        expect(card('Clientes')).toHaveTextContent('9 com o Plus pago');
        expect(card('Vínculos ativos')).toHaveTextContent('72');
        expect(card('Vínculos ativos')).toHaveTextContent('50 com personal');
        expect(card('Vínculos ativos')).toHaveTextContent('22 com nutricionista');
        expect(card('Assinaturas por plano')).toHaveTextContent('21 pagas');
        expect(card('Assinaturas por plano')).toHaveTextContent('Início (grátis): 28');
        expect(card('Assinaturas por plano')).toHaveTextContent('Profissional: 7');
        expect(card('Assinaturas por plano')).toHaveTextContent('Ilimitado: 5');
        expect(card('Assinaturas por plano')).toHaveTextContent('Plus do cliente: 9');
        // O mês atual é o último dos 12; o anterior vem logo abaixo.
        expect(card('Receita confirmada')).toHaveTextContent(/R\$\s2\.049,90 em nov\/2026/);
        expect(card('Receita confirmada')).toHaveTextContent(/R\$\s1\.234,50 em out\/2026/);
        expect(card('Cancelamentos')).toHaveTextContent('2 em nov/2026');
        expect(card('Cancelamentos')).toHaveTextContent('1 em out/2026');
    });

    it('a evolução mostra os 12 meses na tabela, com os clientes novos do client-service no mesmo mês', async () => {
        replies.set(ACCOUNT, { status: 200, body: ACCOUNT_METRICS });
        replies.set(CLIENT, { status: 200, body: CLIENT_METRICS });
        renderAt('/admin/numeros');

        const table = await screen.findByRole('table', { name: 'Evolução mensal' });
        const rows = within(table).getAllByRole('row');
        expect(rows[0]).toHaveTextContent(
            'MêsProfissionais novosClientes novosAssinaturas novasReceitaConversões para pagoConversões para o PlusCancelamentos',
        );
        const body = rows.slice(1);
        expect(body).toHaveLength(12);
        expect(body[0]).toHaveTextContent(/^dez\/2025000R\$\s0,00000$/);
        expect(body[10]).toHaveTextContent(/^out\/20264113R\$\s1\.234,50211$/);
        expect(body[11]).toHaveTextContent(/^nov\/2026 \(em curso\)6185R\$\s2\.049,90322$/);
        // Os gráficos são só figura: o leitor de tela fica com a tabela.
        expect(
            screen.getByText('Os mesmos números dos gráficos estão na tabela a seguir.'),
        ).toBeInTheDocument();
    });

    it('quando um serviço falha, mostra o erro dele e mantém os números do outro', async () => {
        replies.set(ACCOUNT, { status: 200, body: ACCOUNT_METRICS });
        replies.set(CLIENT, { status: 503, body: { detail: 'Serviço indisponível.' } });
        renderAt('/admin/numeros');

        expect(
            await screen.findByText('Números de clientes e vínculos: Serviço indisponível.'),
        ).toBeInTheDocument();
        expect(card('Profissionais')).toHaveTextContent('40');
        expect(card('Profissionais')).not.toHaveTextContent('ativos');
        expect(card('Clientes')).toHaveTextContent('—');
        expect(screen.queryByRole('region', { name: 'Vínculos ativos' })).not.toBeInTheDocument();
        const table = screen.getByRole('table', { name: 'Evolução mensal' });
        expect(within(table).getAllByRole('row')[12]).toHaveTextContent(/^nov\/2026 \(em curso\)6—5/);
    });

    it('quando o account-service falha, a evolução mantém os clientes novos por mês, sem os gráficos', async () => {
        replies.set(ACCOUNT, { status: 503, body: { detail: 'Serviço indisponível.' } });
        replies.set(CLIENT, { status: 200, body: CLIENT_METRICS });
        renderAt('/admin/numeros');

        expect(
            await screen.findByText('Números de contas e assinaturas: Serviço indisponível.'),
        ).toBeInTheDocument();
        const table = await screen.findByRole('table', { name: 'Evolução mensal' });
        const body = within(table).getAllByRole('row').slice(1);
        expect(body).toHaveLength(12);
        expect(body[0]).toHaveTextContent(/^dez\/2025—0—————$/);
        expect(body[10]).toHaveTextContent(/^out\/2026—11—————$/);
        expect(body[11]).toHaveTextContent(/^nov\/2026 \(em curso\)—18—————$/);
        expect(card('Clientes')).toHaveTextContent('120');
        expect(screen.queryByRole('region', { name: 'Receita confirmada' })).not.toBeInTheDocument();
        expect(
            screen.queryByText('Os mesmos números dos gráficos estão na tabela a seguir.'),
        ).not.toBeInTheDocument();
    });
});

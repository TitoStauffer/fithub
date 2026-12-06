import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import type { Role } from '@/features/auth/authClient';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { HomePage } from './HomePage';
import { averagePercent, uniqueClients, weekStart } from './homeRules';

// Sábado, 05/12/2026: a semana vai de 29/11 a 05/12.
const NOW = new Date(2026, 11, 5, 12);
const CLIENTS_URL = 'http://localhost:8082/professionals/me/clients';
const INVITATIONS_URL = 'http://localhost:8082/invitations';
const TRAINING_ACTIVITY = 'http://localhost:8083/professionals/me/clients/activity';
const DIET_ACTIVITY = 'http://localhost:8084/professionals/me/clients/activity';
const training = (clientId: string) =>
    `http://localhost:8083/clients/${clientId}/progress/training?from=2026-11-29`;
const diet = (clientId: string) =>
    `http://localhost:8084/clients/${clientId}/progress/nutrition?from=2026-11-29`;

const CLIENTS = [
    { linkId: 'l1', clientId: 'c1', clientName: 'Ana', followUpUntil: '2026-12-08', expired: false },
    { linkId: 'l2', clientId: 'c2', clientName: 'Bruno', followUpUntil: '2027-03-01', expired: false },
    { linkId: 'l3', clientId: 'c3', clientName: 'Carla', followUpUntil: '2027-03-01', expired: false },
    { linkId: 'l4', clientId: 'c4', clientName: 'Davi', followUpUntil: '2026-11-30', expired: true },
];
const INVITATIONS = [
    { id: 'i1', state: 'PENDING' },
    { id: 'i2', state: 'PENDING' },
    { id: 'i3', state: 'ACCEPTED' },
    { id: 'i4', state: 'EXPIRED' },
];
const ACTIVITY = [
    { clientId: 'c1', lastActivityAt: '2026-12-04T20:00:00Z' },
    { clientId: 'c2', lastActivityAt: '2026-11-20T12:00:00Z' },
    { clientId: 'c3' },
];

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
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

function personalReplies() {
    replies.set(CLIENTS_URL, { status: 200, body: CLIENTS });
    replies.set(INVITATIONS_URL, { status: 200, body: INVITATIONS });
    replies.set(TRAINING_ACTIVITY, { status: 200, body: ACTIVITY });
    replies.set(training('c1'), { status: 200, body: { adherence: { done: 4, expected: 5, percent: 80 } } });
    replies.set(training('c2'), { status: 200, body: { adherence: { done: 3, expected: 5, percent: 60 } } });
    // Sem ficha na semana: a API não manda percentual, e o cliente fica fora da média.
    replies.set(training('c3'), { status: 200, body: { adherence: { done: 0, expected: 0 } } });
}

function renderHome(...roles: Role[]) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith(...roles) })}>
                <MemoryRouter initialEntries={['/app']}>
                    <Routes>
                        <Route path="/app" element={<HomePage now={NOW} />} />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

/** O indicador pelo rótulo: o link inteiro, com o número e a linha de contexto. */
function indicator(label: string) {
    const list = screen.getByRole('list', { name: 'Indicadores' });
    return within(list)
        .getAllByRole('link')
        .find((link) => link.textContent?.startsWith(label))!;
}

describe('home do profissional (DEV-0259)', () => {
    it('mostra os indicadores dos clientes ativos, os atalhos e as listas', async () => {
        personalReplies();
        renderHome('personal');

        expect(await screen.findByRole('heading', { name: 'Olá, Ana' })).toBeInTheDocument();
        expect(screen.getByText('Sábado, 5 de dezembro')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Convidar cliente' })).toHaveAttribute(
            'href',
            '/app/convites',
        );
        expect(screen.getByRole('link', { name: 'Ver clientes' })).toHaveAttribute('href', '/app/clientes');

        // O vencido (Davi) não conta como ativo nem entra nas outras contas.
        expect(await screen.findByText('de 4 vinculados')).toBeInTheDocument();
        expect(indicator('Clientes ativos')).toHaveTextContent('Clientes ativos3de 4 vinculados');
        expect(indicator('Convites pendentes')).toHaveTextContent('Convites pendentes2aguardando aceite');
        expect(indicator('Convites pendentes')).toHaveAttribute('href', '/app/convites');
        expect(indicator('Vencem em 7 dias')).toHaveTextContent(
            'Vencem em 7 dias1acompanhamentos para renovar',
        );
        expect(await screen.findByText('média de 2 clientes nos últimos 7 dias')).toBeInTheDocument();
        expect(indicator('Adesão média da semana')).toHaveTextContent('70%');
        expect(indicator('Sem registro há mais de 7 dias')).toHaveTextContent('2entre os clientes ativos');
        expect(indicator('Sem registro há mais de 7 dias')).toHaveAttribute(
            'href',
            '/app/clientes?inativos=7',
        );

        const expiring = screen.getByRole('region', { name: 'Acompanhamentos que vencem em 7 dias' });
        expect(within(expiring).getAllByRole('listitem')).toHaveLength(1);
        expect(within(expiring).getByRole('listitem')).toHaveTextContent('Anaaté 08/12/2026');
        expect(
            within(expiring).getByRole('link', { name: 'Renovar o acompanhamento de Ana' }),
        ).toHaveAttribute('href', '/app/clientes');

        const idle = screen.getByRole('region', { name: 'Sem registro há mais de 7 dias' });
        const rows = within(idle).getAllByRole('listitem');
        expect(rows.map((row) => row.textContent)).toEqual(['Brunohá 15 dias', 'Carlanenhum registro ainda']);
        expect(within(idle).getByRole('link', { name: 'Bruno' })).toHaveAttribute('href', '/app/clientes/c2');

        // A adesão é lida só dos ativos, e a nutricionista não é chamada para o personal.
        expect(requested).not.toContain(training('c4'));
        expect(requested).not.toContain(DIET_ACTIVITY);
        expect(requested.some((url) => url.includes(':8084/'))).toBe(false);
    });

    it('o serviço que falha aparece como indisponível, sem travar os outros números', async () => {
        personalReplies();
        replies.set(INVITATIONS_URL, { status: 500 });
        replies.set(TRAINING_ACTIVITY, { status: 503 });
        replies.set(training('c2'), { status: 500 });
        renderHome('personal');

        expect(await screen.findByText('de 4 vinculados')).toBeInTheDocument();
        await waitFor(() => expect(screen.getAllByText('Indisponível agora')).toHaveLength(4));
        expect(indicator('Convites pendentes')).toHaveTextContent('Convites pendentes—Indisponível agora');
        expect(indicator('Adesão média da semana')).toHaveTextContent('—Indisponível agora');
        expect(indicator('Sem registro há mais de 7 dias')).toHaveTextContent('—Indisponível agora');
        expect(indicator('Vencem em 7 dias')).toHaveTextContent('1acompanhamentos para renovar');
        const idle = screen.getByRole('region', { name: 'Sem registro há mais de 7 dias' });
        expect(within(idle).getByText('Indisponível agora')).toBeInTheDocument();
        expect(within(idle).queryAllByRole('listitem')).toHaveLength(0);
    });

    it('sem a lista de clientes, os números que dependem dela ficam indisponíveis', async () => {
        personalReplies();
        replies.set(CLIENTS_URL, { status: 500 });
        renderHome('personal');

        expect(await screen.findByText('aguardando aceite')).toBeInTheDocument();
        await waitFor(() => expect(screen.getAllByText('Indisponível agora')).toHaveLength(6));
        expect(indicator('Clientes ativos')).toHaveTextContent('—Indisponível agora');
        expect(indicator('Convites pendentes')).toHaveTextContent('2aguardando aceite');
    });

    it('a nutricionista vê a adesão e a atividade da dieta', async () => {
        replies.set(CLIENTS_URL, { status: 200, body: CLIENTS.slice(1, 3) });
        replies.set(INVITATIONS_URL, { status: 200, body: [] });
        replies.set(DIET_ACTIVITY, {
            status: 200,
            body: [
                { clientId: 'c2', lastActivityAt: '2026-12-05T08:00:00Z' },
                { clientId: 'c3', lastActivityAt: '2026-12-01T08:00:00Z' },
            ],
        });
        replies.set(diet('c2'), {
            status: 200,
            body: { adherence: { done: 9, prescribed: 10, percent: 90 } },
        });
        replies.set(diet('c3'), { status: 200, body: { adherence: { done: 0, prescribed: 0 } } });
        renderHome('nutritionist');

        expect(await screen.findByText('média de 1 cliente nos últimos 7 dias')).toBeInTheDocument();
        expect(indicator('Adesão média da semana')).toHaveTextContent('90%');
        expect(indicator('Convites pendentes')).toHaveTextContent('0aguardando aceite');
        expect(indicator('Sem registro há mais de 7 dias')).toHaveTextContent('0entre os clientes ativos');
        expect(
            screen.getByText('Todos os clientes ativos registraram nos últimos 7 dias.'),
        ).toBeInTheDocument();
        expect(screen.getByText('Nenhum acompanhamento vence nos próximos 7 dias.')).toBeInTheDocument();
        expect(requested).not.toContain(TRAINING_ACTIVITY);
        expect(requested.some((url) => url.includes(':8083/'))).toBe(false);
    });

    it('quem é personal e nutricionista lê a adesão do serviço de cada vínculo', async () => {
        replies.set(CLIENTS_URL, { status: 200, body: CLIENTS.slice(0, 3) });
        replies.set(INVITATIONS_URL, { status: 200, body: [] });
        replies.set(TRAINING_ACTIVITY, {
            status: 200,
            body: [{ clientId: 'c1', lastActivityAt: '2026-12-04T20:00:00Z' }],
        });
        replies.set(DIET_ACTIVITY, {
            status: 200,
            body: [
                { clientId: 'c2', lastActivityAt: '2026-12-05T08:00:00Z' },
                { clientId: 'c3', lastActivityAt: '2026-12-03T08:00:00Z' },
            ],
        });
        // Ana é aluna (só treino); Bruno é só paciente (o treino responde 404); Carla está sem ficha na semana.
        replies.set(training('c1'), {
            status: 200,
            body: { adherence: { done: 4, expected: 5, percent: 80 } },
        });
        replies.set(training('c2'), { status: 404 });
        replies.set(diet('c2'), {
            status: 200,
            body: { adherence: { done: 6, prescribed: 10, percent: 60 } },
        });
        replies.set(training('c3'), { status: 200, body: { adherence: { done: 0, expected: 0 } } });
        replies.set(diet('c3'), {
            status: 200,
            body: { adherence: { done: 5, prescribed: 10, percent: 50 } },
        });
        renderHome('personal', 'nutritionist');

        expect(await screen.findByText('média de 3 clientes nos últimos 7 dias')).toBeInTheDocument();
        expect(indicator('Adesão média da semana')).toHaveTextContent('63%');
        expect(screen.queryByText('Indisponível agora')).not.toBeInTheDocument();
        expect(indicator('Sem registro há mais de 7 dias')).toHaveTextContent('0entre os clientes ativos');
        // Com o percentual do treino, a dieta da Ana nem é pedida.
        expect(requested).not.toContain(diet('c1'));
    });

    it('sem nenhum cliente com ficha publicada na semana, não há média', async () => {
        personalReplies();
        replies.set(training('c1'), { status: 200, body: { adherence: { done: 0, expected: 0 } } });
        replies.set(training('c2'), { status: 200, body: {} });
        renderHome('personal');

        expect(await screen.findByText('Nenhum cliente com ficha publicada na semana')).toBeInTheDocument();
        expect(indicator('Adesão média da semana')).toHaveTextContent('Adesão média da semana—');
    });

    it('quem é personal e nutricionista do mesmo cliente o conta uma vez', async () => {
        replies.set(CLIENTS_URL, {
            status: 200,
            body: [
                // O vínculo que vence vem depois: os vencimentos são por vínculo, não pelo primeiro de cada cliente.
                {
                    linkId: 'l5',
                    clientId: 'c1',
                    clientName: 'Ana',
                    followUpUntil: '2027-03-01',
                    expired: false,
                },
                CLIENTS[0],
                CLIENTS[1],
            ],
        });
        replies.set(INVITATIONS_URL, { status: 200, body: [] });
        replies.set(TRAINING_ACTIVITY, {
            status: 200,
            body: [{ clientId: 'c1', lastActivityAt: '2026-12-04T20:00:00Z' }],
        });
        replies.set(DIET_ACTIVITY, { status: 200, body: [] });
        replies.set(training('c1'), {
            status: 200,
            body: { adherence: { done: 4, expected: 5, percent: 80 } },
        });
        replies.set(training('c2'), {
            status: 200,
            body: { adherence: { done: 2, expected: 5, percent: 40 } },
        });
        renderHome('personal', 'nutritionist');

        expect(await screen.findByText('de 2 vinculados')).toBeInTheDocument();
        expect(indicator('Clientes ativos')).toHaveTextContent('Clientes ativos2de 2 vinculados');
        expect(await screen.findByText('média de 2 clientes nos últimos 7 dias')).toBeInTheDocument();
        expect(indicator('Adesão média da semana')).toHaveTextContent('60%');
        // Cada vínculo tem a própria data: vence só o acompanhamento do vínculo l1.
        const expiring = screen.getByRole('region', { name: 'Acompanhamentos que vencem em 7 dias' });
        expect(within(expiring).getAllByRole('listitem')).toHaveLength(1);
        const idle = screen.getByRole('region', { name: 'Sem registro há mais de 7 dias' });
        expect(
            within(idle)
                .getAllByRole('listitem')
                .map((row) => row.textContent),
        ).toEqual(['Brunonenhum registro ainda']);
    });

    it('com os dois papéis e nenhum percentual, a nota fala da ficha ou do plano', async () => {
        replies.set(CLIENTS_URL, { status: 200, body: CLIENTS.slice(1, 2) });
        replies.set(INVITATIONS_URL, { status: 200, body: [] });
        replies.set(TRAINING_ACTIVITY, { status: 200, body: [] });
        replies.set(DIET_ACTIVITY, { status: 200, body: [] });
        replies.set(training('c2'), { status: 404 });
        replies.set(diet('c2'), { status: 200, body: { adherence: { done: 0, prescribed: 0 } } });
        renderHome('personal', 'nutritionist');

        expect(
            await screen.findByText('Nenhum cliente com ficha ou plano publicado na semana'),
        ).toBeInTheDocument();
    });
});

describe('regras da home', () => {
    it('a semana começa 6 dias antes de hoje', () => {
        expect(weekStart(NOW)).toBe('2026-11-29');
        expect(weekStart(new Date(2026, 2, 3, 23, 59))).toBe('2026-02-25');
    });

    it('um item por cliente, na ordem da lista', () => {
        const links = [
            { linkId: 'l1', clientId: 'c1' },
            { linkId: 'l2', clientId: 'c2' },
            { linkId: 'l3', clientId: 'c1' },
        ];
        expect(uniqueClients(links).map((link) => link.linkId)).toEqual(['l1', 'l2']);
    });

    it('a média ignora quem não tem percentual', () => {
        expect(averagePercent([80, undefined, 60])).toEqual({ percent: 70, count: 2 });
        expect(averagePercent([undefined])).toEqual({ percent: undefined, count: 0 });
        expect(averagePercent([])).toEqual({ percent: undefined, count: 0 });
        expect(averagePercent([0])).toEqual({ percent: 0, count: 1 });
    });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { ClientDetailPage } from './ClientDetailPage';
import { ClientsPage } from './ClientsPage';
import { InvitationsPage } from './InvitationsPage';
import { formatDay, isoDay, plusMonths } from './followUp';
import { initials } from './messages';

// As seções de fichas e de restrições têm os testes delas (plans.test.tsx e restrictions.test.tsx).
vi.mock('@/features/plans/PlansSection', () => ({ PlansSection: () => null }));
vi.mock('@/features/restrictions/RestrictionsSection', () => ({ RestrictionsSection: () => null }));
// A evolução tem os testes dela (progress.test.tsx); aqui só importa quem vê a seção.
vi.mock('@/features/progress/ClientProgressSection', () => ({
    ClientProgressSection: () => <section aria-label="Evolução" />,
}));
vi.mock('@/features/progress/PatientProgressSection', () => ({
    PatientProgressSection: () => <section aria-label="Evolução da dieta" />,
}));

const API = 'http://localhost:8082';
const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const LINK = '0193a1b2-0000-7000-8000-0000000000aa';

type Reply = { status: number; body?: unknown };
type Route = { method: string; path: string };
let routes: Map<string, Reply[]>;
let calls: { method: string; path: string; body?: unknown }[];

function reply(method: string, path: string, ...replies: Reply[]) {
    routes.set(`${method} ${path}`, replies);
}

beforeEach(() => {
    routes = new Map();
    calls = [];
    // Histórico de avaliações da tela do cliente (DEV-0049); os testes dele estão em assessments.test.tsx.
    routes.set(`GET /professionals/me/clients/${CLIENT}/assessments`, [{ status: 200, body: [] }]);
    // Última atividade da lista de clientes (DEV-0097); os testes dela estão em inactivity.test.tsx.
    routes.set('GET http://localhost:8083/professionals/me/clients/activity', [{ status: 200, body: [] }]);
    routes.set('GET http://localhost:8084/professionals/me/clients/activity', [{ status: 200, body: [] }]);
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const route: Route = { method: init?.method ?? 'GET', path: url.replace(API, '') };
            calls.push({
                ...route,
                body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
            });
            const queue = routes.get(`${route.method} ${route.path}`);
            if (!queue) return Promise.reject(new Error(`rota inesperada: ${route.method} ${route.path}`));
            const next = queue.length > 1 ? queue.shift()! : queue[0]!;
            return Promise.resolve(
                new Response(next.body === undefined ? null : JSON.stringify(next.body), {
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

function renderAt(path: string, role: 'personal' | 'nutritionist' | 'both' = 'personal') {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider
                client={fakeAuthClient({
                    user: role === 'both' ? userWith('personal', 'nutritionist') : userWith(role),
                })}
            >
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/app/clientes" element={<ClientsPage />} />
                        <Route path="/app/convites" element={<InvitationsPage />} />
                        <Route path="/app/clientes/:clientId" element={<ClientDetailPage />} />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const CLIENTS = [
    { linkId: LINK, clientId: CLIENT, clientName: 'Ana Cliente', startedAt: '2026-11-23T12:00:00Z' },
];
const PROFILE = {
    name: 'Ana Cliente',
    birthDate: '1990-11-24',
    age: 35,
    gender: 'FEMALE',
    heightCm: 165.5,
    goal: 'HYPERTROPHY',
};
const HEALTH = { conditions: ['HYPERTENSION'], notes: 'joelho', updatedAt: '2026-11-23T12:00:00Z' };

describe('convites', () => {
    beforeEach(() => {
        reply('GET', '/invitations', { status: 200, body: [] });
        reply('GET', '/professionals/me/invite-code', { status: 200, body: { code: 'ABCD2345' } });
    });

    it('convida por e-mail e mostra o link e o código', async () => {
        const user = userEvent.setup();
        reply('POST', '/invitations', {
            status: 201,
            body: {
                id: 'i1',
                email: 'ana@exemplo.com',
                link: 'fithub://convite/token',
                code: 'WXYZ6789',
                expiresAt: '2026-11-30T12:00:00Z',
                emailSent: true,
            },
        });
        renderAt('/app/convites');

        await user.type(await screen.findByLabelText('E-mail do aluno'), 'ana@exemplo.com');
        await user.click(screen.getByRole('button', { name: 'Convidar por e-mail' }));

        expect(await screen.findByText('Convite enviado para ana@exemplo.com.')).toBeInTheDocument();
        expect(screen.getByText('WXYZ6789')).toBeInTheDocument();
        // A duração do acompanhamento vai junto, com 3 meses já marcados (DEV-0225).
        expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
            email: 'ana@exemplo.com',
            followUpMonths: 3,
        });
    });

    it('gera link e código para compartilhar, sem e-mail', async () => {
        const user = userEvent.setup();
        reply('POST', '/invitations', {
            status: 201,
            body: { id: 'i2', email: null, link: 'fithub://convite/t2', code: 'QRST2345', emailSent: false },
        });
        renderAt('/app/convites');

        await user.click(await screen.findByRole('button', { name: 'Gerar link e código' }));

        expect(await screen.findByText('Compartilhe o link ou o código com o aluno.')).toBeInTheDocument();
        expect(screen.getByText('fithub://convite/t2')).toBeInTheDocument();
        expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ followUpMonths: 3 });
    });

    it('o profissional escolhe a duração do acompanhamento do convite', async () => {
        const user = userEvent.setup();
        reply('POST', '/invitations', {
            status: 201,
            body: {
                id: 'i3',
                link: 'fithub://convite/t3',
                code: 'MNOP2345',
                emailSent: false,
                followUpMonths: 6,
            },
        });
        renderAt('/app/convites');

        const duration = await screen.findByLabelText(/Duração do acompanhamento/);
        expect(duration).toHaveValue('3');
        expect(within(duration).getAllByRole('option')).toHaveLength(12);
        await user.selectOptions(duration, '6');
        await user.click(screen.getByRole('button', { name: 'Gerar link e código' }));

        expect(await screen.findByText('Acompanhamento de 6 meses a partir do aceite.')).toBeInTheDocument();
        expect(calls.find((call) => call.method === 'POST')?.body).toEqual({ followUpMonths: 6 });
    });

    // DEV-0356: o termo da profissão entra no meio da frase sem colar na palavra seguinte.
    it.each([
        { role: 'personal' as const, one: 'aluno' },
        { role: 'nutritionist' as const, one: 'paciente' },
    ])('a duração do convite de $role explica o prazo com o termo da profissão', async ({ role, one }) => {
        renderAt('/app/convites', role);

        expect(
            await screen.findByText(
                `Conta a partir do aceite. Depois da data, você deixa de ver os dados do ${one} até renovar.`,
            ),
        ).toBeInTheDocument();
    });

    it('e-mail inválido não é enviado', async () => {
        const user = userEvent.setup();
        renderAt('/app/convites');

        await user.type(await screen.findByLabelText('E-mail do aluno'), 'sem-arroba');
        await user.click(screen.getByRole('button', { name: 'Convidar por e-mail' }));

        expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument();
        expect(calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('lista e cancela os convites pendentes', async () => {
        const user = userEvent.setup();
        reply(
            'GET',
            '/invitations',
            {
                status: 200,
                body: [
                    { id: 'i9', email: 'bia@exemplo.com', state: 'PENDING', followUpMonths: 1 },
                    { id: 'i8', state: 'CANCELLED' },
                ],
            },
            { status: 200, body: [] },
        );
        reply('DELETE', '/invitations/i9', { status: 204 });
        renderAt('/app/convites');

        const cancelBia = await screen.findByRole('button', { name: 'Cancelar convite bia@exemplo.com' });
        // A duração de cada convite aparece na lista (DEV-0225).
        expect(within(screen.getByRole('list')).getByText('1 mês')).toBeInTheDocument();
        // Só os pendentes aparecem: o cancelado não tem botão.
        expect(screen.getAllByRole('button', { name: /Cancelar convite/ })).toHaveLength(1);
        await user.click(cancelBia);

        await waitFor(() => expect(calls.some((call) => call.method === 'DELETE')).toBe(true));
        // Sem convite pendente, a tela diz como convidar e o que vai aparecer aqui (DEV-0214).
        expect(
            await screen.findByText(
                /Nenhum convite pendente\. Convide por e-mail ou gere um link e código acima/,
            ),
        ).toBeInTheDocument();
    });

    it('mostra e troca o código pessoal', async () => {
        const user = userEvent.setup();
        reply('POST', '/professionals/me/invite-code', { status: 200, body: { code: 'NEWC2345' } });
        renderAt('/app/convites');

        expect(await screen.findByLabelText('Código pessoal')).toHaveTextContent('ABCD2345');
        await user.click(screen.getByRole('button', { name: 'Trocar código' }));

        await waitFor(() => expect(screen.getByLabelText('Código pessoal')).toHaveTextContent('NEWC2345'));
    });
});

describe('clientes', () => {
    it('lista os clientes com vínculo ativo', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS });
        renderAt('/app/clientes');

        expect(await screen.findByRole('link', { name: 'Ana Cliente' })).toHaveAttribute(
            'href',
            `/app/clientes/${CLIENT}`,
        );
        // Em tabela, com o cabeçalho no apoio (DEV-0214).
        const table = screen.getByRole('table', { name: 'Alunos vinculados' });
        expect(
            within(table)
                .getAllByRole('columnheader')
                .map((cell) => cell.textContent),
        ).toEqual(['Aluno', 'Vinculado desde', 'Última atividade', 'Acompanhamento até', 'Ações']);
    });

    // DEV-0356: a lista fala com o termo da profissão; com as duas, o texto comum.
    it.each([
        {
            role: 'nutritionist' as const,
            title: 'Pacientes',
            one: 'Paciente',
            empty: 'Nenhum paciente vinculado ainda',
        },
        {
            role: 'both' as const,
            title: 'Alunos e pacientes',
            one: 'Aluno ou paciente',
            empty: 'Nenhum aluno ou paciente vinculado ainda',
        },
    ])('a lista de $role fala em $title', async ({ role, title, one, empty }) => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS }, { status: 200, body: [] });
        const first = renderAt('/app/clientes', role);

        expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
        const table = await screen.findByRole('table', { name: `${title} vinculados` });
        expect(within(table).getAllByRole('columnheader')[0]).toHaveTextContent(one);
        first.unmount();

        renderAt('/app/clientes', role);
        expect(await screen.findByText(empty)).toBeInTheDocument();
    });

    it('mostra até quando vai o acompanhamento, quem vence em 7 dias e quem está vencido (DEV-0225)', async () => {
        const today = isoDay(new Date());
        const next = new Date();
        next.setDate(next.getDate() + 1);
        const tomorrow = isoDay(next);
        reply('GET', '/professionals/me/clients', {
            status: 200,
            body: [
                {
                    ...CLIENTS[0],
                    linkId: 'l1',
                    clientName: 'Ana',
                    followUpUntil: plusMonths(today, 2),
                    expired: false,
                },
                { ...CLIENTS[0], linkId: 'l2', clientName: 'Bia', followUpUntil: today, expired: false },
                {
                    ...CLIENTS[0],
                    linkId: 'l3',
                    clientName: 'Caio',
                    followUpUntil: '2026-01-10',
                    expired: true,
                },
                { ...CLIENTS[0], linkId: 'l4', clientName: 'Duda', followUpUntil: tomorrow, expired: false },
            ],
        });
        renderAt('/app/clientes');

        const table = await screen.findByRole('table', { name: 'Alunos vinculados' });
        const [ana, bia, caio, duda] = within(table).getAllByRole('row').slice(1);
        expect(ana).toHaveTextContent(formatDay(plusMonths(today, 2)));
        expect(ana).not.toHaveTextContent(/Vence|Vencido/);
        expect(bia).toHaveTextContent('Vence hoje');
        expect(caio).toHaveTextContent('Vencido');
        // Singular: falta um dia (LOW do Code Review do #454).
        expect(duda).toHaveTextContent('Vence amanhã');
    });

    it('renova a data pelo atalho e a lista mostra a data nova', async () => {
        const user = userEvent.setup();
        const today = isoDay(new Date());
        const current = plusMonths(today, 1);
        const renewed = plusMonths(current, 2);
        reply(
            'GET',
            '/professionals/me/clients',
            { status: 200, body: [{ ...CLIENTS[0], followUpUntil: current, expired: false }] },
            { status: 200, body: [{ ...CLIENTS[0], followUpUntil: renewed, expired: false }] },
        );
        reply('PUT', `/links/${LINK}/follow-up`, { status: 200, body: { id: LINK, followUpUntil: renewed } });
        renderAt('/app/clientes');

        await user.click(
            await screen.findByRole('button', { name: 'Renovar acompanhamento de Ana Cliente' }),
        );
        await user.click(screen.getByRole('button', { name: '+2 meses' }));
        expect(screen.getByLabelText('Acompanhamento até')).toHaveValue(renewed);
        await user.click(screen.getByRole('button', { name: 'Salvar data' }));

        await waitFor(() =>
            expect(calls.find((call) => call.method === 'PUT')?.body).toEqual({ followUpUntil: renewed }),
        );
        expect(await screen.findByText(formatDay(renewed))).toBeInTheDocument();
    });

    it('o vencido renova a partir de hoje, e o erro da API aparece', async () => {
        const user = userEvent.setup();
        const today = isoDay(new Date());
        reply('GET', '/professionals/me/clients', {
            status: 200,
            body: [{ ...CLIENTS[0], followUpUntil: '2026-01-10', expired: true }],
        });
        reply('PUT', `/links/${LINK}/follow-up`, {
            status: 409,
            body: { title: 'Vínculo sem renovação', detail: 'Este vínculo não pode mais ser renovado.' },
        });
        renderAt('/app/clientes');

        await user.click(
            await screen.findByRole('button', { name: 'Renovar acompanhamento de Ana Cliente' }),
        );
        await user.click(screen.getByRole('button', { name: '+1 mês' }));
        expect(screen.getByLabelText('Acompanhamento até')).toHaveValue(plusMonths(today, 1));
        await user.click(screen.getByRole('button', { name: 'Salvar data' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Este vínculo não pode mais ser renovado.',
        );
    });

    // Com a data atual a mais de 11 meses, só o +1 mês cabe; sem atalho, a sugestão é a própria data (não encurta).
    it('os atalhos que passariam de 12 meses ficam desabilitados, e a sugestão não encurta o acompanhamento', async () => {
        const user = userEvent.setup();
        const today = isoDay(new Date());
        const farAhead = plusMonths(today, 11);
        const almostMax = plusMonths(today, 12);
        reply('GET', '/professionals/me/clients', {
            status: 200,
            body: [
                { ...CLIENTS[0], linkId: 'l1', clientName: 'Ana', followUpUntil: farAhead, expired: false },
                { ...CLIENTS[0], linkId: 'l2', clientName: 'Bia', followUpUntil: almostMax, expired: false },
            ],
        });
        renderAt('/app/clientes');

        await user.click(await screen.findByRole('button', { name: 'Renovar acompanhamento de Ana' }));
        const ana = screen.getByRole('form', { name: 'Nova data do acompanhamento de Ana' });
        expect(within(ana).getByRole('button', { name: '+1 mês' })).toBeEnabled();
        expect(within(ana).getByRole('button', { name: '+2 meses' })).toBeDisabled();
        expect(within(ana).getByRole('button', { name: '+3 meses' })).toBeDisabled();

        await user.click(screen.getByRole('button', { name: 'Renovar acompanhamento de Bia' }));
        const bia = screen.getByRole('form', { name: 'Nova data do acompanhamento de Bia' });
        expect(within(bia).getByRole('button', { name: '+1 mês' })).toBeDisabled();
        expect(within(bia).getByLabelText('Acompanhamento até')).toHaveValue(almostMax);
    });

    it('encerrar pela lista pede confirmação e tira o cliente da lista', async () => {
        const user = userEvent.setup();
        reply(
            'GET',
            '/professionals/me/clients',
            { status: 200, body: [{ ...CLIENTS[0], followUpUntil: '2026-01-10', expired: true }] },
            { status: 200, body: [] },
        );
        reply('POST', `/links/${LINK}/end`, { status: 200, body: { id: LINK, status: 'ENDED' } });
        renderAt('/app/clientes');

        await user.click(await screen.findByRole('button', { name: 'Encerrar vínculo com Ana Cliente' }));
        await user.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(calls.some((call) => call.path.endsWith('/end'))).toBe(false);

        await user.click(screen.getByRole('button', { name: 'Encerrar vínculo com Ana Cliente' }));
        expect(screen.getByRole('button', { name: 'Confirmar encerramento' })).toHaveClass('bg-destructive');
        await user.click(screen.getByRole('button', { name: 'Confirmar encerramento' }));

        expect(await screen.findByText('Nenhum aluno vinculado ainda')).toBeInTheDocument();
        expect(calls.some((call) => call.method === 'POST' && call.path === `/links/${LINK}/end`)).toBe(true);
    });

    it('sem cliente vinculado, convida pela aba Convites (DEV-0214)', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: [] });
        renderAt('/app/clientes');

        expect(await screen.findByText('Nenhum aluno vinculado ainda')).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'Alunos vinculados' })).not.toBeInTheDocument();
        expect(screen.getByText('Convide pela aba Convites: quem aceitar aparece aqui.')).toBeInTheDocument();
    });

    it('a tela do cliente mostra o perfil e a saúde vindos da API', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, { status: 200, body: PROFILE });
        reply('GET', `/professionals/me/clients/${CLIENT}/health`, { status: 200, body: HEALTH });
        renderAt(`/app/clientes/${CLIENT}`);

        expect(await screen.findByText('35 anos')).toBeInTheDocument();
        // A altura usa a vírgula decimal, como o resto do produto (DEV-0221).
        expect(screen.getByText('Altura: 165,5 cm')).toBeInTheDocument();
        expect(screen.getByText('Objetivo: Hipertrofia')).toBeInTheDocument();
        // O cabeçalho mostra desde quando o cliente está vinculado (DEV-0214).
        expect(await screen.findByText('Vinculado desde 23/11/2026')).toBeInTheDocument();
        // O cabeçalho do cliente tem as iniciais e o nome em destaque (DEV-0214).
        expect(screen.getByRole('heading', { name: PROFILE.name })).toBeInTheDocument();
        expect(screen.getByText(initials(PROFILE.name))).toHaveAttribute('aria-hidden', 'true');
        expect(initials('Ana Maria Cliente')).toBe('AC');
        expect(initials('Ana')).toBe('A');
        expect(await screen.findByText('Condições: Hipertensão')).toBeInTheDocument();
        expect(screen.getByText('Observações: joelho')).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Evolução' })).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Evolução da dieta' })).not.toBeInTheDocument();
        // Cada seção fica num cartão (DEV-0214); as seções simuladas aqui conferem o cartão nos testes delas.
        expect(
            (await screen.findByRole('heading', { name: 'Avaliações' })).closest('.bg-card'),
        ).not.toBeNull();
        // As restrições alimentares e os planos alimentares são só da nutricionista (BR-03).
        expect(screen.queryByRole('region', { name: 'Restrições alimentares' })).not.toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Planos alimentares' })).not.toBeInTheDocument();
    });

    it('a nutricionista vê as restrições alimentares e os planos alimentares do paciente', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, { status: 200, body: PROFILE });
        reply('GET', `/professionals/me/clients/${CLIENT}/health`, { status: 200, body: HEALTH });
        renderAt(`/app/clientes/${CLIENT}`, 'nutritionist');

        expect(await screen.findByRole('region', { name: 'Restrições alimentares' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Planos alimentares' })).toBeInTheDocument();
        // Cada seção da nutricionista fica num cartão (DEV-0214).
        for (const name of ['Restrições alimentares', 'Planos alimentares']) {
            expect(await screen.findByRole('region', { name })).toHaveClass('bg-card');
        }
        expect(screen.queryByRole('region', { name: 'Restrições de mobilidade' })).not.toBeInTheDocument();
        // A evolução do treino é do personal (DEV-0094).
        expect(screen.queryByRole('region', { name: 'Evolução' })).not.toBeInTheDocument();
        // A evolução da dieta é da nutricionista (DEV-0095).
        expect(screen.getByRole('region', { name: 'Evolução da dieta' })).toBeInTheDocument();
    });

    it('cliente que ainda não informou a saúde não é confundido com acesso encerrado', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, { status: 200, body: PROFILE });
        reply('GET', `/professionals/me/clients/${CLIENT}/health`, {
            status: 404,
            body: {
                title: 'Não encontrado',
                detail: 'Os dados de saúde ainda não foram informados.',
                reason: 'HEALTH_PROFILE_NOT_INFORMED',
            },
        });
        renderAt(`/app/clientes/${CLIENT}`);

        expect(await screen.findByText('O aluno ainda não informou os dados de saúde.')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('o 404 da saúde sem o reason é o acesso que acabou, qualquer que seja o texto', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, { status: 200, body: PROFILE });
        reply('GET', `/professionals/me/clients/${CLIENT}/health`, {
            status: 404,
            body: { title: 'Não encontrado', detail: 'Os dados de saúde ainda não foram informados.' },
        });
        renderAt(`/app/clientes/${CLIENT}`);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acesso a este aluno acabou: o vínculo foi encerrado ou o acompanhamento venceu.',
        );
        expect(screen.queryByText('O aluno ainda não informou os dados de saúde.')).not.toBeInTheDocument();
    });

    it('com o vínculo encerrado, a tela mostra que o acesso acabou', async () => {
        reply('GET', '/professionals/me/clients', { status: 200, body: [] });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, {
            status: 404,
            body: { detail: 'Aluno ou paciente não encontrado.' },
        });
        renderAt(`/app/clientes/${CLIENT}`);

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acesso a este aluno acabou: o vínculo foi encerrado ou o acompanhamento venceu.',
        );
    });

    it('encerrar o vínculo pede confirmação', async () => {
        const user = userEvent.setup();
        reply('GET', '/professionals/me/clients', { status: 200, body: CLIENTS }, { status: 200, body: [] });
        reply('GET', `/professionals/me/clients/${CLIENT}/profile`, { status: 200, body: PROFILE });
        reply('GET', `/professionals/me/clients/${CLIENT}/health`, { status: 200, body: HEALTH });
        reply('POST', `/links/${LINK}/end`, { status: 200, body: { id: LINK, status: 'ENDED' } });
        renderAt(`/app/clientes/${CLIENT}`);

        await user.click(await screen.findByRole('button', { name: 'Encerrar vínculo' }));
        expect(calls.some((call) => call.path.endsWith('/end'))).toBe(false);
        await user.click(screen.getByRole('button', { name: 'Cancelar' }));
        expect(calls.some((call) => call.path.endsWith('/end'))).toBe(false);

        await user.click(screen.getByRole('button', { name: 'Encerrar vínculo' }));
        // Encerrar é destrutivo: o botão de confirmar vai no perigo (DEV-0214).
        expect(screen.getByRole('button', { name: 'Confirmar encerramento' })).toHaveClass('bg-destructive');
        await user.click(screen.getByRole('button', { name: 'Confirmar encerramento' }));

        expect(await screen.findByText('Vínculo encerrado.')).toBeInTheDocument();
        expect(calls.some((call) => call.method === 'POST' && call.path === `/links/${LINK}/end`)).toBe(true);
    });
});

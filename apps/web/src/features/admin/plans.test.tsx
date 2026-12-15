import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

const GET = 'GET http://localhost:8081/admin/plan-catalog';
const PUT = 'PUT http://localhost:8081/admin/plan-catalog';

const PLANS = {
    start: { price: 0, maxActiveClients: 3 },
    professional: { price: 49.9, maxActiveClients: 15 },
    unlimited: { price: 99.9, maxActiveClients: null },
};

const CATALOG = { plans: PLANS, priceChange: 'NEXT_CHARGE', changes: [] };

type Reply = { status: number; body?: unknown } | Promise<Response>;
let replies: Map<string, Reply>;
let requests: string[];
let bodies: unknown[];

beforeEach(() => {
    replies = new Map();
    requests = [];
    bodies = [];
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url}`;
            requests.push(key);
            if (typeof init?.body === 'string') bodies.push(JSON.parse(init.body));
            const reply = replies.get(key);
            if (!reply) return Promise.resolve(new Response(null, { status: 404 }));
            if (reply instanceof Promise) return reply;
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

const rows = (table: HTMLElement) =>
    within(table)
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
            within(row)
                .getAllByRole('cell')
                .map((cell) => cell.textContent),
        );

const plan = (name: string) => within(screen.getByRole('group', { name }));

async function openEditor() {
    const user = userEvent.setup();
    replies.set(GET, { status: 200, body: CATALOG });
    renderAt('/admin/planos');
    await user.click(await screen.findByRole('button', { name: 'Editar os números' }));
    return user;
}

async function retype(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, text: string) {
    await user.clear(field);
    if (text) await user.type(field, text);
}

const changes = () =>
    within(screen.getByRole('list', { name: 'O que muda' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);

describe('planos no admin (DEV-0332)', () => {
    it('pelo menu, o admin abre "Planos" e vê o catálogo em vigor, com "sem limite" no limite nulo', async () => {
        const user = userEvent.setup();
        replies.set(GET, { status: 200, body: CATALOG });
        renderAt('/admin');

        await user.click(await screen.findByRole('link', { name: 'Planos' }));

        expect(await screen.findByRole('heading', { name: 'Planos' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Planos' })).toHaveClass('bg-accent');
        expect(rows(await screen.findByRole('table', { name: 'Catálogo em vigor' }))).toEqual([
            ['Início', 'Grátis', 'até 3'],
            ['Profissional', 'R$ 49,90', 'até 15'],
            ['Ilimitado', 'R$ 99,90', 'sem limite'],
        ]);
        expect(screen.getByText('Nenhuma mudança nos números até agora.')).toBeInTheDocument();
        expect(requests).toEqual([GET]);
    });

    it('enquanto a leitura não volta, diz que está carregando, sem catálogo nem histórico vazio', async () => {
        replies.set(GET, new Promise<Response>(() => {}));
        renderAt('/admin/planos');

        expect(await screen.findByText('Carregando os planos…')).toHaveAttribute('role', 'status');
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.queryByText(/Nenhuma mudança/)).not.toBeInTheDocument();
    });

    it('a leitura que falha mostra a mensagem da API, sem catálogo nem histórico vazio', async () => {
        replies.set(GET, { status: 500, body: { detail: 'O serviço não respondeu.' } });
        renderAt('/admin/planos');

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Não foi possível carregar os planos: O serviço não respondeu.',
        );
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.queryByText(/Nenhuma mudança/)).not.toBeInTheDocument();
    });

    it('editar mostra o resumo do que muda, de → para, com os dois avisos, e salva o catálogo inteiro', async () => {
        const user = await openEditor();
        await retype(user, plan('Profissional').getByLabelText('Preço por mês (R$)'), '59,90');
        await retype(user, plan('Profissional').getByLabelText('Alunos ou pacientes ativos'), '20');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        expect(changes()).toEqual([
            'Profissional, preço por mês: R$ 49,90 → R$ 59,90',
            'Profissional, alunos ou pacientes ativos: até 15 → até 20',
        ]);
        const review = screen.getByRole('region', { name: 'Confira antes de salvar' });
        expect(review).toHaveTextContent(
            'O preço novo vale na próxima cobrança de quem já assina e na hora para quem assinar ou trocar de plano depois.',
        );
        expect(review).toHaveTextContent(
            'O limite novo de alunos ou pacientes ativos vale na hora para todos os profissionais do plano.',
        );
        expect(requests).toEqual([GET]);

        const saved = {
            start: PLANS.start,
            professional: { price: 59.9, maxActiveClients: 20 },
            unlimited: PLANS.unlimited,
        };
        replies.set(PUT, {
            status: 200,
            body: {
                ...CATALOG,
                plans: saved,
                changes: [
                    {
                        adminId: 'user-1',
                        changedAt: '2026-12-14T13:30:00Z',
                        previous: PLANS,
                        current: saved,
                    },
                ],
            },
        });
        await user.click(screen.getByRole('button', { name: 'Salvar' }));

        expect(
            await screen.findByText('Números salvos. A mudança já está no histórico.'),
        ).toBeInTheDocument();
        expect(bodies).toEqual([saved]);
        expect(rows(screen.getByRole('table', { name: 'Catálogo em vigor' }))).toEqual([
            ['Início', 'Grátis', 'até 3'],
            ['Profissional', 'R$ 59,90', 'até 20'],
            ['Ilimitado', 'R$ 99,90', 'sem limite'],
        ]);
        expect(screen.getByRole('region', { name: 'Histórico das mudanças' })).toHaveTextContent(
            '14/12/2026, 10:30 · Você',
        );
    });

    it('só o preço mudou: o resumo traz só o aviso do preço', async () => {
        const user = await openEditor();
        await retype(user, plan('Ilimitado').getByLabelText('Preço por mês (R$)'), '109,9');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        expect(changes()).toEqual(['Ilimitado, preço por mês: R$ 99,90 → R$ 109,90']);
        const review = screen.getByRole('region', { name: 'Confira antes de salvar' });
        expect(review).toHaveTextContent('O preço novo vale na próxima cobrança');
        expect(review).not.toHaveTextContent('O limite novo');
    });

    it('"Sem limite" vira limite nulo, e tirar a marca pede o número: só o aviso do limite', async () => {
        const user = await openEditor();
        await user.click(plan('Profissional').getByRole('checkbox', { name: 'Sem limite' }));
        await user.click(plan('Ilimitado').getByRole('checkbox', { name: 'Sem limite' }));
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        expect(plan('Ilimitado').getByText(/Informe quantos alunos ou pacientes ativos/)).toBeInTheDocument();
        expect(plan('Ilimitado').getByLabelText('Alunos ou pacientes ativos')).toHaveAttribute(
            'aria-invalid',
            'true',
        );

        await user.type(plan('Ilimitado').getByLabelText('Alunos ou pacientes ativos'), '50');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        expect(changes()).toEqual([
            'Profissional, alunos ou pacientes ativos: até 15 → sem limite',
            'Ilimitado, alunos ou pacientes ativos: sem limite → até 50',
        ]);
        const review = screen.getByRole('region', { name: 'Confira antes de salvar' });
        expect(review).toHaveTextContent('O limite novo de alunos ou pacientes ativos vale na hora');
        expect(review).not.toHaveTextContent('O preço novo');

        replies.set(PUT, { status: 200, body: CATALOG });
        await user.click(screen.getByRole('button', { name: 'Salvar' }));
        await screen.findByText('Números salvos. A mudança já está no histórico.');
        expect(bodies).toEqual([
            {
                start: PLANS.start,
                professional: { price: 49.9, maxActiveClients: null },
                unlimited: { price: 99.9, maxActiveClients: 50 },
            },
        ]);
    });

    it('sem nada mudado, não há resumo nem envio', async () => {
        const user = await openEditor();
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        expect(screen.getByRole('alert')).toHaveTextContent('Nenhum número mudou.');
        expect(screen.queryByRole('region', { name: 'Confira antes de salvar' })).not.toBeInTheDocument();
        expect(requests).toEqual([GET]);
    });

    it('preço fora do formato fica no campo, sem envio', async () => {
        const user = await openEditor();
        await retype(user, plan('Profissional').getByLabelText('Preço por mês (R$)'), '');
        await retype(user, plan('Ilimitado').getByLabelText('Preço por mês (R$)'), '99,999');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));

        for (const name of ['Profissional', 'Ilimitado']) {
            expect(plan(name).getByLabelText('Preço por mês (R$)')).toHaveAttribute('aria-invalid', 'true');
            expect(
                plan(name).getByText('Informe o preço em reais, com até duas casas decimais.'),
            ).toBeInTheDocument();
        }
        expect(screen.getByRole('alert')).toHaveTextContent('Confira os campos destacados.');
        expect(requests).toEqual([GET]);
    });

    it('a recusa da API volta à edição, com a mensagem dela no campo do plano', async () => {
        const user = await openEditor();
        await retype(user, plan('Profissional').getByLabelText('Alunos ou pacientes ativos'), '2');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));
        const message =
            'O plano Profissional não pode permitir menos alunos ou pacientes ativos que o plano Início.';
        replies.set(PUT, {
            status: 400,
            body: {
                detail: message,
                errors: [{ field: 'professional.maxActiveClients', message }],
            },
        });
        await user.click(screen.getByRole('button', { name: 'Salvar' }));

        const field = await plan('Profissional').findByLabelText('Alunos ou pacientes ativos');
        expect(field).toHaveAttribute('aria-invalid', 'true');
        expect(field).toHaveValue('2');
        expect(field).toHaveAccessibleDescription(message);
        expect(plan('Início').queryByText(message)).not.toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('Confira os campos destacados.');
    });

    it('a falha sem campo fica no resumo, com a mensagem da API', async () => {
        const user = await openEditor();
        await retype(user, plan('Ilimitado').getByLabelText('Preço por mês (R$)'), '120');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));
        replies.set(PUT, { status: 503, body: { detail: 'O serviço está indisponível.' } });
        await user.click(screen.getByRole('button', { name: 'Salvar' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('O serviço está indisponível.');
        expect(screen.getByRole('region', { name: 'Confira antes de salvar' })).toBeInTheDocument();
    });

    it('enquanto salva, o botão fica desativado e não envia duas vezes', async () => {
        const user = await openEditor();
        await retype(user, plan('Ilimitado').getByLabelText('Preço por mês (R$)'), '120');
        await user.click(screen.getByRole('button', { name: 'Revisar a mudança' }));
        replies.set(PUT, new Promise<Response>(() => {}));
        await user.click(screen.getByRole('button', { name: 'Salvar' }));

        const saving = await screen.findByRole('button', { name: 'Salvando…' });
        expect(saving).toBeDisabled();
        await user.click(saving);
        expect(requests.filter((request) => request === PUT)).toHaveLength(1);
    });

    it('o histórico mostra quando, quem e o de → para, da troca mais nova para a mais antiga', async () => {
        replies.set(GET, {
            status: 200,
            body: {
                ...CATALOG,
                changes: [
                    {
                        adminId: 'abcdef12-3456-7890-abcd-ef1234567890',
                        changedAt: '2026-12-01T12:00:00Z',
                        previous: { ...PLANS, start: { price: 0, maxActiveClients: 5 } },
                        current: PLANS,
                    },
                    {
                        adminId: 'user-1',
                        changedAt: '2026-12-10T21:15:00Z',
                        previous: PLANS,
                        current: { ...PLANS, unlimited: { price: 89.9, maxActiveClients: null } },
                    },
                ],
            },
        });
        renderAt('/admin/planos');

        const history = within(await screen.findByRole('region', { name: 'Histórico das mudanças' }));
        const entries = history
            .getAllByRole('listitem')
            .filter((item) => item.parentElement?.tagName === 'OL');
        expect(entries.map((entry) => entry.textContent)).toEqual([
            '10/12/2026, 18:15 · VocêIlimitado, preço por mês: R$ 99,90 → R$ 89,90',
            '01/12/2026, 09:00 · Outro admin (id abcdef12)Início, alunos ou pacientes ativos: até 5 → até 3',
        ]);
    });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import type { Role } from '@/features/auth/authClient';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import type { Subscription } from '@/lib/api';

import { changeTakesEffect } from './subscription';
import { SubscriptionPage } from './SubscriptionPage';

const BASE = 'http://localhost:8081/professionals/me/subscription';
const CLIENTS = 'GET http://localhost:8082/professionals/me/clients';
const PAID_UNTIL = '2027-01-11T03:00:00Z';
const PLANS = [
    { plan: 'START', price: 0, maxActiveClients: 3 },
    { plan: 'PROFESSIONAL', price: 49.9, maxActiveClients: 15 },
    { plan: 'UNLIMITED', price: 99.9, maxActiveClients: null },
];

function subscription(overrides: Record<string, unknown> = {}) {
    return {
        plan: 'START',
        status: 'FREE',
        paidUntil: null,
        maxActiveClients: 3,
        registration: 'VERIFIED',
        plans: PLANS,
        billingPlan: null,
        ...overrides,
    };
}

/** Assinatura paga do plano, cobrada no Asaas pelo `billingPlan` (o mesmo plano, se não vier outro). */
function paid(plan: string, overrides: Record<string, unknown> = {}) {
    const max = PLANS.find((option) => option.plan === plan)?.maxActiveClients ?? null;
    return subscription({
        plan,
        status: 'ACTIVE',
        paidUntil: PAID_UNTIL,
        maxActiveClients: max,
        billingPlan: plan,
        ...overrides,
    });
}

/** A lista de clientes com `active` dentro do acompanhamento e `expired` vencidos ainda renováveis. */
function clients(active: number, expired = 0) {
    return [
        ...Array.from({ length: active }, () => ({ expired: false })),
        ...Array.from({ length: expired }, () => ({ expired: true })),
    ];
}

/** Agora, para a troca que vale na hora. */
const NOW = new Date().toISOString();

/** A linha dos clientes ativos, depois que a contagem chega. */
async function expectActiveClients(text: string, label = 'Alunos ativos:') {
    await waitFor(() => expect(screen.getByText(label).parentElement).toHaveTextContent(text));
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
    replies.set(CLIENTS, { status: 200, body: clients(2) });
    vi.stubGlobal('location', { ...window.location, assign });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url.replace(BASE, '') || '/'}`;
            calls.push(key);
            if (typeof init?.body === 'string') bodies.set(key, JSON.parse(init.body));
            const reply = replies.get(key);
            if (!reply) return Promise.reject(new Error(`chamada inesperada: ${key}`));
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

function renderAt(path: string, roles: Role[] = ['personal']) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith(...roles) })}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/app/assinatura" element={<SubscriptionPage />} />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

describe('tela de plano e assinatura (DEV-0102, DEV-0301)', () => {
    it('no Início, mostra o plano, o limite, os clientes ativos e os planos pagos com os preços da API', async () => {
        // Os vencidos ainda renováveis não contam como ativos (DEV-0246).
        replies.set(CLIENTS, { status: 200, body: clients(2, 1) });
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(/plano Início, grátis, com até 3 alunos ativos\./),
        ).toBeInTheDocument();
        // O plano vai em etiqueta, com a frase ao lado (DEV-0217).
        expect(screen.getByText('Início')).toHaveClass('rounded-full');
        await expectActiveClients('Alunos ativos: 2');
        expect(screen.getByText(/R\$\s?49,90 por mês, com até 15 alunos ativos\./)).toHaveTextContent(
            /^Profissional:/,
        );
        expect(screen.getByText(/R\$\s?99,90 por mês, sem limite de alunos ativos\./)).toHaveTextContent(
            /^Ilimitado:/,
        );
        // O Início não se assina: não há checkout para ele.
        expect(screen.getAllByRole('button', { name: /^Assinar o/ })).toHaveLength(2);
        // O estado fica no cartão da camada base (DEV-0217); a escolha do plano, em outro cartão.
        const card = screen.getByText('Início').closest('section');
        expect(card).toHaveClass('rounded-lg', 'border-border', 'bg-card');
        expect(card).toHaveTextContent(/plano Início, grátis/);
        const offer = screen.getByRole('heading', { name: 'Assinar um plano pago' }).closest('section');
        expect(
            within(offer as HTMLElement).getByRole('button', { name: 'Assinar o Profissional com cartão' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Trocar de plano' })).not.toBeInTheDocument();
        // Sem período pago, não há aviso de cancelamento nem de troca agendada.
        expect(screen.queryByText(/Assinatura cancelada/)).not.toBeInTheDocument();
        expect(screen.queryByText(/Troca agendada/)).not.toBeInTheDocument();
    });

    it('ativa, mostra o plano, até quando vale e o limite, sem checkout e com a troca de plano', async () => {
        replies.set('GET /', { status: 200, body: paid('UNLIMITED') });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(/plano Ilimitado ativo, até 11\/01\/2027, sem limite de alunos ativos\./),
        ).toBeInTheDocument();
        expect(screen.getByText('Ilimitado')).toHaveClass('rounded-full');
        expect(screen.queryByRole('button', { name: /^Assinar o/ })).not.toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'Trocar de plano' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Mudar para o Profissional' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Voltar ao Início' })).toBeInTheDocument();
        // O plano que já é cobrado não aparece como troca.
        expect(screen.queryByRole('button', { name: 'Mudar para o Ilimitado' })).not.toBeInTheDocument();
    });

    // FR-60, DEV-0231: sem o registro conferido, a tela explica por que o Início não libera clientes.
    it('no Início com o registro em conferência ou recusado, explica por que não libera clientes', async () => {
        replies.set('GET /', {
            status: 200,
            body: subscription({ maxActiveClients: 0, registration: 'DECLARED' }),
        });
        const first = renderAt('/app/assinatura');
        expect(
            await screen.findByText(/Seu registro no conselho ainda está em conferência/),
        ).toBeInTheDocument();
        first.unmount();

        replies.set('GET /', {
            status: 200,
            body: subscription({ maxActiveClients: 0, registration: 'REJECTED' }),
        });
        renderAt('/app/assinatura');
        expect(await screen.findByText(/Não conseguimos conferir seu registro/)).toBeInTheDocument();
        expect(screen.queryByText(/ainda está em conferência/)).not.toBeInTheDocument();
    });

    // O Início pode ficar sem nenhum cliente (decisão do Tito em 01/12/2026): a frase não diz "até 0".
    it('no Início sem clientes, diz que nenhum cliente ativo cabe', async () => {
        replies.set('GET /', { status: 200, body: subscription({ maxActiveClients: 0 }) });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/plano Início, grátis, sem alunos ativos\./)).toBeInTheDocument();
    });

    // DEV-0356: o limite do plano usa o termo da profissão; com as duas, o texto comum.
    it.each([
        { roles: ['nutritionist'] as Role[], label: 'Pacientes ativos:', many: 'pacientes' },
        {
            roles: ['personal', 'nutritionist'] as Role[],
            label: 'Alunos e pacientes ativos:',
            many: 'alunos e pacientes',
        },
    ])('o limite do plano fala em $many para $roles', async ({ roles, label, many }) => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura', roles);

        expect(
            await screen.findByText(new RegExp(`plano Início, grátis, com até 3 ${many} ativos\\.`)),
        ).toBeInTheDocument();
        await expectActiveClients(`${label} 2`, label);
        expect(screen.getByText(new RegExp(`sem limite de ${many} ativos\\.`))).toHaveTextContent(
            /^Ilimitado:/,
        );
        expect(screen.queryByText(/cliente/i)).not.toBeInTheDocument();
    });

    it('assinar pede o checkout do plano escolhido e leva ao link do Asaas', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: subscription() });
        replies.set('POST /checkout', {
            status: 201,
            body: {
                checkoutUrl: 'https://sandbox.asaas.com/checkoutSession/abc',
                value: 49.9,
                plan: 'PROFESSIONAL',
            },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Assinar o Profissional com cartão' }));

        await waitFor(() =>
            expect(assign).toHaveBeenCalledWith('https://sandbox.asaas.com/checkoutSession/abc'),
        );
        expect(bodies.get('POST /checkout')).toEqual({ plan: 'PROFESSIONAL' });
    });

    it('o erro do checkout aparece com a mensagem da API, sem sair da tela', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: subscription() });
        replies.set('POST /checkout', {
            status: 409,
            body: { detail: 'Já existe uma assinatura no Asaas para esta conta.' },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Assinar o Ilimitado com cartão' }));

        // O erro é anunciado ao leitor de tela, não só escrito (critério 4).
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Já existe uma assinatura no Asaas para esta conta.',
        );
        expect(bodies.get('POST /checkout')).toEqual({ plan: 'UNLIMITED' });
        expect(assign).not.toHaveBeenCalled();
    });

    it('o erro ao carregar a assinatura avisa e deixa tentar de novo', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 500, body: { detail: 'Falhou.' } });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/Não foi possível carregar a assinatura/)).toBeInTheDocument();
        replies.set('GET /', { status: 200, body: subscription() });
        await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByText(/plano Início, grátis/)).toBeInTheDocument();
    });

    it('na volta com sucesso, avisa que a confirmação vem do Asaas, põe o foco no aviso e lê o estado de novo', async () => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura?retorno=sucesso');

        const notice = await screen.findByText(/A confirmação chega do Asaas em instantes/);
        await waitFor(() => expect(notice).toHaveFocus());
        // O retorno do pagamento vai no aviso da camada base (DEV-0217).
        expect(notice).toHaveClass('bg-accent');
        await waitFor(() =>
            expect(calls.filter((call) => call === 'GET /').length).toBeGreaterThanOrEqual(1),
        );
    });

    it('na volta cancelada, avisa que nada foi cobrado, com o foco no aviso', async () => {
        replies.set('GET /', { status: 200, body: subscription() });
        renderAt('/app/assinatura?retorno=cancelado');

        const notice = await screen.findByText('Pagamento cancelado. Nada foi cobrado.');
        await waitFor(() => expect(notice).toHaveFocus());
        expect(notice).toHaveClass('rounded-md', 'border-border');
    });
});

describe('troca de plano (DEV-0301)', () => {
    it('subir vale agora, sem cobrar a diferença, e a confirmação manda o plano e lê o estado de novo', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: paid('PROFESSIONAL') });
        replies.set('PUT /plan', {
            status: 200,
            body: {
                plan: 'UNLIMITED',
                effectiveAt: NOW,
                maxActiveClients: null,
                changed: true,
            },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Mudar para o Ilimitado' }));

        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Ilimitado?' });
        await waitFor(() => expect(panel).toHaveFocus());
        expect(panel).toHaveTextContent(/A troca vale agora, sem cobrança da diferença/);
        expect(panel).toHaveTextContent(/R\$\s?99,90 por mês/);
        // O Ilimitado não tem limite: nada de aviso de clientes.
        expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
        const before = calls.filter((call) => call === 'GET /').length;

        await user.click(within(panel).getByRole('button', { name: 'Confirmar a troca' }));

        const result = await screen.findByText('Pronto: o plano Ilimitado já vale.');
        await waitFor(() => expect(result).toHaveFocus());
        expect(bodies.get('PUT /plan')).toEqual({ plan: 'UNLIMITED' });
        await waitFor(() => expect(calls.filter((call) => call === 'GET /').length).toBeGreaterThan(before));
        expect(screen.queryByRole('group')).not.toBeInTheDocument();
    });

    it('descer vale no fim do período pago e avisa das travas quando os clientes ativos passam do limite', async () => {
        const user = userEvent.setup();
        replies.set(CLIENTS, { status: 200, body: clients(16, 3) });
        replies.set('GET /', { status: 200, body: paid('UNLIMITED') });
        replies.set('PUT /plan', {
            status: 200,
            body: { plan: 'PROFESSIONAL', effectiveAt: PAID_UNTIL, maxActiveClients: 15, changed: true },
        });
        renderAt('/app/assinatura');

        await expectActiveClients('Alunos ativos: 16');
        await user.click(screen.getByRole('button', { name: 'Mudar para o Profissional' }));

        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Profissional?' });
        expect(panel).toHaveTextContent(/A troca vale em 11\/01\/2027, no fim do período já pago/);
        expect(panel).toHaveTextContent(/até lá, segue o plano Ilimitado/);
        expect(within(panel).getByRole('alert')).toHaveTextContent(
            /Você tem 16 alunos ativos, e o plano Profissional permite 15\. A partir de 11\/01\/2027, você não cria, edita nem publica fichas de treino e planos alimentares/,
        );

        await user.click(within(panel).getByRole('button', { name: 'Confirmar a troca' }));

        expect(
            await screen.findByText('Troca agendada: o plano Profissional vale a partir de 11/01/2027.'),
        ).toBeInTheDocument();
        expect(bodies.get('PUT /plan')).toEqual({ plan: 'PROFESSIONAL' });
    });

    it('descer com os clientes ativos dentro do limite não avisa de travas', async () => {
        const user = userEvent.setup();
        // 15 ativos e 4 vencidos: os vencidos não contam (DEV-0246).
        replies.set(CLIENTS, { status: 200, body: clients(15, 4) });
        replies.set('GET /', { status: 200, body: paid('UNLIMITED') });
        renderAt('/app/assinatura');

        await expectActiveClients('Alunos ativos: 15');
        await user.click(screen.getByRole('button', { name: 'Mudar para o Profissional' }));

        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Profissional?' });
        expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('voltar ao Início cancela no Asaas, o plano segue até o fim do período, e Voltar fecha sem trocar', async () => {
        const user = userEvent.setup();
        replies.set(CLIENTS, { status: 200, body: clients(5) });
        replies.set('GET /', { status: 200, body: paid('PROFESSIONAL') });
        renderAt('/app/assinatura');

        await expectActiveClients('Alunos ativos: 5');
        await user.click(screen.getByRole('button', { name: 'Voltar ao Início' }));

        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Início?' });
        expect(panel).toHaveTextContent(
            /A assinatura é cancelada no Asaas\. O plano Profissional segue até 11\/01\/2027; depois, você volta ao Início\./,
        );
        expect(within(panel).getByRole('alert')).toHaveTextContent(
            /Você tem 5 alunos ativos, e o plano Início permite 3\. A partir de 11\/01\/2027/,
        );

        await user.click(within(panel).getByRole('button', { name: 'Voltar' }));

        expect(screen.queryByRole('group')).not.toBeInTheDocument();
        expect(calls).not.toContain('PUT /plan');
    });

    it('sem a contagem de clientes, avisa do limite em geral antes de descer', async () => {
        const user = userEvent.setup();
        replies.set(CLIENTS, { status: 500, body: { detail: 'Falhou.' } });
        replies.set('GET /', { status: 200, body: paid('UNLIMITED') });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/não foi possível contar agora/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Mudar para o Profissional' }));

        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Profissional?' });
        expect(within(panel).getByRole('alert')).toHaveTextContent(
            /O plano Profissional permite 15 alunos ativos\. Se você tiver mais que isso, você não cria/,
        );
    });

    it('o erro da troca aparece com a mensagem da API e mantém o painel aberto', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: paid('PROFESSIONAL') });
        replies.set('PUT /plan', { status: 409, body: { detail: 'Sem assinatura para trocar.' } });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Mudar para o Ilimitado' }));
        const panel = screen.getByRole('group', { name: 'Confirmar a troca para o Ilimitado?' });
        await user.click(within(panel).getByRole('button', { name: 'Confirmar a troca' }));

        // O erro é anunciado ao leitor de tela, não só escrito (critério 4).
        expect(await within(panel).findByRole('alert')).toHaveTextContent('Sem assinatura para trocar.');
    });

    it('a descida agendada aparece no estado, e voltar ao plano em vigor vale agora', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: paid('UNLIMITED', { billingPlan: 'PROFESSIONAL' }) });
        replies.set('PUT /plan', {
            status: 200,
            body: {
                plan: 'UNLIMITED',
                effectiveAt: NOW,
                maxActiveClients: null,
                changed: true,
            },
        });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(
                /Troca agendada: a partir de 11\/01\/2027, seu plano passa a ser o Profissional\./,
            ),
        ).toBeInTheDocument();
        // O Profissional já é o plano cobrado: as trocas são para o Ilimitado e para o Início.
        expect(screen.queryByRole('button', { name: 'Mudar para o Profissional' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Mudar para o Ilimitado' }));

        expect(screen.getByRole('group', { name: 'Confirmar a troca para o Ilimitado?' })).toHaveTextContent(
            /A troca vale agora/,
        );
    });

    it('cancelada, diz até quando o plano vale e não oferece checkout nem troca', async () => {
        replies.set('GET /', { status: 200, body: paid('UNLIMITED', { billingPlan: null }) });
        renderAt('/app/assinatura');

        expect(
            await screen.findByText(
                /Assinatura cancelada: o plano Ilimitado vale até 11\/01\/2027; depois, você volta ao Início/,
            ),
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Assinar o/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Trocar de plano' })).not.toBeInTheDocument();
    });

    it('trocar para o plano que já é cobrado diz que nada mudou', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: paid('PROFESSIONAL') });
        replies.set('PUT /plan', {
            status: 200,
            body: {
                plan: 'UNLIMITED',
                effectiveAt: NOW,
                maxActiveClients: null,
                changed: false,
            },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Mudar para o Ilimitado' }));
        await user.click(screen.getByRole('button', { name: 'Confirmar a troca' }));

        expect(
            await screen.findByText('Sua assinatura já é do plano Ilimitado. Nada mudou.'),
        ).toBeInTheDocument();
    });
});

describe('valor da cobrança (DEV-0362)', () => {
    /** A linha do valor cobrado hoje, no cartão do estado. */
    function billingLine() {
        return screen.getByText('Cobrança:').parentElement;
    }

    it('mostra o valor que a assinatura cobra hoje e avisa o preço da próxima cobrança', async () => {
        replies.set('GET /', {
            status: 200,
            body: paid('PROFESSIONAL', { billingValue: 39.9, nextBillingValue: 49.9 }),
        });
        renderAt('/app/assinatura');

        await waitFor(() => expect(billingLine()).toHaveTextContent(/^Cobrança: R\$\s?39,90 por mês\.$/));
        // O aviso é anunciado ao leitor de tela, como os outros avisos do estado.
        const notice = screen.getByText(/Depois da próxima cobrança/);
        expect(notice).toHaveTextContent(
            /^Depois da próxima cobrança, a assinatura passa a R\$\s?49,90 por mês\.$/,
        );
        expect(notice).toHaveAttribute('role', 'status');
    });

    it('sem preço novo, mostra o valor cobrado e nenhum aviso', async () => {
        replies.set('GET /', {
            status: 200,
            body: paid('PROFESSIONAL', { billingValue: 39.9, nextBillingValue: null }),
        });
        renderAt('/app/assinatura');

        await waitFor(() => expect(billingLine()).toHaveTextContent(/R\$\s?39,90 por mês\./));
        expect(screen.queryByText(/Depois da próxima cobrança/)).not.toBeInTheDocument();
    });

    it('com o valor desconhecido, mostra o preço do plano cobrado no catálogo, sem aviso', async () => {
        // A descida agendada: o plano em vigor é o Ilimitado, e o Asaas já cobra o Profissional. O servidor manda o
        // preço do catálogo no nextBillingValue quando o valor é desconhecido (DEV-0361).
        replies.set('GET /', {
            status: 200,
            body: paid('UNLIMITED', {
                billingPlan: 'PROFESSIONAL',
                billingValue: null,
                nextBillingValue: 49.9,
            }),
        });
        renderAt('/app/assinatura');

        await waitFor(() => expect(billingLine()).toHaveTextContent(/^Cobrança: R\$\s?49,90 por mês\.$/));
        expect(screen.queryByText(/Depois da próxima cobrança/)).not.toBeInTheDocument();
    });

    it('sem assinatura viva, não mostra cobrança nem aviso', async () => {
        replies.set('GET /', {
            status: 200,
            body: paid('UNLIMITED', { billingPlan: null, billingValue: null, nextBillingValue: null }),
        });
        renderAt('/app/assinatura');

        expect(await screen.findByText(/Assinatura cancelada/)).toBeInTheDocument();
        expect(screen.queryByText('Cobrança:')).not.toBeInTheDocument();
        expect(screen.queryByText(/Depois da próxima cobrança/)).not.toBeInTheDocument();
    });
});

describe('resultado da troca (DEV-0301)', () => {
    // O effectiveAt é o "agora" do servidor; um relógio um pouco à frente não faz a troca parecer agendada.
    it('com o relógio do servidor um pouco adiantado, a subida aparece como já valendo', async () => {
        const user = userEvent.setup();
        replies.set('GET /', { status: 200, body: paid('PROFESSIONAL') });
        replies.set('PUT /plan', {
            status: 200,
            body: {
                plan: 'UNLIMITED',
                effectiveAt: new Date(Date.now() + 60_000).toISOString(),
                maxActiveClients: null,
                changed: true,
            },
        });
        renderAt('/app/assinatura');

        await user.click(await screen.findByRole('button', { name: 'Mudar para o Ilimitado' }));
        await user.click(screen.getByRole('button', { name: 'Confirmar a troca' }));

        expect(await screen.findByText('Pronto: o plano Ilimitado já vale.')).toBeInTheDocument();
    });
});

describe('quando a troca vale (DEV-0300)', () => {
    it('sem período pago, até a volta ao Início vale agora', () => {
        const unpaid = subscription({ billingPlan: 'UNLIMITED' }) as unknown as Subscription;
        expect(changeTakesEffect(unpaid, 'START')).toBeNull();
        expect(changeTakesEffect(unpaid, 'PROFESSIONAL')).toBeNull();
    });

    // O período pago já vencido, com a cobrança seguinte em aberto no Asaas: nada a esperar.
    it('com o período pago vencido, descer vale agora', () => {
        const overdue = subscription({
            paidUntil: '2026-11-01T03:00:00Z',
            billingPlan: 'UNLIMITED',
        }) as unknown as Subscription;
        expect(changeTakesEffect(overdue, 'PROFESSIONAL')).toBeNull();
    });

    it('com período pago, descer vale no fim dele e subir vale agora', () => {
        const active = paid('PROFESSIONAL') as unknown as Subscription;
        expect(changeTakesEffect(active, 'START')).toEqual(new Date(PAID_UNTIL));
        expect(changeTakesEffect(active, 'UNLIMITED')).toBeNull();
    });
});

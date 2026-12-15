import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import type { WorkoutPlan } from '@/lib/trainingApi';

import { PlanEditorPage } from './PlanEditorPage';
import { PlansSection } from './PlansSection';

const API = 'http://localhost:8083';
const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const PLAN = 'p-1';
const SQUAT = 'e-squat';
const PRESS = 'e-press';
const NOW = new Date(2026, 10, 24, 12);

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
let requests: { key: string; body?: unknown }[];

const item = (exerciseId: string, extra: Record<string, unknown> = {}) => ({
    exerciseId,
    sets: 3,
    repsMin: 10,
    repsMax: 10,
    loadKg: null,
    restSeconds: null,
    note: null,
    technique: null,
    alternatives: [],
    ...extra,
});

const plan = (extra: Partial<WorkoutPlan> = {}): WorkoutPlan => ({
    id: PLAN,
    clientId: CLIENT,
    status: 'DRAFT',
    version: 1,
    name: 'Pernas',
    startsOn: '2026-11-24',
    validityWeeks: 8,
    expiresOn: '2027-01-19',
    divisions: [{ letter: 'A', name: 'Pernas', items: [item(SQUAT)] }],
    createdAt: '2026-11-24T12:00:00Z',
    updatedAt: '2026-11-24T12:00:00Z',
    alerts: [],
    ...extra,
});

beforeEach(() => {
    replies = new Map();
    requests = [];
    replies.set(`GET /exercises/${SQUAT}`, { status: 200, body: { id: SQUAT, name: 'Agachamento livre' } });
    replies.set(`GET /exercises/${PRESS}`, { status: 200, body: { id: PRESS, name: 'Leg press' } });
    vi.stubGlobal(
        'fetch',
        vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
            const url = input instanceof URL ? input.href : typeof input === 'string' ? input : input.url;
            const key = `${init?.method ?? 'GET'} ${url.replace(API, '')}`;
            requests.push({
                key,
                body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
            });
            const reply = replies.get(key);
            if (!reply) return Promise.reject(new Error(`rota inesperada: ${key}`));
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

function renderAt(path: string) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('personal') })}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/app/clientes/:clientId" element={<PlansSection clientId={CLIENT} />} />
                        <Route
                            path="/app/clientes/:clientId/fichas/nova"
                            element={<PlanEditorPage now={NOW} />}
                        />
                        <Route
                            path="/app/clientes/:clientId/fichas/:planId"
                            element={<PlanEditorPage now={NOW} />}
                        />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const sent = (key: string) => requests.filter((request) => request.key === key);

describe('fichas do aluno', () => {
    it('lista as fichas com o estado, a versão e o vencimento', async () => {
        replies.set(`GET /clients/${CLIENT}/plans`, {
            status: 200,
            body: [
                plan({ status: 'PUBLISHED', version: 2 }),
                plan({ id: 'p-0', name: 'Antiga', status: 'REPLACED' }),
            ],
        });
        renderAt(`/app/clientes/${CLIENT}`);

        const section = await screen.findByRole('region', { name: 'Fichas de treino' });
        // A seção fica num cartão no detalhe do cliente (DEV-0214).
        expect(section).toHaveClass('bg-card');
        expect(await within(section).findByRole('link', { name: 'Pernas' })).toHaveAttribute(
            'href',
            `/app/clientes/${CLIENT}/fichas/${PLAN}`,
        );
        expect(section).toHaveTextContent('Publicada · versão 2 · vence em 2027-01-19');
        expect(section).toHaveTextContent('Substituída');
        expect(within(section).getByRole('link', { name: 'Nova ficha' })).toHaveAttribute(
            'href',
            `/app/clientes/${CLIENT}/fichas/nova`,
        );
    });
});

describe('editor de ficha', () => {
    it('cria o rascunho com exercício do catálogo, mostra o alerta e publica com confirmação', async () => {
        const user = userEvent.setup();
        replies.set('GET /exercises?name=agach&size=10', {
            status: 200,
            body: { items: [{ id: SQUAT, name: 'Agachamento livre' }], total: 1, page: 0, size: 10 },
        });
        const alert = {
            divisionPosition: 0,
            divisionLetter: 'A',
            itemPosition: 0,
            exerciseId: SQUAT,
            alternative: false,
            region: 'KNEE' as const,
            restrictionId: 'r-1',
            description: 'Condromalácia patelar.',
        };
        replies.set(`POST /clients/${CLIENT}/plans`, { status: 201, body: plan({ alerts: [alert] }) });
        // Depois de criar, a tela vai para o endereço da ficha e relê.
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan({ alerts: [alert] }) });
        replies.set(`GET /clients/${CLIENT}/plans`, { status: 200, body: [] });
        replies.set(`POST /plans/${PLAN}/publish`, {
            status: 200,
            body: plan({ status: 'PUBLISHED', publishedAt: '2026-11-24T13:00:00Z', alerts: [alert] }),
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/nova`);

        await user.type(screen.getByLabelText('Nome da ficha'), 'Pernas');
        await user.type(screen.getByLabelText('Nome da divisão A'), 'Pernas');
        await user.type(screen.getByLabelText('Buscar exercício para o treino A'), 'agach');
        await user.click(screen.getAllByRole('button', { name: 'Buscar' })[0]!);
        await user.click(await screen.findByRole('button', { name: 'Adicionar Agachamento livre' }));
        // O exercício escolhido entra na aba aberta e o foco vai para as séries dele (DEV-0264).
        expect(screen.getByLabelText('Séries de Agachamento livre')).toHaveFocus();
        await user.clear(screen.getByLabelText('Séries de Agachamento livre'));
        // Os campos numéricos não aceitam letra (DEV-0260); a carga aceita a vírgula, os inteiros não.
        const sets = screen.getByLabelText('Séries de Agachamento livre');
        const repsMax = screen.getByLabelText('Até (faixa) de Agachamento livre');
        const load = screen.getByLabelText('Carga (kg) de Agachamento livre');
        const rest = screen.getByLabelText('Descanso (s) de Agachamento livre');
        const weeks = screen.getByLabelText('Validade (semanas)');
        await user.type(sets, '4s');
        await user.type(repsMax, '1r,2');
        await user.type(load, '60,5kg');
        await user.type(rest, 'x');
        await user.clear(weeks);
        await user.type(weeks, '8 semanas');
        expect(sets).toHaveValue('4');
        expect(repsMax).toHaveValue('12');
        expect(load).toHaveValue('60,5');
        expect(rest).toHaveValue('');
        expect(weeks).toHaveValue('8');
        expect(sets).toHaveAttribute('inputmode', 'numeric');
        expect(load).toHaveAttribute('inputmode', 'decimal');
        expect(screen.getByLabelText('Repetições de Agachamento livre').parentElement).toHaveAttribute(
            'data-unit',
            'reps',
        );
        expect(repsMax.parentElement).toHaveAttribute('data-unit', 'reps');
        expect(load.parentElement).toHaveAttribute('data-unit', 'kg');
        expect(rest.parentElement).toHaveAttribute('data-unit', 's');
        // A técnica fica nos detalhes da linha (DEV-0264).
        await user.click(
            within(screen.getByRole('article', { name: 'Agachamento livre' })).getByRole('button', {
                name: 'Detalhes',
            }),
        );
        await user.selectOptions(screen.getByLabelText('Técnica de Agachamento livre'), 'DROP_SET');
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        // Alerta, não bloqueio: a ficha foi salva e o alerta aparece no item.
        expect(await screen.findByRole('note')).toHaveTextContent(
            'Atenção: o exercício envolve joelho, região restrita do aluno — Condromalácia patelar.',
        );
        expect(sent(`POST /clients/${CLIENT}/plans`)[0]?.body).toEqual({
            baseVersion: null,
            name: 'Pernas',
            startsOn: '2026-11-24',
            validityWeeks: 8,
            divisions: [
                {
                    name: 'Pernas',
                    items: [
                        {
                            exerciseId: SQUAT,
                            sets: 4,
                            repsMin: 10,
                            repsMax: 12,
                            loadKg: 60.5,
                            restSeconds: null,
                            note: null,
                            technique: 'DROP_SET',
                            alternatives: [],
                        },
                    ],
                },
            ],
        });

        // Depois de criar, a tela vai para o endereço da ficha e busca o nome do exercício antes de mostrar o editor
        // (DEV-0157). Essa busca só sai da tela nova: depois dela, o editor de criação já saiu, e o botão encontrado
        // é o do editor carregado. Sem esperar, o clique às vezes caía na tela em "Carregando a ficha…".
        await waitFor(() => expect(sent(`GET /exercises/${SQUAT}`).length).toBeGreaterThan(0));
        await user.click(await screen.findByRole('button', { name: 'Publicar' }));
        expect(screen.getByRole('group', { name: 'Confirmar publicação' })).toBeInTheDocument();
        expect(sent(`POST /plans/${PLAN}/publish`)).toHaveLength(0);
        await user.click(screen.getByRole('button', { name: 'Confirmar publicação' }));
        await waitFor(() => expect(sent(`POST /plans/${PLAN}/publish`)).toHaveLength(1));
        expect(await screen.findByText('Ficha publicada: o aluno já vê no app.')).toBeInTheDocument();
    });

    it('valida como a API antes de enviar e mostra no item o erro que a API devolver', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`PUT /plans/${PLAN}`, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [
                    {
                        field: 'divisions[0].items[0].exerciseId',
                        message:
                            'Exercício indisponível: ele não existe, foi arquivado ou é de outro personal.',
                    },
                ],
            },
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const sets = await screen.findByLabelText('Séries de Agachamento livre');
        await user.clear(screen.getByLabelText('Nome da ficha'));
        await user.type(screen.getByLabelText('Nome da ficha'), 'P');
        await user.clear(sets);
        await user.type(sets, '0');
        await user.type(screen.getByLabelText('Até (faixa) de Agachamento livre'), '8');
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        expect(screen.getByText('O nome da ficha precisa ter de 2 a 80 caracteres.')).toBeInTheDocument();
        expect(screen.getByText('As séries vão de 1 a 20.')).toBeInTheDocument();
        expect(screen.getByText('O máximo da faixa vai do mínimo até 100.')).toBeInTheDocument();
        expect(sets).toHaveAttribute('aria-invalid', 'true');
        expect(sent(`PUT /plans/${PLAN}`)).toHaveLength(0);

        await user.type(screen.getByLabelText('Nome da ficha'), 'ernas');
        await user.clear(sets);
        await user.type(sets, '3');
        await user.clear(screen.getByLabelText('Até (faixa) de Agachamento livre'));
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        expect(
            await screen.findByText(
                'Exercício indisponível: ele não existe, foi arquivado ou é de outro personal.',
            ),
        ).toBeInTheDocument();
    });

    it('não publica com divisão sem exercício', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, {
            status: 200,
            body: plan({
                divisions: [
                    { letter: 'A', items: [item(SQUAT)] },
                    { letter: 'B', items: [] },
                ],
            }),
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        await user.click(await screen.findByRole('button', { name: 'Publicar' }));

        expect(screen.getByText('Cada divisão precisa de ao menos um exercício.')).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Confirmar publicação' })).not.toBeInTheDocument();
    });

    it('editar a publicada avisa da nova versão, manda a versão base e recarrega num conflito', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan({ status: 'PUBLISHED' }) });
        replies.set(`PUT /plans/${PLAN}`, { status: 409, body: { detail: 'A ficha mudou.' } });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        expect(await screen.findByText(/salvar cria a versão 2/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Publicar' })).not.toBeInTheDocument();
        await user.clear(screen.getByLabelText('Nome da ficha'));
        await user.type(screen.getByLabelText('Nome da ficha'), 'Pernas pesado');

        replies.set(`GET /plans/${PLAN}`, {
            status: 200,
            body: plan({ status: 'PUBLISHED', version: 2, name: 'Pernas do colega' }),
        });
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        expect(sent(`PUT /plans/${PLAN}`)[0]?.body).toMatchObject({ baseVersion: 1, name: 'Pernas pesado' });
        expect(await screen.findByDisplayValue('Pernas do colega')).toBeInTheDocument();
        expect(screen.getByText(/salvar cria a versão 3/)).toBeInTheDocument();
    });

    // DEV-0353: o 409 da edição concorrente (ou o sem `reason`, de servidor antigo) recarrega a ficha; o de estado
    // mostra o `detail` da API e mantém o que a pessoa editou.
    describe('conflito ao salvar decidido pelo reason', () => {
        const CHANGED = 'A ficha mudou desde que você a abriu. Ela foi recarregada com o que está salvo.';

        async function saveWithConflict(body: Record<string, unknown>) {
            const user = userEvent.setup();
            replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan({ status: 'PUBLISHED' }) });
            replies.set(`PUT /plans/${PLAN}`, { status: 409, body });
            renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

            await user.clear(await screen.findByLabelText('Nome da ficha'));
            await user.type(screen.getByLabelText('Nome da ficha'), 'Pernas pesado');
            replies.set(`GET /plans/${PLAN}`, {
                status: 200,
                body: plan({ status: 'PUBLISHED', version: 2, name: 'Pernas do colega' }),
            });
            await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
            await waitFor(() => expect(sent(`PUT /plans/${PLAN}`)).toHaveLength(1));
        }

        it('PLAN_EDIT_CONFLICT avisa que a ficha mudou e recarrega', async () => {
            await saveWithConflict({ detail: 'Outra pessoa salvou antes.', reason: 'PLAN_EDIT_CONFLICT' });

            expect(await screen.findByDisplayValue('Pernas do colega')).toBeInTheDocument();
            expect(screen.getByRole('status')).toHaveTextContent(CHANGED);
            expect(sent(`GET /plans/${PLAN}`)).toHaveLength(2);
        });

        it('sem reason, de servidor antigo, avisa que a ficha mudou e recarrega', async () => {
            await saveWithConflict({ detail: 'A ficha mudou.' });

            expect(await screen.findByDisplayValue('Pernas do colega')).toBeInTheDocument();
            expect(screen.getByRole('status')).toHaveTextContent(CHANGED);
            expect(sent(`GET /plans/${PLAN}`)).toHaveLength(2);
        });

        it('PLAN_STATE_CONFLICT mostra o detail da API sem recarregar nem perder a edição', async () => {
            await saveWithConflict({
                detail: 'A ficha foi substituída por uma versão nova e não pode mais ser editada.',
                reason: 'PLAN_STATE_CONFLICT',
            });

            expect(await screen.findByRole('status')).toHaveTextContent(
                'A ficha foi substituída por uma versão nova e não pode mais ser editada.',
            );
            expect(screen.getByLabelText('Nome da ficha')).toHaveValue('Pernas pesado');
            expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
            expect(sent(`GET /plans/${PLAN}`)).toHaveLength(1);
        });

        it('PLAN_STATE_CONFLICT ao publicar mostra o detail da API sem recarregar', async () => {
            const user = userEvent.setup();
            replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan() });
            replies.set(`POST /plans/${PLAN}/publish`, {
                status: 409,
                body: { detail: 'A ficha já está publicada.', reason: 'PLAN_STATE_CONFLICT' },
            });
            renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

            await user.click(await screen.findByRole('button', { name: 'Publicar' }));
            await user.click(screen.getByRole('button', { name: 'Confirmar publicação' }));

            expect(await screen.findByRole('status')).toHaveTextContent('A ficha já está publicada.');
            expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
            expect(sent(`GET /plans/${PLAN}`)).toHaveLength(1);
        });
    });

    // DEV-0102, DEV-0246: o 403 do editor é da assinatura (a rota já exige o papel de personal), com a mensagem da API.
    it('acima do limite do plano, salvar mostra a mensagem da API com o caminho para a assinatura', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`PUT /plans/${PLAN}`, {
            status: 403,
            body: {
                title: 'Limite do plano',
                detail: 'Você tem 4 clientes ativos, e o seu plano permite até 3. Assine um plano maior para criar ou editar prescrições.',
            },
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        await user.type(await screen.findByLabelText('Nome da ficha'), ' B');
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        const notice = await screen.findByText(/Você tem 4 clientes ativos, e o seu plano permite até 3\./);
        expect(notice).toHaveAttribute('role', 'alert');
        expect(notice).toHaveTextContent(/O que já foi entregue continua com o aluno\./);
        expect(screen.getByRole('link', { name: 'Ver o plano e a assinatura' })).toHaveAttribute(
            'href',
            '/app/assinatura',
        );
    });

    it('vínculo encerrado mostra que o acesso acabou', async () => {
        replies.set(`GET /plans/${PLAN}`, { status: 404, body: { detail: 'Ficha não encontrada.' } });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        expect(await screen.findByRole('alert')).toHaveTextContent('O acesso a esta ficha acabou');
    });

    it('a busca e a ficha mostram o GIF do exercício com o crédito, ou o ícone do grupo sem GIF', async () => {
        const user = userEvent.setup();
        const gif = '/fithub-exercise-media/0193a1b2-0000-7000-8000-000000000001.gif';
        const attribution = {
            source: 'exercises-dataset',
            license: 'MIT',
            author: 'Hasan Emir Yıldırım',
            mediaLicense: 'Gym visual',
            mediaAuthor: 'Gym visual',
        };
        replies.set(`GET /exercises/${SQUAT}`, {
            status: 200,
            body: {
                id: SQUAT,
                name: 'Agachamento livre',
                muscleGroups: ['QUADRICEPS'],
                mediaUrl: gif,
                attribution,
            },
        });
        replies.set('GET /exercises?name=leg&size=10', {
            status: 200,
            body: {
                items: [{ id: PRESS, name: 'Leg press', muscleGroups: ['QUADRICEPS'], mediaUrl: null }],
                total: 1,
                page: 0,
                size: 10,
            },
        });
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: plan() });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        // A ficha salva traz a mídia do exercício, em miniatura de 48.
        const saved = await screen.findByRole('article', { name: 'Agachamento livre' });
        const savedGif = within(saved).getByRole('img', { name: 'Execução de Agachamento livre' });
        expect(savedGif).toHaveAttribute('src', `${API}${gif}`);
        expect(savedGif).toHaveAttribute('width', '48');
        expect(savedGif).toHaveAttribute('height', '48');
        expect(within(saved).getByText('© Gym visual')).toBeInTheDocument();

        // A busca mostra a miniatura, e o exercício escolhido entra na ficha com ela.
        await user.type(screen.getByLabelText('Buscar exercício para o treino A'), 'leg');
        await user.click(screen.getByRole('button', { name: 'Buscar' }));
        expect(await screen.findByRole('img', { name: 'Sem vídeo; grupo: Quadríceps' })).toHaveStyle({
            width: '48px',
            height: '48px',
        });
        await user.click(screen.getByRole('button', { name: 'Adicionar Leg press' }));
        const added = await screen.findByRole('article', { name: 'Leg press' });
        expect(within(added).getByRole('img', { name: 'Sem vídeo; grupo: Quadríceps' })).toHaveStyle({
            width: '48px',
            height: '48px',
        });
    });

    it('ordena os itens, troca alternativas e remove', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, {
            status: 200,
            body: plan({
                divisions: [{ letter: 'A', items: [item(SQUAT, { alternatives: [PRESS] }), item(PRESS)] }],
            }),
        });
        replies.set(`PUT /plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`GET /clients/${CLIENT}/plans`, { status: 200, body: [] });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const squat = await screen.findByRole('article', { name: 'Agachamento livre' });
        // As alternativas ficam nos detalhes da linha (DEV-0264).
        await user.click(within(squat).getByRole('button', { name: 'Detalhes' }));
        expect(squat).toHaveTextContent('Leg press');
        // Os itens da divisão ficam em linhas com divisor, não em cartões soltos (DEV-0215).
        expect(squat).toHaveClass('border-t');
        expect(squat).not.toHaveClass('bg-card');
        await user.click(within(squat).getByRole('button', { name: 'Remover a alternativa Leg press' }));
        await user.click(within(squat).getByRole('button', { name: 'Descer' }));
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        await waitFor(() => expect(sent(`PUT /plans/${PLAN}`)).toHaveLength(1));
        const body = sent(`PUT /plans/${PLAN}`)[0]?.body as {
            divisions: { items: { exerciseId: string; alternatives: string[] }[] }[];
        };
        expect(body.divisions[0]?.items.map((it) => it.exerciseId)).toEqual([PRESS, SQUAT]);
        expect(body.divisions[0]?.items[1]?.alternatives).toEqual([]);
    });
});

describe('ficha em abas por divisão (DEV-0264)', () => {
    const twoDivisions = () =>
        plan({
            divisions: [
                { letter: 'A', name: 'Pernas', items: [item(SQUAT, { loadKg: 60 })] },
                { letter: 'B', name: 'Costas', items: [item(PRESS)] },
            ],
        });
    const panel = () => screen.getByRole('tabpanel');

    it('uma aba por divisão, com + para criar outra, remover e trocar de aba pelo teclado', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const tabA = await screen.findByRole('tab', { name: 'Treino A' });
        const tabB = screen.getByRole('tab', { name: 'Treino B' });
        expect(screen.getByRole('tablist', { name: 'Divisões da ficha' })).toBeInTheDocument();
        expect(tabA).toHaveAttribute('aria-selected', 'true');
        expect(tabA).toHaveAttribute('tabindex', '0');
        expect(tabB).toHaveAttribute('aria-selected', 'false');
        expect(tabB).toHaveAttribute('tabindex', '-1');
        // Só a divisão aberta aparece no painel, ligado à aba dela.
        expect(panel()).toHaveAttribute('aria-labelledby', tabA.id);
        // Só a aba aberta aponta um painel, que existe; a fechada não aponta para um id ausente.
        expect(tabA).toHaveAttribute('aria-controls', panel().id);
        expect(tabB).not.toHaveAttribute('aria-controls');
        // O nome da aba usa o corpo do guia (16).
        expect(tabA).toHaveClass('text-base');
        expect(within(panel()).getByLabelText('Nome da divisão A')).toHaveValue('Pernas');
        expect(screen.queryByLabelText('Nome da divisão B')).not.toBeInTheDocument();
        expect(within(panel()).getByRole('article', { name: 'Agachamento livre' })).toBeInTheDocument();
        expect(screen.queryByRole('article', { name: 'Leg press' })).not.toBeInTheDocument();

        await user.click(tabB);
        expect(tabB).toHaveAttribute('aria-selected', 'true');
        expect(within(panel()).getByLabelText('Nome da divisão B')).toHaveValue('Costas');
        expect(within(panel()).getByRole('article', { name: 'Leg press' })).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Nova divisão' }));
        const tabC = screen.getByRole('tab', { name: 'Treino C' });
        expect(tabC).toHaveAttribute('aria-selected', 'true');
        expect(within(panel()).getByLabelText('Nome da divisão C')).toHaveValue('');
        expect(panel()).toHaveTextContent('Nenhum exercício no treino C.');

        // Setas, Home e End trocam de aba e levam o foco junto; a seta dá a volta.
        tabC.focus();
        await user.keyboard('{ArrowRight}');
        expect(tabA).toHaveAttribute('aria-selected', 'true');
        expect(tabA).toHaveFocus();
        await user.keyboard('{ArrowLeft}');
        expect(tabC).toHaveAttribute('aria-selected', 'true');
        expect(tabC).toHaveFocus();
        await user.keyboard('{Home}');
        expect(tabA).toHaveFocus();
        await user.keyboard('{End}');
        expect(tabC).toHaveFocus();
        expect(tabC).toHaveAttribute('aria-selected', 'true');

        // Remover a divisão aberta abre a anterior: sai a B (Costas), abre a A, e a C vira B.
        await user.click(screen.getByRole('tab', { name: 'Treino B' }));
        await user.click(screen.getByRole('button', { name: 'Remover treino B' }));
        expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Treino A', 'Treino B']);
        expect(screen.getByRole('tab', { name: 'Treino A' })).toHaveAttribute('aria-selected', 'true');
        await user.click(screen.getByRole('tab', { name: 'Treino B' }));
        expect(within(panel()).getByLabelText('Nome da divisão B')).toHaveValue('');
    });

    it('com 7 divisões, o + some e duplicar a divisão fica desligado', async () => {
        replies.set(`GET /plans/${PLAN}`, {
            status: 200,
            body: plan({
                divisions: Array.from({ length: 7 }, (_, index) => ({
                    letter: String.fromCharCode(65 + index),
                    name: `Treino ${index}`,
                    items: [item(SQUAT)],
                })),
            }),
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        expect(await screen.findByRole('tab', { name: 'Treino G' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Nova divisão' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Duplicar treino A' })).toBeDisabled();
    });

    it('duplica o exercício e a divisão, move a divisão e salva na ordem nova', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        replies.set(`PUT /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        replies.set(`GET /clients/${CLIENT}/plans`, { status: 200, body: [] });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const squat = await screen.findByRole('article', { name: 'Agachamento livre' });
        // O cabeçalho das colunas é só visual: cada campo já tem o nome completo.
        expect(within(panel()).getByText('Exercício').parentElement).toHaveAttribute('aria-hidden', 'true');
        await user.click(within(squat).getByRole('button', { name: 'Duplicar' }));
        const copies = within(panel()).getAllByRole('article', { name: 'Agachamento livre' });
        expect(copies).toHaveLength(2);
        expect(within(copies[1]!).getByLabelText('Carga (kg) de Agachamento livre')).toHaveValue('60');

        await user.click(screen.getByRole('button', { name: 'Duplicar treino A' }));
        // A cópia entra logo depois e abre.
        expect(screen.getAllByRole('tab')).toHaveLength(3);
        expect(screen.getByRole('tab', { name: 'Treino B' })).toHaveAttribute('aria-selected', 'true');
        expect(within(panel()).getByLabelText('Nome da divisão B')).toHaveValue('Pernas (cópia)');
        expect(within(panel()).getAllByRole('article', { name: 'Agachamento livre' })).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Mover treino B para antes' })).toBeEnabled();

        await user.click(screen.getByRole('button', { name: 'Mover treino B para depois' }));
        expect(screen.getByRole('tab', { name: 'Treino C' })).toHaveAttribute('aria-selected', 'true');
        expect(within(panel()).getByLabelText('Nome da divisão C')).toHaveValue('Pernas (cópia)');
        expect(screen.getByRole('button', { name: 'Mover treino C para depois' })).toBeDisabled();
        await user.click(screen.getByRole('tab', { name: 'Treino A' }));
        expect(screen.getByRole('button', { name: 'Mover treino A para antes' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        await waitFor(() => expect(sent(`PUT /plans/${PLAN}`)).toHaveLength(1));
        const body = sent(`PUT /plans/${PLAN}`)[0]?.body as {
            divisions: { name: string; items: { exerciseId: string; loadKg: number | null }[] }[];
        };
        expect(body.divisions.map((division) => division.name)).toEqual([
            'Pernas',
            'Costas',
            'Pernas (cópia)',
        ]);
        expect(body.divisions.map((division) => division.items.map((it) => it.exerciseId))).toEqual([
            [SQUAT, SQUAT],
            [PRESS],
            [SQUAT, SQUAT],
        ]);
        expect(body.divisions[2]?.items.map((it) => it.loadKg)).toEqual([60, 60]);
    });

    it('com 30 exercícios na divisão, duplicar o exercício fica desligado', async () => {
        replies.set(`GET /plans/${PLAN}`, {
            status: 200,
            body: plan({
                divisions: [
                    { letter: 'A', name: 'Pernas', items: Array.from({ length: 30 }, () => item(SQUAT)) },
                ],
            }),
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const rows = await screen.findAllByRole('article', { name: 'Agachamento livre' });
        expect(within(rows[0]!).getByRole('button', { name: 'Duplicar' })).toBeDisabled();
    });

    it('os detalhes da linha abrem e fecham; erro em outra divisão abre a aba dela e os detalhes do item', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        replies.set(`PUT /plans/${PLAN}`, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [{ field: 'divisions[1].items[0].note', message: 'Observação recusada.' }],
            },
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const squat = await screen.findByRole('article', { name: 'Agachamento livre' });
        const details = within(squat).getByRole('button', { name: 'Detalhes' });
        expect(details).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByLabelText('Observação de Agachamento livre')).not.toBeInTheDocument();
        await user.click(details);
        expect(details).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByLabelText('Observação de Agachamento livre')).toBeInTheDocument();
        await user.click(details);
        expect(details).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByLabelText('Observação de Agachamento livre')).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        // A API recusou a observação do Leg press, que está no treino B: a aba B abre e fica marcada.
        const tabB = await screen.findByRole('tab', { name: 'Treino B (com erro)' });
        expect(tabB).toHaveAttribute('aria-selected', 'true');
        expect(screen.getByRole('tab', { name: 'Treino A' })).toBeInTheDocument();
        const press = within(panel()).getByRole('article', { name: 'Leg press' });
        expect(within(press).getByRole('button', { name: 'Detalhes' })).toHaveAttribute(
            'aria-expanded',
            'true',
        );
        expect(within(press).getByText('Observação recusada.')).toBeInTheDocument();
    });

    it('o foco nas séries do exercício novo vale uma vez: trocar de aba e voltar mantém o foco na aba', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        replies.set('GET /exercises?name=leg&size=10', {
            status: 200,
            body: { items: [{ id: PRESS, name: 'Leg press' }], total: 1, page: 0, size: 10 },
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        await user.type(await screen.findByLabelText('Buscar exercício para o treino A'), 'leg');
        await user.click(within(panel()).getAllByRole('button', { name: 'Buscar' }).at(-1)!);
        await user.click(await screen.findByRole('button', { name: 'Adicionar Leg press' }));
        expect(within(panel()).getByLabelText('Séries de Leg press')).toHaveFocus();

        // Pelas setas, vai para a B e volta para a A: a linha do Leg press monta de novo, mas o foco fica na aba.
        const tabA = screen.getByRole('tab', { name: 'Treino A' });
        tabA.focus();
        await user.keyboard('{ArrowRight}');
        expect(screen.getByRole('tab', { name: 'Treino B' })).toHaveFocus();
        await user.keyboard('{ArrowLeft}');
        expect(tabA).toHaveAttribute('aria-selected', 'true');
        expect(tabA).toHaveFocus();
    });

    it('mexer na ficha depois de adicionar esquece o foco: subir o exercício novo não leva o foco a outro', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        replies.set('GET /exercises?name=leg&size=10', {
            status: 200,
            body: { items: [{ id: PRESS, name: 'Leg press' }], total: 1, page: 0, size: 10 },
        });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        await user.type(await screen.findByLabelText('Buscar exercício para o treino A'), 'leg');
        await user.click(within(panel()).getAllByRole('button', { name: 'Buscar' }).at(-1)!);
        await user.click(await screen.findByRole('button', { name: 'Adicionar Leg press' }));
        const press = within(panel()).getByRole('article', { name: 'Leg press' });
        const up = within(press).getByRole('button', { name: 'Subir' });
        await user.click(up);

        // O agachamento passou para o 2º lugar e monta de novo: as séries dele não roubam o foco do botão.
        expect(
            within(panel())
                .getAllByRole('article')
                .map((row) => row.getAttribute('aria-label')),
        ).toEqual(['Leg press', 'Agachamento livre']);
        expect(screen.getByLabelText('Séries de Agachamento livre')).not.toHaveFocus();
    });

    it('mover, duplicar ou remover esquece os erros, que são por posição; o próximo salvar os refaz', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        const message = 'As séries vão de 1 a 20.';
        const marked = () => screen.queryAllByRole('tab', { name: /com erro/ }).length;
        const fail = async () => {
            await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
            expect(marked()).toBeGreaterThan(0);
            expect(within(panel()).getAllByText(message).length).toBeGreaterThan(0);
        };
        const forgotten = () => {
            expect(marked()).toBe(0);
            expect(screen.queryByText(message)).not.toBeInTheDocument();
        };
        const pressRows = () => within(panel()).getAllByRole('article', { name: 'Leg press' });

        await user.click(await screen.findByRole('tab', { name: 'Treino B' }));
        await user.clear(screen.getByLabelText('Séries de Leg press'));
        await user.click(screen.getByRole('tab', { name: 'Treino A' }));
        await fail();

        // Exercício: duplicar, subir e remover.
        await user.click(within(pressRows()[0]!).getByRole('button', { name: 'Duplicar' }));
        forgotten();
        await fail();
        await user.click(within(pressRows()[1]!).getByRole('button', { name: 'Subir' }));
        forgotten();
        await fail();
        await user.click(within(pressRows()[1]!).getByRole('button', { name: 'Remover' }));
        forgotten();
        await fail();

        // Divisão: duplicar, mover e remover.
        await user.click(screen.getByRole('button', { name: 'Duplicar treino B' }));
        forgotten();
        await fail();
        await user.click(screen.getByRole('tab', { name: /Treino C/ }));
        await user.click(screen.getByRole('button', { name: 'Mover treino C para antes' }));
        forgotten();
        await fail();
        await user.click(screen.getByRole('button', { name: /^Remover treino/ }));
        forgotten();
    });

    it('a validação da tela também abre a divisão com erro', async () => {
        const user = userEvent.setup();
        replies.set(`GET /plans/${PLAN}`, { status: 200, body: twoDivisions() });
        renderAt(`/app/clientes/${CLIENT}/fichas/${PLAN}`);

        await user.click(await screen.findByRole('tab', { name: 'Treino B' }));
        await user.clear(screen.getByLabelText('Séries de Leg press'));
        await user.click(screen.getByRole('tab', { name: 'Treino A' }));
        await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

        expect(screen.getByRole('tab', { name: 'Treino B (com erro)' })).toHaveAttribute(
            'aria-selected',
            'true',
        );
        expect(within(panel()).getByText('As séries vão de 1 a 20.')).toBeInTheDocument();
        expect(sent(`PUT /plans/${PLAN}`)).toHaveLength(0);
    });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';
import type { MealPlan } from '@/lib/nutritionApi';

import { MealPlanEditorPage } from './MealPlanEditorPage';
import { MealPlansSection } from './MealPlansSection';
import type { Food } from '@/lib/nutritionApi';

import {
    NO_TARGETS,
    dayTotals,
    emptyItem,
    macroShares,
    targetsInput,
    toInput,
    validate,
    type ItemForm,
    type MealPlanForm,
} from './mealPlanForm';

const API = 'http://localhost:8084';
const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const PLAN = 'mp-1';
const RICE = 'f-rice';
const BEANS = 'f-beans';
const PASTA = 'f-pasta';
const NOW = new Date(2026, 10, 25, 12);

type Reply = { status: number; body?: unknown };
let replies: Map<string, Reply>;
let requests: { key: string; body?: unknown }[];

const amounts = (energyKcal: number, proteinG: number, carbsG = 0, fatG = 0) => ({
    energyKcal,
    proteinG,
    carbsG,
    fatG,
});

const savedItem = (extra: Record<string, unknown> = {}) => ({
    foodId: RICE,
    foodName: 'Arroz, tipo 1, cozido',
    baseUnit: 'G' as const,
    amount: 100,
    nutrients: amounts(128, 2.5, 28.1, 0.2),
    alternatives: [],
    alerts: [],
    ...extra,
});

const plan = (extra: Partial<MealPlan> = {}): MealPlan => ({
    id: PLAN,
    clientId: CLIENT,
    status: 'DRAFT',
    version: 1,
    name: 'Plano de dezembro',
    startsOn: '2026-12-01',
    meals: [
        {
            position: 0,
            name: 'Almoço',
            suggestedTime: '12:30',
            items: [savedItem()],
            total: amounts(128, 2.5, 28.1, 0.2),
        },
    ],
    day: amounts(128, 2.5, 28.1, 0.2),
    createdAt: '2026-11-25T12:00:00Z',
    updatedAt: '2026-11-25T12:00:00Z',
    ...extra,
});

const page = (items: { id: string; name: string }[]) => ({
    items: items.map((food) => ({ ...food, kind: 'TACO', baseUnit: 'G' })),
    page: 0,
    size: 10,
    total: items.length,
});

beforeEach(() => {
    replies = new Map();
    requests = [];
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
            <AuthProvider client={fakeAuthClient({ user: userWith('nutritionist') })}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route
                            path="/app/clientes/:clientId"
                            element={<MealPlansSection clientId={CLIENT} />}
                        />
                        <Route
                            path="/app/clientes/:clientId/planos/novo"
                            element={<MealPlanEditorPage now={NOW} />}
                        />
                        <Route
                            path="/app/clientes/:clientId/planos/:planId"
                            element={<MealPlanEditorPage now={NOW} />}
                        />
                    </Routes>
                </MemoryRouter>
            </AuthProvider>
        </QueryClientProvider>,
    );
}

const sent = (key: string) => requests.filter((request) => request.key === key);

describe('planos alimentares do paciente', () => {
    it('lista os planos com o estado, a versão e o início', async () => {
        replies.set(`GET /clients/${CLIENT}/meal-plans`, {
            status: 200,
            body: [
                plan({ status: 'PUBLISHED', version: 2 }),
                plan({ id: 'mp-0', name: 'Antigo', status: 'REPLACED' }),
            ],
        });
        renderAt(`/app/clientes/${CLIENT}`);

        const section = await screen.findByRole('region', { name: 'Planos alimentares' });
        expect(await within(section).findByText('Plano de dezembro')).toBeInTheDocument();
        expect(section).toHaveTextContent('Publicado · versão 2 · início em 2026-12-01');
        expect(section).toHaveTextContent('Substituído');
        expect(within(section).getByRole('link', { name: 'Novo plano' })).toHaveAttribute(
            'href',
            `/app/clientes/${CLIENT}/planos/novo`,
        );
    });

    it('monta o plano com refeição, alimento e alternativa, mostra os macros e o alerta e publica', async () => {
        const user = userEvent.setup();
        replies.set('GET /foods?name=arroz&size=10&sort=relevance', {
            status: 200,
            body: page([{ id: RICE, name: 'Arroz, tipo 1, cozido' }]),
        });
        replies.set('GET /foods?name=macarr%C3%A3o&size=10&sort=relevance', {
            status: 200,
            body: page([{ id: PASTA, name: 'Macarrão, trigo, cozido' }]),
        });
        const created = plan({
            meals: [
                {
                    position: 0,
                    name: 'Almoço',
                    suggestedTime: '12:30',
                    items: [
                        savedItem({
                            amount: 150,
                            nutrients: amounts(192, 3.8, 42.2, 0.3),
                            alerts: [
                                {
                                    restrictionId: 'r-2',
                                    kind: 'INTOLERANCE',
                                    description: 'Intolerância ao arroz',
                                },
                            ],
                            alternatives: [
                                {
                                    foodId: PASTA,
                                    foodName: 'Macarrão, trigo, cozido',
                                    baseUnit: 'G',
                                    amount: 80,
                                    nutrients: amounts(81.6, 2.7, 15.9, 1),
                                    difference: amounts(-110.4, -1.1, -26.3, 0.7),
                                    alerts: [
                                        {
                                            restrictionId: 'r-1',
                                            kind: 'ALLERGY',
                                            description: 'Alergia ao trigo',
                                        },
                                    ],
                                },
                            ],
                        }),
                    ],
                    total: amounts(192, 3.8, 42.2, 0.3),
                },
            ],
            day: amounts(192, 3.8, 42.2, 0.3),
        });
        replies.set(`POST /clients/${CLIENT}/meal-plans`, { status: 201, body: created });
        replies.set(`GET /clients/${CLIENT}/meal-plans`, { status: 200, body: [created] });
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: created });
        replies.set(`POST /meal-plans/${PLAN}/publish`, {
            status: 200,
            body: { ...created, status: 'PUBLISHED' },
        });
        renderAt(`/app/clientes/${CLIENT}/planos/novo`);

        await user.type(screen.getByLabelText('Nome do plano'), 'Plano de dezembro');
        await user.type(screen.getByLabelText('Nome da refeição 1'), 'Almoço');
        await user.type(screen.getByLabelText('Horário da refeição 1'), '12:30');
        // A lista aparece enquanto digita (DEV-0261), sem botão de buscar.
        await user.type(screen.getByLabelText('Alimento: Buscar alimento para a refeição 1'), 'arroz');
        await user.click(await screen.findByRole('option', { name: /Arroz, tipo 1, cozido/ }));
        const rice = screen.getByRole('article', { name: 'Arroz, tipo 1, cozido' });
        // O alimento é uma linha com divisor dentro da refeição, não um cartão solto (DEV-0216).
        expect(rice).toHaveClass('border-t');
        expect(rice).not.toHaveClass('bg-card');
        await user.clear(within(rice).getByLabelText('Quantidade de Arroz, tipo 1, cozido'));
        await user.type(within(rice).getByLabelText('Quantidade de Arroz, tipo 1, cozido'), '150');
        await user.type(
            within(rice).getByLabelText('Alimento: Buscar alternativa para Arroz, tipo 1, cozido'),
            'macarrão',
        );
        await user.click(await within(rice).findByRole('option', { name: /Macarrão, trigo, cozido/ }));
        // O próprio alimento principal não entra como alternativa dele.
        const altSearch = within(rice).getByLabelText(
            'Alimento: Buscar alternativa para Arroz, tipo 1, cozido',
        );
        await user.clear(altSearch);
        await user.type(altSearch, 'arroz');
        await user.click(await within(rice).findByRole('option', { name: /Arroz, tipo 1, cozido/ }));
        await user.clear(within(rice).getByLabelText('Quantidade da alternativa Macarrão, trigo, cozido'));
        const alternativeAmount = within(rice).getByLabelText(
            'Quantidade da alternativa Macarrão, trigo, cozido',
        );
        // A letra não entra (DEV-0260), e a unidade fica dentro do campo.
        await user.type(alternativeAmount, '8o0');
        expect(alternativeAmount).toHaveValue('80');
        expect(alternativeAmount.parentElement).toHaveAttribute('data-unit', 'g');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        await waitFor(() => expect(sent(`POST /clients/${CLIENT}/meal-plans`)).toHaveLength(1));
        expect(sent(`POST /clients/${CLIENT}/meal-plans`)[0]?.body).toEqual({
            name: 'Plano de dezembro',
            startsOn: '2026-11-25',
            meals: [
                {
                    name: 'Almoço',
                    suggestedTime: '12:30',
                    items: [{ foodId: RICE, amount: 150, alternatives: [{ foodId: PASTA, amount: 80 }] }],
                },
            ],
        });

        // Depois de criar, a tela vai para o endereço do plano e o carrega de novo: espera o editor carregado, senão o
        // texto achado pode ser o do editor de criação, que sai da tela logo depois (aprendizado da DEV-0157).
        await waitFor(() => expect(sent(`GET /meal-plans/${PLAN}`).length).toBeGreaterThan(0));
        const publishButton = await screen.findByRole('button', { name: 'Publicar' });
        // Os macros e o alerta vêm da API; o alerta não impede publicar (BR-11).
        // O total do dia fica no painel ao lado, calculado na tela (DEV-0262), e cada refeição é um cartão (DEV-0216).
        expect(screen.getByRole('complementary', { name: 'Total do dia' })).toHaveClass('bg-card');
        expect(screen.getByRole('group', { name: 'Refeição 1' })).toHaveClass('bg-card');
        expect(screen.getByText(/Total da refeição: 192,0 kcal/)).toBeInTheDocument();
        expect(
            screen.getByText(/Diferença para o principal: -110,4 kcal · P -1,1 g · C -26,3 g · G \+0,7 g/),
        ).toBeInTheDocument();
        // Os dois alertas, do principal e da alternativa, vão no aviso de atenção, lido como nota (DEV-0216).
        expect(screen.getAllByRole('note').map((note) => note.textContent)).toEqual([
            'Atenção: o alimento conflita com uma restrição do paciente — Intolerância ao arroz',
            'Atenção: a alternativa conflita com uma restrição do paciente — Alergia ao trigo',
        ]);
        await user.click(publishButton);
        expect(sent(`POST /meal-plans/${PLAN}/publish`)).toHaveLength(0);
        await user.click(screen.getByRole('button', { name: 'Confirmar publicação' }));
        await waitFor(() => expect(sent(`POST /meal-plans/${PLAN}/publish`)).toHaveLength(1));
        expect(await screen.findByText('Plano publicado: o paciente já pode vê-lo.')).toBeInTheDocument();
    });

    it('valida como a API antes de enviar e mostra no item o erro que a API devolver', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`PUT /meal-plans/${PLAN}`, {
            status: 400,
            body: {
                detail: 'Um ou mais campos são inválidos.',
                errors: [
                    {
                        field: 'meals[0].items[0].foodId',
                        message:
                            'Alimento indisponível: ele não existe, foi arquivado ou é de outra nutricionista.',
                    },
                ],
            },
        });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        const amount = await screen.findByLabelText('Quantidade de Arroz, tipo 1, cozido');
        await user.clear(screen.getByLabelText('Nome do plano'));
        await user.type(screen.getByLabelText('Nome do plano'), 'P');
        await user.clear(amount);
        await user.type(amount, '0');
        // O horário é o campo de hora do navegador (DEV-0260): "7h" não entra, e o campo fica vazio.
        const time = screen.getByLabelText('Horário da refeição 1');
        expect(time).toHaveAttribute('type', 'time');
        expect(time).toHaveAttribute('step', '60');
        await user.clear(time);
        await user.type(time, '7h');
        expect(time).toHaveValue('');
        // A quantidade não aceita letra: "1x0" vira "10".
        await user.clear(amount);
        await user.type(amount, '1x0');
        expect(amount).toHaveValue('10');
        expect(amount).toHaveAttribute('inputmode', 'decimal');
        expect(amount.parentElement).toHaveAttribute('data-unit', 'g');
        await user.clear(amount);
        await user.type(amount, '0');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        expect(screen.getByText('O nome do plano precisa ter de 2 a 80 caracteres.')).toBeInTheDocument();
        expect(screen.getByText('A quantidade vai de 0,1 a 5000 g (ou ml).')).toBeInTheDocument();
        expect(screen.queryByText('Informe o horário no formato HH:MM.')).not.toBeInTheDocument();
        expect(amount).toHaveAttribute('aria-invalid', 'true');
        expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(0);

        await user.type(screen.getByLabelText('Nome do plano'), 'lano');
        await user.clear(amount);
        await user.type(amount, '100');
        await user.clear(screen.getByLabelText('Horário da refeição 1'));
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        expect(
            await screen.findByText(
                'Alimento indisponível: ele não existe, foi arquivado ou é de outra nutricionista.',
            ),
        ).toBeInTheDocument();
        expect(sent(`PUT /meal-plans/${PLAN}`)[0]?.body).not.toHaveProperty('baseVersion');
    });

    it('não publica com refeição sem alimento', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 200,
            body: plan({
                meals: [
                    { position: 0, name: 'Almoço', items: [savedItem()], total: amounts(128, 2.5) },
                    { position: 1, name: 'Jantar', items: [], total: amounts(0, 0) },
                ],
            }),
        });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        await user.click(await screen.findByRole('button', { name: 'Publicar' }));

        expect(screen.getByText('Cada refeição precisa de ao menos um alimento.')).toBeInTheDocument();
        expect(screen.queryByRole('group', { name: 'Confirmar publicação' })).not.toBeInTheDocument();
    });

    it('editar o publicado avisa da nova versão, manda a versão base e recarrega num conflito', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan({ status: 'PUBLISHED' }) });
        replies.set(`PUT /meal-plans/${PLAN}`, { status: 409, body: { detail: 'O plano mudou.' } });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        expect(await screen.findByText(/salvar cria a versão 2/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Publicar' })).not.toBeInTheDocument();
        await user.clear(screen.getByLabelText('Nome do plano'));
        await user.type(screen.getByLabelText('Nome do plano'), 'Plano revisado');
        expect(
            screen.getByText('Salve para recalcular os macros de cada refeição e os alertas.'),
        ).toBeInTheDocument();

        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 200,
            body: plan({
                status: 'PUBLISHED',
                version: 2,
                name: 'Plano da colega',
                updatedAt: '2026-11-25T13:00:00Z',
            }),
        });
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        expect(sent(`PUT /meal-plans/${PLAN}`)[0]?.body).toMatchObject({
            baseVersion: 1,
            name: 'Plano revisado',
        });
        expect(await screen.findByDisplayValue('Plano da colega')).toBeInTheDocument();
        expect(screen.getByText(/salvar cria a versão 3/)).toBeInTheDocument();
        expect(
            screen.getByText(
                'O plano mudou desde que você o abriu. Ele foi recarregado com o que está salvo.',
            ),
        ).toBeInTheDocument();
    });

    // DEV-0366: o 409 da edição concorrente (ou o sem `reason`, de servidor antigo) recarrega o plano; o de estado
    // mostra o `detail` da API e mantém o que a pessoa editou.
    describe('conflito ao salvar decidido pelo reason', () => {
        const CHANGED = 'O plano mudou desde que você o abriu. Ele foi recarregado com o que está salvo.';

        async function saveWithConflict(body: Record<string, unknown>) {
            const user = userEvent.setup();
            replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan({ status: 'PUBLISHED' }) });
            replies.set(`PUT /meal-plans/${PLAN}`, { status: 409, body });
            renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

            await user.clear(await screen.findByLabelText('Nome do plano'));
            await user.type(screen.getByLabelText('Nome do plano'), 'Plano revisado');
            replies.set(`GET /meal-plans/${PLAN}`, {
                status: 200,
                body: plan({ status: 'PUBLISHED', version: 2, name: 'Plano da colega' }),
            });
            await user.click(screen.getByRole('button', { name: 'Salvar plano' }));
            await waitFor(() => expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(1));
        }

        it('MEAL_PLAN_EDIT_CONFLICT avisa que o plano mudou e recarrega', async () => {
            await saveWithConflict({
                detail: 'Outra pessoa salvou antes.',
                reason: 'MEAL_PLAN_EDIT_CONFLICT',
            });

            expect(await screen.findByDisplayValue('Plano da colega')).toBeInTheDocument();
            expect(screen.getByRole('status')).toHaveTextContent(CHANGED);
            expect(sent(`GET /meal-plans/${PLAN}`)).toHaveLength(2);
        });

        it('sem reason, de servidor antigo, avisa que o plano mudou e recarrega', async () => {
            await saveWithConflict({ detail: 'O plano mudou.' });

            expect(await screen.findByDisplayValue('Plano da colega')).toBeInTheDocument();
            expect(screen.getByRole('status')).toHaveTextContent(CHANGED);
            expect(sent(`GET /meal-plans/${PLAN}`)).toHaveLength(2);
        });

        it('MEAL_PLAN_STATE_CONFLICT mostra o detail da API sem recarregar nem perder a edição', async () => {
            await saveWithConflict({
                detail: 'Plano substituído não pode ser editado.',
                reason: 'MEAL_PLAN_STATE_CONFLICT',
            });

            expect(await screen.findByRole('status')).toHaveTextContent(
                'Plano substituído não pode ser editado.',
            );
            expect(screen.getByLabelText('Nome do plano')).toHaveValue('Plano revisado');
            expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
            expect(sent(`GET /meal-plans/${PLAN}`)).toHaveLength(1);
        });

        it('MEAL_PLAN_STATE_CONFLICT ao publicar mostra o detail da API sem recarregar', async () => {
            const user = userEvent.setup();
            replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan() });
            replies.set(`POST /meal-plans/${PLAN}/publish`, {
                status: 409,
                body: { detail: 'O plano já foi publicado.', reason: 'MEAL_PLAN_STATE_CONFLICT' },
            });
            renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

            await user.click(await screen.findByRole('button', { name: 'Publicar' }));
            await user.click(screen.getByRole('button', { name: 'Confirmar publicação' }));

            expect(await screen.findByRole('status')).toHaveTextContent('O plano já foi publicado.');
            expect(screen.queryByText(CHANGED)).not.toBeInTheDocument();
            expect(sent(`GET /meal-plans/${PLAN}`)).toHaveLength(1);
        });
    });

    it('usa a medida caseira, ordena os itens e remove a alternativa', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 200,
            body: plan({
                meals: [
                    {
                        position: 0,
                        name: 'Almoço',
                        items: [
                            savedItem({
                                alternatives: [
                                    {
                                        foodId: PASTA,
                                        foodName: 'Macarrão, trigo, cozido',
                                        baseUnit: 'G',
                                        amount: 80,
                                        difference: amounts(-46.4, 0.2),
                                        alerts: [],
                                    },
                                ],
                            }),
                            savedItem({ foodId: BEANS, foodName: 'Feijão, carioca, cozido', amount: 62.5 }),
                        ],
                        total: amounts(166, 4.9),
                    },
                ],
            }),
        });
        replies.set(`GET /foods/${BEANS}`, {
            status: 200,
            body: {
                id: BEANS,
                name: 'Feijão, carioca, cozido',
                measures: [{ id: 'm-ladle', name: 'Concha', amount: 22.5 }],
            },
        });
        replies.set(`PUT /meal-plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`GET /clients/${CLIENT}/meal-plans`, { status: 200, body: [] });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        const rice = await screen.findByRole('article', { name: 'Arroz, tipo 1, cozido' });
        // A quantidade salva e a medida caseira usam a vírgula decimal (DEV-0221).
        expect(
            within(screen.getByRole('article', { name: 'Feijão, carioca, cozido' })).getByText(/^62,5 g: /),
        ).toBeInTheDocument();
        await user.click(
            within(rice).getByRole('button', { name: 'Remover a alternativa Macarrão, trigo, cozido' }),
        );
        await user.click(within(rice).getByRole('button', { name: 'Descer' }));
        const beans = screen.getByRole('article', { name: 'Feijão, carioca, cozido' });
        await user.click(within(beans).getByRole('button', { name: 'Usar medida caseira' }));
        expect(await within(beans).findByRole('option', { name: 'Concha (22,5 g)' })).toBeInTheDocument();
        await user.selectOptions(
            await within(beans).findByLabelText('Medida caseira de Feijão, carioca, cozido'),
            'm-ladle',
        );
        await user.clear(within(beans).getByLabelText('Quantas medidas de Feijão, carioca, cozido'));
        // A letra não entra (DEV-0260): "2x" fica "2".
        await user.type(within(beans).getByLabelText('Quantas medidas de Feijão, carioca, cozido'), '2x');
        expect(within(beans).getByLabelText('Quantas medidas de Feijão, carioca, cozido')).toHaveValue('2');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        await waitFor(() => expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(1));
        const body = sent(`PUT /meal-plans/${PLAN}`)[0]?.body as {
            meals: {
                items: {
                    foodId: string;
                    measureId?: string;
                    measureCount?: number;
                    alternatives: unknown[];
                }[];
            }[];
        };
        expect(body.meals[0]?.items.map((it) => it.foodId)).toEqual([BEANS, RICE]);
        expect(body.meals[0]?.items[0]).toMatchObject({ measureId: 'm-ladle', measureCount: 2 });
        expect(body.meals[0]?.items[0]).not.toHaveProperty('amount');
        expect(body.meals[0]?.items[1]?.alternatives).toEqual([]);
    });

    // DEV-0102, DEV-0246: o 403 do editor é da assinatura, com a mensagem da API (a rota já exige o papel de nutricionista).
    it('assinatura vencida ao salvar mostra o aviso de renovação com o caminho para a assinatura', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`PUT /meal-plans/${PLAN}`, {
            status: 403,
            body: {
                title: 'Assinatura vencida',
                detail: 'Sua assinatura venceu. Renove para criar ou editar prescrições.',
            },
        });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        await user.type(await screen.findByLabelText('Nome do plano'), ' B');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));

        expect(
            await screen.findByText(/Sua assinatura venceu\. Renove para criar ou editar prescrições\./),
        ).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Ver o plano e a assinatura' })).toHaveAttribute(
            'href',
            '/app/assinatura',
        );
    });

    it('vínculo encerrado mostra que o acesso acabou', async () => {
        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 404,
            body: { detail: 'Plano alimentar não encontrado.' },
        });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        expect(await screen.findByRole('alert')).toHaveTextContent('O acesso a este plano acabou');
    });
});

describe('validação do plano', () => {
    const form = (extra: Partial<MealPlanForm> = {}): MealPlanForm => ({
        name: 'Plano',
        startsOn: '2026-12-01',
        note: '',
        targets: NO_TARGETS,
        meals: [
            {
                name: 'Café',
                suggestedTime: '',
                note: '',
                items: [emptyItem({ id: RICE, name: 'Arroz', baseUnit: 'G' })],
            },
        ],
        ...extra,
    });

    it('espelha os limites da API', () => {
        expect(validate(form())).toEqual({});
        expect(validate(form({ meals: [] }))).toHaveProperty('meals');
        expect(validate(form({ startsOn: '' }))).toHaveProperty('startsOn');
        expect(validate(form({ note: 'o'.repeat(501) }))).toHaveProperty('note');
        const rice = emptyItem({ id: RICE, name: 'Arroz', baseUnit: 'G' });
        const meal = (extra: Record<string, unknown>) => ({
            name: 'Café',
            suggestedTime: '',
            note: '',
            items: [rice],
            ...extra,
        });
        expect(validate(form({ meals: [meal({ name: 'C' })] }))).toHaveProperty(['meals[0].name']);
        expect(validate(form({ meals: [meal({ note: 'o'.repeat(501) })] }))).toHaveProperty([
            'meals[0].note',
        ]);
        expect(
            validate(form({ meals: [meal({ items: Array.from({ length: 31 }, () => rice) })] })),
        ).toHaveProperty(['meals[0].items']);
        expect(validate(form({ meals: [meal({ items: Array.from({ length: 30 }, () => rice) })] }))).toEqual(
            {},
        );
        const eleven = Array.from({ length: 11 }, () => ({
            name: 'Lanche',
            suggestedTime: '',
            note: '',
            items: [],
        }));
        expect(validate(form({ meals: eleven }))).toHaveProperty('meals');
        const item = emptyItem({ id: RICE, name: 'Arroz', baseUnit: 'G' });
        const three = {
            ...item,
            alternatives: [
                { food: { id: 'a', name: 'A', baseUnit: 'G' }, amount: '10' },
                { food: { id: 'b', name: 'B', baseUnit: 'G' }, amount: '10' },
                { food: { id: 'c', name: 'C', baseUnit: 'G' }, amount: '5000.1' },
            ],
        };
        const errors = validate(
            form({ meals: [{ name: 'Café', suggestedTime: '24:00', note: '', items: [three] }] }),
        );
        expect(errors).toHaveProperty(['meals[0].items[0].alternatives']);
        expect(errors).toHaveProperty(['meals[0].items[0].alternatives[2].amount']);
        expect(errors).toHaveProperty(['meals[0].suggestedTime']);
        const measured = { ...item, measure: { id: 'm', name: 'Concha' }, measureCount: '101' };
        expect(
            validate(form({ meals: [{ name: 'Café', suggestedTime: '', note: '', items: [measured] }] })),
        ).toHaveProperty(['meals[0].items[0].measureCount']);
    });

    it('manda a medida e quantas no lugar da quantidade, e a versão base só quando informada', () => {
        const item = {
            ...emptyItem({ id: RICE, name: 'Arroz', baseUnit: 'G' }),
            measure: { id: 'm', name: 'Concha' },
            measureCount: '1,5',
        };
        const input = toInput(
            form({ meals: [{ name: 'Café', suggestedTime: '', note: '', items: [item] }] }),
            3,
        );
        expect(input.baseVersion).toBe(3);
        expect(input.meals[0]?.items?.[0]).toEqual({
            foodId: RICE,
            measureId: 'm',
            measureCount: 1.5,
            alternatives: [],
        });
    });
});

describe('calorias e macros do plano (DEV-0262)', () => {
    const RICE_FOOD = {
        id: RICE,
        name: 'Arroz, tipo 1, cozido',
        baseUnit: 'G',
        energyKcal: 128,
        proteinG: 2.5,
        carbsG: 28.1,
        fatG: 0.2,
        measures: [{ id: 'm-spoon', name: 'Colher', amount: 25 }],
    };
    const summary = () => screen.getByRole('complementary', { name: 'Total do dia' });

    it('mostra o total do dia em rosca, com as gramas e o percentual escritos, e o quanto falta para cada meta', async () => {
        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 200,
            body: plan({ targets: { kcal: 300, proteinG: 10 } }),
        });
        replies.set(`GET /foods/${RICE}`, { status: 200, body: RICE_FOOD });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        // 100 g de arroz: 128 kcal, P 2,5 g, C 28,1 g, G 0,2 g. Calorias dos macros: 10 + 112,4 + 1,8 = 124,2.
        await waitFor(() => expect(summary()).toHaveTextContent('128de 300 kcal'));
        const donut = within(summary()).getByRole('img');
        expect(donut).toHaveAccessibleName('Proteína 8%, Carboidrato 90%, Gordura 1%; 128 kcal de 300');
        const macros = within(summary()).getByRole('list', { name: 'Macros do dia' });
        expect(
            within(macros)
                .getAllByRole('listitem')
                .map((item) => item.textContent),
        ).toEqual(['Proteína2,5 g de 10 g8%', 'Carboidrato28,1 g90%', 'Gordura0,2 g1%']);
        const goals = within(summary()).getByRole('list', { name: 'Metas do dia' });
        expect(goals).toHaveTextContent('Calorias: faltam 172 kcal');
        expect(goals).toHaveTextContent('Proteína: faltam 7,5 g');
        expect(goals).not.toHaveTextContent('Carboidrato');
        // As metas carregam no formulário.
        expect(screen.getByLabelText('Meta de calorias (kcal)')).toHaveValue('300');
        expect(screen.getByLabelText('Meta de proteína (g)')).toHaveValue('10');
        expect(screen.getByLabelText('Meta de gordura (g)')).toHaveValue('');
    });

    it('atualiza enquanto a nutricionista monta: mudar a quantidade muda o total e o quanto falta', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan({ targets: { kcal: 300 } }) });
        replies.set(`GET /foods/${RICE}`, { status: 200, body: RICE_FOOD });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        const amount = await screen.findByLabelText('Quantidade de Arroz, tipo 1, cozido');
        await waitFor(() => expect(summary()).toHaveTextContent('Calorias: faltam 172 kcal'));
        await user.clear(amount);
        await user.type(amount, '250');

        // 250 g: 320 kcal.
        expect(summary()).toHaveTextContent('320de 300 kcal');
        expect(summary()).toHaveTextContent('Calorias: 20 kcal acima da meta');
        await user.clear(amount);
        await user.type(amount, '234,375');
        expect(summary()).toHaveTextContent('Calorias: meta atingida');
    });

    it('a medida caseira entra pela quantidade dela, e a alternativa não soma', async () => {
        replies.set(`GET /meal-plans/${PLAN}`, {
            status: 200,
            body: plan({
                meals: [
                    {
                        position: 0,
                        name: 'Almoço',
                        items: [
                            savedItem({
                                amount: 50,
                                measureId: 'm-spoon',
                                measureName: 'Colher',
                                measureCount: 2,
                                alternatives: [
                                    { foodId: PASTA, foodName: 'Macarrão', baseUnit: 'G', amount: 80 },
                                ],
                            }),
                        ],
                        total: amounts(64, 1.3, 14.1, 0.1),
                    },
                ],
            }),
        });
        replies.set(`GET /foods/${RICE}`, { status: 200, body: RICE_FOOD });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        // 2 colheres de 25 g: 50 g de arroz, 64 kcal; o macarrão da alternativa fica de fora.
        await waitFor(() => expect(summary()).toHaveTextContent('64kcal'));
        expect(summary()).toHaveTextContent('Sem meta definida');
        expect(within(summary()).queryByRole('list', { name: 'Metas do dia' })).not.toBeInTheDocument();
    });

    it('se um alimento não carrega, o painel diz que o total está incompleto e não mostra o quanto falta', async () => {
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan({ targets: { kcal: 300 } }) });
        replies.set(`GET /foods/${RICE}`, { status: 500, body: { detail: 'Fora do ar.' } });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        expect(
            await within(await screen.findByRole('complementary', { name: 'Total do dia' })).findByRole(
                'alert',
            ),
        ).toHaveTextContent('Não foi possível carregar todos os alimentos: o total está incompleto.');
        expect(summary()).not.toHaveTextContent('Carregando os alimentos');
        expect(within(summary()).queryByRole('list', { name: 'Metas do dia' })).not.toBeInTheDocument();
        expect(summary()).toHaveTextContent('O quanto falta para a meta aparece com o total completo.');
    });

    it('salva as metas no plano, valida os limites e, sem meta, não manda o campo', async () => {
        const user = userEvent.setup();
        replies.set(`GET /meal-plans/${PLAN}`, { status: 200, body: plan({ targets: { kcal: 1800 } }) });
        replies.set(`GET /foods/${RICE}`, { status: 200, body: RICE_FOOD });
        replies.set(`PUT /meal-plans/${PLAN}`, { status: 200, body: plan() });
        replies.set(`GET /clients/${CLIENT}/meal-plans`, { status: 200, body: [] });
        renderAt(`/app/clientes/${CLIENT}/planos/${PLAN}`);

        const kcal = await screen.findByLabelText('Meta de calorias (kcal)');
        const fat = screen.getByLabelText('Meta de gordura (g)');
        expect(kcal).toHaveAttribute('inputmode', 'numeric');
        expect(fat).toHaveAttribute('inputmode', 'decimal');
        await user.clear(kcal);
        await user.type(kcal, '0');
        await user.type(fat, '1000,5');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));
        expect(screen.getByText('A meta de calorias vai de 1 a 10000 kcal.')).toBeInTheDocument();
        expect(screen.getByText('A meta de gordura vai de 0,1 a 1000 g, com uma casa.')).toBeInTheDocument();
        expect(kcal).toHaveAttribute('aria-invalid', 'true');
        expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(0);

        // Editar sem mexer na meta manda a meta de volta: o PUT sem metas apagaria a meta (DEV-0277).
        await user.clear(kcal);
        await user.type(kcal, '1800');
        await user.clear(fat);
        await user.type(fat, '60,5');
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));
        await waitFor(() => expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(1));
        expect((sent(`PUT /meal-plans/${PLAN}`)[0]?.body as { targets?: unknown }).targets).toEqual({
            kcal: 1800,
            fatG: 60.5,
        });

        // Sem nenhuma meta, o campo não vai.
        await user.clear(screen.getByLabelText('Meta de calorias (kcal)'));
        await user.clear(screen.getByLabelText('Meta de gordura (g)'));
        await user.click(screen.getByRole('button', { name: 'Salvar plano' }));
        await waitFor(() => expect(sent(`PUT /meal-plans/${PLAN}`)).toHaveLength(2));
        expect(sent(`PUT /meal-plans/${PLAN}`)[1]?.body).not.toHaveProperty('targets');
    });

    it('as regras do total e das metas', () => {
        const form = (items: ItemForm[]): MealPlanForm => ({
            name: 'Plano',
            startsOn: '2026-12-01',
            note: '',
            targets: NO_TARGETS,
            meals: [{ name: 'Almoço', suggestedTime: '', note: '', items }],
        });
        const rice = { id: RICE, name: 'Arroz', baseUnit: 'G' };
        const foods = new Map([[RICE, RICE_FOOD as unknown as Food]]);

        expect(dayTotals(form([{ ...emptyItem(rice), amount: '200' }]), foods)).toEqual({
            kcal: 256,
            proteinG: 5,
            carbsG: 56.2,
            fatG: 0.4,
            complete: true,
        });
        // Quantidade inválida não soma; alimento que não chegou deixa o total incompleto.
        expect(dayTotals(form([{ ...emptyItem(rice), amount: '' }]), foods).kcal).toBe(0);
        expect(
            dayTotals(form([emptyItem({ id: 'outro', name: 'Outro', baseUnit: 'G' })]), foods).complete,
        ).toBe(false);
        // Medida que não existe no alimento não soma.
        expect(
            dayTotals(
                form([{ ...emptyItem(rice), measure: { id: 'sumiu', name: 'Sumiu' }, measureCount: '2' }]),
                foods,
            ).kcal,
        ).toBe(0);

        expect(macroShares({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, complete: true })).toEqual({
            protein: 0,
            carbs: 0,
            fat: 0,
        });
        const shares = macroShares({ kcal: 0, proteinG: 25, carbsG: 25, fatG: 0, complete: true });
        expect(shares.protein).toBeCloseTo(50);
        expect(shares.fat).toBe(0);

        expect(targetsInput(NO_TARGETS)).toBeUndefined();
        expect(targetsInput({ kcal: '1800', proteinG: '', carbsG: '200,5', fatG: '' })).toEqual({
            kcal: 1800,
            proteinG: undefined,
            carbsG: 200.5,
            fatG: undefined,
        });
        const errors = validate({
            ...form([]),
            targets: { kcal: '10001', proteinG: '0', carbsG: '12,34', fatG: '1000' },
        });
        expect(errors['targets.kcal']).toBeDefined();
        expect(errors['targets.proteinG']).toBeDefined();
        expect(errors['targets.carbsG']).toBeDefined();
        expect(errors['targets.fatG']).toBeUndefined();
        // A meta de calorias é inteira.
        expect(
            validate({ ...form([]), targets: { ...NO_TARGETS, kcal: '1800.5' } })['targets.kcal'],
        ).toBeDefined();
    });
});

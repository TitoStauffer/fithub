import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/features/auth/AuthProvider';
import { fakeAuthClient, userWith } from '@/features/auth/fakeAuthClient';

import { calendarCells, dayState, monthLabel, monthRange, monthSummary, shiftMonth } from './calendarRules';
import { DietCalendar } from './DietCalendar';

const CLIENT = '0193a1b2-0000-7000-8000-00000000000c';
const NOW = new Date(2026, 10, 25, 12);
const BASE = 'http://localhost:8084';
const PROGRESS = (from: string, to: string) =>
    `${BASE}/clients/${CLIENT}/progress/nutrition?from=${from}&to=${to}`;
const LOGS = (day: string) => `${BASE}/clients/${CLIENT}/meal-logs?from=${day}&to=${day}`;
const PLAN = 'plan-1';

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

function renderCalendar() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={queryClient}>
            <AuthProvider client={fakeAuthClient({ user: userWith('nutritionist') })}>
                <DietCalendar clientId={CLIENT} now={NOW} />
            </AuthProvider>
        </QueryClientProvider>,
    );
}

// Novembro: dia 1 completo, 2 parcial, 3 não cumpriu (registrou e não fez), 4 sem registro, 5 sem refeição prescrita.
const NOVEMBER = {
    adherence: {
        done: 5.5,
        prescribed: 16,
        percent: 34.4,
        days: [
            { day: '2026-11-01', done: 4, prescribed: 4, logged: 4 },
            { day: '2026-11-02', done: 1.5, prescribed: 4, logged: 3 },
            { day: '2026-11-03', done: 0, prescribed: 4, logged: 2 },
            { day: '2026-11-04', done: 0, prescribed: 4, logged: 0 },
            { day: '2026-11-05', done: 0, prescribed: 0, logged: 0 },
        ],
    },
};

const day = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}( |,|$)`) });

describe('calendário de adesão à dieta (DEV-0263)', () => {
    it('mostra o mês com o estado de cada dia em forma e símbolo, e o resumo no topo', async () => {
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 200, body: NOVEMBER });
        renderCalendar();

        expect(await screen.findByText('Novembro de 2026')).toBeInTheDocument();
        const summary = screen.getByRole('list', { name: 'Resumo do mês' });
        expect(summary).toHaveTextContent('Adesão no mês34,4%');
        expect(summary).toHaveTextContent('Dias completos1 de 4');
        expect(summary).toHaveTextContent('Dias sem registro1');

        expect(day('1 de novembro')).toHaveAccessibleName('1 de novembro, cumpriu tudo');
        expect(day('1 de novembro')).toHaveTextContent('1✓');
        expect(day('2 de novembro')).toHaveAccessibleName('2 de novembro, parcial');
        expect(day('2 de novembro')).toHaveTextContent('2½');
        expect(day('3 de novembro')).toHaveAccessibleName('3 de novembro, não cumpriu');
        expect(day('3 de novembro')).toHaveTextContent('3×');
        expect(day('4 de novembro')).toHaveAccessibleName('4 de novembro, sem registro');
        expect(day('4 de novembro')).toHaveTextContent('4–');
        expect(day('4 de novembro')).toHaveClass('border-dashed');
        expect(day('5 de novembro')).toHaveAccessibleName('5 de novembro, sem refeição prescrita');
        // O futuro não tem estado nem se escolhe.
        expect(day('26 de novembro')).toHaveAccessibleName('26 de novembro');
        expect(day('26 de novembro')).toBeDisabled();
        // Novembro de 2026 começa num domingo: nenhuma casa vazia antes do dia 1.
        const grid = screen.getByRole('group', { name: 'Dias de Novembro de 2026' });
        expect(grid.firstElementChild).toHaveAccessibleName('1 de novembro, cumpriu tudo');
        expect(screen.getByRole('list', { name: 'Legenda' })).toHaveTextContent(
            '✓ cumpriu tudo½ parcial× não cumpriu– sem registro',
        );
        expect(requested).toContain(PROGRESS('2026-11-01', '2026-11-25'));
    });

    it('tocar no dia abre as refeições dele, com o nome da versão do plano e o estado', async () => {
        const user = userEvent.setup();
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 200, body: NOVEMBER });
        replies.set(LOGS('2026-11-02'), {
            status: 200,
            body: [
                {
                    id: 'l1',
                    planId: PLAN,
                    version: 2,
                    mealPosition: 0,
                    loggedOn: '2026-11-02',
                    status: 'DONE',
                    substitutions: [],
                },
                {
                    id: 'l2',
                    planId: PLAN,
                    version: 2,
                    mealPosition: 1,
                    loggedOn: '2026-11-02',
                    status: 'PARTIAL',
                    substitutions: [{ foodId: 'f', alternativeFoodId: 'g' }],
                    deviation: 'Comeu metade',
                },
                {
                    id: 'l3',
                    planId: PLAN,
                    version: 2,
                    mealPosition: 3,
                    loggedOn: '2026-11-02',
                    status: 'SKIPPED',
                    substitutions: [],
                },
            ],
        });
        replies.set(`${BASE}/meal-plans/${PLAN}/versions/2`, {
            status: 200,
            body: {
                id: PLAN,
                version: 2,
                meals: [
                    { position: 0, name: 'Café da manhã' },
                    { position: 1, name: 'Almoço' },
                ],
            },
        });
        renderCalendar();

        await user.click(await screen.findByRole('button', { name: '2 de novembro, parcial' }));

        expect(day('2 de novembro')).toHaveAttribute('aria-pressed', 'true');
        const meals = await screen.findByRole('region', { name: 'Refeições de 02/11/2026' });
        await waitFor(() => expect(meals).toHaveTextContent('Café da manhã: feita'));
        expect(meals).toHaveTextContent('Almoço: parcial, com alternativa — Comeu metade');
        // Sem o nome na versão, a posição.
        expect(meals).toHaveTextContent('Refeição 4: não feita');
        expect(requested).toContain(LOGS('2026-11-02'));
    });

    it('o dia sem registro diz que não há refeição registrada', async () => {
        const user = userEvent.setup();
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 200, body: NOVEMBER });
        replies.set(LOGS('2026-11-04'), { status: 200, body: [] });
        renderCalendar();

        await user.click(await screen.findByRole('button', { name: '4 de novembro, sem registro' }));

        expect(await screen.findByText('Nenhuma refeição registrada neste dia.')).toBeInTheDocument();
    });

    it('as setas trocam o mês, pedem o mês inteiro do passado e não passam do mês atual', async () => {
        const user = userEvent.setup();
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 200, body: NOVEMBER });
        replies.set(PROGRESS('2026-10-01', '2026-10-31'), {
            status: 200,
            body: { adherence: { done: 0, prescribed: 0, days: [] } },
        });
        renderCalendar();

        expect(await screen.findByRole('button', { name: 'Próximo mês' })).toBeDisabled();
        await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

        expect(screen.getByText('Outubro de 2026')).toBeInTheDocument();
        expect(await screen.findByText('Nenhuma refeição prescrita neste mês.')).toBeInTheDocument();
        expect(requested).toContain(PROGRESS('2026-10-01', '2026-10-31'));
        expect(screen.getByRole('list', { name: 'Resumo do mês' })).toHaveTextContent('Adesão no mês—');
        // Outubro de 2026 começa numa quinta: quatro casas vazias antes do dia 1.
        const grid = screen.getByRole('group', { name: 'Dias de Outubro de 2026' });
        expect(Array.from(grid.children).findIndex((cell) => cell.tagName === 'BUTTON')).toBe(4);
        expect(screen.getByRole('button', { name: 'Próximo mês' })).toBeEnabled();
        await user.click(screen.getByRole('button', { name: 'Próximo mês' }));
        expect(screen.getByText('Novembro de 2026')).toBeInTheDocument();
    });

    it('se o vínculo acabar ao abrir o dia, as refeições avisam que o acesso acabou', async () => {
        const user = userEvent.setup();
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 200, body: NOVEMBER });
        replies.set(LOGS('2026-11-02'), { status: 404, body: { detail: 'Sem vínculo.' } });
        renderCalendar();

        await user.click(await screen.findByRole('button', { name: '2 de novembro, parcial' }));

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acesso a este cliente acabou: o vínculo foi encerrado ou o acompanhamento venceu.',
        );
    });

    it('sem vínculo, avisa que o acesso acabou', async () => {
        replies.set(PROGRESS('2026-11-01', '2026-11-25'), { status: 404, body: { detail: 'Sem vínculo.' } });
        renderCalendar();

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'O acesso a este cliente acabou: o vínculo foi encerrado ou o acompanhamento venceu.',
        );
        expect(screen.queryByRole('group')).not.toBeInTheDocument();
    });

    it('as regras do calendário', () => {
        expect(dayState(undefined)).toBe('none');
        expect(dayState({ day: 'd', done: 0, prescribed: 0, logged: 0 })).toBe('none');
        expect(dayState({ day: 'd', done: 3, prescribed: 3, logged: 3 })).toBe('complete');
        expect(dayState({ day: 'd', done: 0.5, prescribed: 3, logged: 1 })).toBe('partial');
        expect(dayState({ day: 'd', done: 0, prescribed: 3, logged: 1 })).toBe('missed');
        expect(dayState({ day: 'd', done: 0, prescribed: 3, logged: 0 })).toBe('unlogged');
        expect(dayState({ day: 'd', done: 0, prescribed: 3 })).toBe('unlogged');

        expect(monthLabel({ year: 2026, month: 0 })).toBe('Janeiro de 2026');
        expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
        expect(monthRange({ year: 2026, month: 1 }, NOW)).toEqual({ from: '2026-02-01', to: '2026-02-28' });
        expect(monthRange({ year: 2026, month: 10 }, NOW)).toEqual({ from: '2026-11-01', to: '2026-11-25' });
        expect(calendarCells({ year: 2026, month: 1 }).slice(0, 1)).toEqual(['2026-02-01']);
        expect(calendarCells({ year: 2026, month: 2 }).filter((cell) => cell === null)).toHaveLength(0);
        expect(monthSummary(NOVEMBER.adherence.days)).toEqual({ complete: 1, prescribed: 4, unlogged: 1 });
    });
});

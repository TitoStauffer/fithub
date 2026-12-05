import { useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { messageOf } from '@/features/clients/messages';
import { useNutritionApi } from '@/features/foods/useNutritionApi';
import { cn } from '@/lib/utils';

import {
    DAY_STATES,
    MONTHS,
    calendarCells,
    dayState,
    monthLabel,
    monthOf,
    monthRange,
    monthSummary,
    shiftMonth,
    type CalendarMonth,
} from './calendarRules';
import { formatDay } from './progressPeriod';

const NUMBER = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const STATUS: Record<string, string> = { DONE: 'feita', PARTIAL: 'parcial', SKIPPED: 'não feita' };

const dayNumber = (day: string) => Number(day.slice(8));

/**
 * Calendário de adesão à dieta do paciente vinculado (DEV-0263): o mês com cada dia num estado de forma, símbolo e
 * cor (cumpriu tudo, parcial, não cumpriu, sem registro), o resumo do mês no topo e, ao escolher um dia, as refeições
 * registradas nele. As setas trocam o mês; o futuro não entra.
 */
export function DietCalendar({ clientId, now }: { clientId: string; now: Date }) {
    const nutrition = useNutritionApi();
    const [shown, setShown] = useState<CalendarMonth>(monthOf(now));
    const [picked, setPicked] = useState<string>();
    const { from, to } = monthRange(shown, now);
    const current = monthOf(now);
    const isCurrent = shown.year === current.year && shown.month === current.month;

    const month = useQuery({
        queryKey: ['nutritionist', 'client', clientId, 'diet-calendar', from, to],
        queryFn: () => nutrition.clientDietProgress(clientId, from, to),
        retry: false,
    });
    const logs = useQuery({
        queryKey: ['nutritionist', 'client', clientId, 'meal-logs', picked],
        queryFn: () => nutrition.clientMealLogs(clientId, picked ?? '', picked ?? ''),
        enabled: picked !== undefined,
        retry: false,
    });
    // O nome de cada refeição vem da versão do plano que valia no registro.
    const versions = [...new Set((logs.data ?? []).map((log) => `${log.planId ?? ''}|${log.version ?? 0}`))];
    const plans = useQueries({
        queries: versions.map((key) => {
            const [planId = '', version = '0'] = key.split('|');
            return {
                queryKey: ['nutritionist', 'meal-plan', planId, 'version', version],
                queryFn: () => nutrition.mealPlanVersion(planId, Number(version)),
                staleTime: Infinity,
                retry: false,
            };
        }),
    });
    const mealName = (
        planId: string | undefined,
        version: number | undefined,
        position: number | undefined,
    ) => {
        const plan = plans[versions.indexOf(`${planId ?? ''}|${version ?? 0}`)]?.data;
        return plan?.meals?.find((meal) => meal.position === position)?.name;
    };

    const days = month.data?.adherence?.days ?? [];
    const byDay = new Map(days.map((day) => [day.day ?? '', day]));
    const summary = monthSummary(days);
    const percent = month.data?.adherence?.percent;
    const go = (offset: number) => {
        setShown(shiftMonth(shown, offset));
        setPicked(undefined);
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <h5 className="text-sm font-medium">Calendário de adesão</h5>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Mês anterior"
                    onClick={() => go(-1)}
                >
                    ‹
                </Button>
                <span aria-live="polite" className="font-semibold">
                    {monthLabel(shown)}
                </span>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="Próximo mês"
                    disabled={isCurrent}
                    onClick={() => go(1)}
                >
                    ›
                </Button>
            </div>

            {month.isPending ? <p role="status">Carregando o mês…</p> : null}
            {month.isError ? <p role="alert">{messageOf(month.error)}</p> : null}
            {month.data ? (
                <>
                    <ul aria-label="Resumo do mês" className="flex flex-wrap gap-3">
                        <li className="rounded-lg bg-background px-4 py-3">
                            <span className="block text-sm text-muted-foreground">Adesão no mês</span>
                            <span className="text-[22px] font-bold">
                                {percent === undefined ? '—' : `${NUMBER.format(percent)}%`}
                            </span>
                        </li>
                        <li className="rounded-lg bg-background px-4 py-3">
                            <span className="block text-sm text-muted-foreground">Dias completos</span>
                            <span className="text-[22px] font-bold">
                                {summary.complete} de {summary.prescribed}
                            </span>
                        </li>
                        <li className="rounded-lg bg-background px-4 py-3">
                            <span className="block text-sm text-muted-foreground">Dias sem registro</span>
                            <span className="text-[22px] font-bold">{summary.unlogged}</span>
                        </li>
                    </ul>
                    {summary.prescribed === 0 ? (
                        <p className="text-muted-foreground">Nenhuma refeição prescrita neste mês.</p>
                    ) : null}

                    <div className="max-w-3xl space-y-2">
                        <div
                            aria-hidden="true"
                            className="grid grid-cols-7 gap-1.5 text-center text-xs font-bold text-muted-foreground"
                        >
                            {WEEKDAYS.map((weekday) => (
                                <span key={weekday}>{weekday}</span>
                            ))}
                        </div>
                        <div
                            role="group"
                            aria-label={`Dias de ${monthLabel(shown)}`}
                            className="grid grid-cols-7 gap-1.5"
                        >
                            {calendarCells(shown).map((day, index) => {
                                if (!day) return <span key={`vazio-${index}`} />;
                                const future = day > to;
                                const state = future ? 'none' : dayState(byDay.get(day));
                                const look = DAY_STATES[state];
                                const label = `${dayNumber(day)} de ${MONTHS[shown.month] ?? ''}${future ? '' : `, ${look.label}`}`;
                                return (
                                    <button
                                        key={day}
                                        type="button"
                                        aria-label={label}
                                        aria-pressed={picked === day}
                                        data-state={state}
                                        disabled={future}
                                        onClick={() => setPicked(day)}
                                        className={cn(
                                            'flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50',
                                            look.className,
                                            picked === day && 'ring-2 ring-ring',
                                        )}
                                    >
                                        <span className="text-sm font-bold">{dayNumber(day)}</span>
                                        <span aria-hidden="true" className="text-sm font-bold">
                                            {look.mark}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <ul aria-label="Legenda" className="flex flex-wrap gap-4 pt-1 text-sm">
                            {(['complete', 'partial', 'missed', 'unlogged'] as const).map((state) => (
                                <li key={state}>
                                    <span aria-hidden="true" className="font-bold">
                                        {DAY_STATES[state].mark}
                                    </span>{' '}
                                    {DAY_STATES[state].label}
                                </li>
                            ))}
                        </ul>
                    </div>
                </>
            ) : null}

            {picked ? (
                <section
                    aria-label={`Refeições de ${formatDay(picked)}`}
                    className="space-y-2 rounded-lg bg-background p-4"
                >
                    <h6 className="font-semibold">Refeições de {formatDay(picked)}</h6>
                    {logs.isPending ? <p role="status">Carregando as refeições…</p> : null}
                    {logs.isError ? <p role="alert">{messageOf(logs.error)}</p> : null}
                    {logs.data && logs.data.length === 0 ? (
                        <p className="text-muted-foreground">Nenhuma refeição registrada neste dia.</p>
                    ) : null}
                    {logs.data && logs.data.length > 0 ? (
                        <ul className="space-y-1 text-sm">
                            {logs.data.map((log) => (
                                <li key={log.id}>
                                    <span className="font-medium">
                                        {mealName(log.planId, log.version, log.mealPosition) ??
                                            `Refeição ${(log.mealPosition ?? 0) + 1}`}
                                    </span>
                                    : {STATUS[log.status ?? ''] ?? log.status}
                                    {(log.substitutions ?? []).length > 0 ? ', com alternativa' : ''}
                                    {log.deviation ? ` — ${log.deviation}` : ''}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </section>
            ) : null}
        </div>
    );
}

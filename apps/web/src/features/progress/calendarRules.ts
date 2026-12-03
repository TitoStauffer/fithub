import type { DietAdherenceDay } from '@/lib/nutritionApi';

/** Estado de um dia no calendário de adesão (DEV-0263). `none`: sem refeição prescrita, fica neutro. */
export type DayState = 'complete' | 'partial' | 'missed' | 'unlogged' | 'none';

/**
 * Estado do dia pelo feito, pelo prescrito e pelo registrado (DEV-0276): tudo feito é "cumpriu tudo"; algo feito, parcial;
 * nada feito com registro, "não cumpriu"; nada registrado, "sem registro".
 */
export function dayState(day: DietAdherenceDay | undefined): DayState {
    const prescribed = day?.prescribed ?? 0;
    if (!day || prescribed === 0) return 'none';
    const done = day.done ?? 0;
    if (done >= prescribed) return 'complete';
    if (done > 0) return 'partial';
    return (day.logged ?? 0) > 0 ? 'missed' : 'unlogged';
}

/** Rótulo, símbolo e classes de cada estado: a forma e o símbolo dizem o estado sem depender da cor. */
export const DAY_STATES: Record<DayState, { label: string; mark: string; className: string }> = {
    complete: {
        label: 'cumpriu tudo',
        mark: '✓',
        className: 'border border-success/40 bg-success/15 text-success',
    },
    partial: {
        label: 'parcial',
        mark: '½',
        className: 'border border-primary/40 bg-accent text-accent-foreground',
    },
    missed: {
        label: 'não cumpriu',
        mark: '×',
        className: 'border-2 border-destructive/60 bg-card text-destructive',
    },
    unlogged: {
        label: 'sem registro',
        mark: '–',
        className: 'border-2 border-dashed border-input bg-card text-muted-foreground',
    },
    none: {
        label: 'sem refeição prescrita',
        mark: '',
        className: 'border border-border bg-background text-muted-foreground',
    },
};

const pad = (value: number) => String(value).padStart(2, '0');
const iso = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

export const MONTHS = [
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro',
];

/** O mês do calendário: ano e mês (0 a 11). */
export interface CalendarMonth {
    year: number;
    month: number;
}

export function monthOf(date: Date): CalendarMonth {
    return { year: date.getFullYear(), month: date.getMonth() };
}

export function shiftMonth({ year, month }: CalendarMonth, offset: number): CalendarMonth {
    const date = new Date(year, month + offset, 1);
    return { year: date.getFullYear(), month: date.getMonth() };
}

/** "Novembro de 2026". */
export function monthLabel({ year, month }: CalendarMonth): string {
    const name = MONTHS[month] ?? '';
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
}

/** Do dia 1º ao último dia do mês, sem passar de hoje (o futuro não tem registro). */
export function monthRange({ year, month }: CalendarMonth, today: Date): { from: string; to: string } {
    const last = new Date(year, month + 1, 0).getDate();
    const end = iso(year, month, last);
    const now = iso(today.getFullYear(), today.getMonth(), today.getDate());
    return { from: iso(year, month, 1), to: end < now ? end : now };
}

/** Os dias do mês na grade de domingo a sábado: `null` nas casas antes do dia 1º. */
export function calendarCells({ year, month }: CalendarMonth): (string | null)[] {
    const blanks = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    return [
        ...Array.from({ length: blanks }, () => null),
        ...Array.from({ length: days }, (_, index) => iso(year, month, index + 1)),
    ];
}

/** Resumo do mês: dias completos e sem registro, entre os dias com refeição prescrita. */
export function monthSummary(days: DietAdherenceDay[]): {
    complete: number;
    prescribed: number;
    unlogged: number;
} {
    const states = days.map(dayState).filter((state) => state !== 'none');
    return {
        complete: states.filter((state) => state === 'complete').length,
        prescribed: states.length,
        unlogged: states.filter((state) => state === 'unlogged').length,
    };
}

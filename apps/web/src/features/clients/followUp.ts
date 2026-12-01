/**
 * Datas do acompanhamento na tela do profissional (DEV-0225, FR-63, FR-64). A API guarda dias do calendário
 * (`AAAA-MM-DD`); aqui as contas são feitas no dia local, sem hora, para "vence em N dias" não mudar com o fuso.
 */

/** A partir de quantos dias antes da data o cliente aparece como "vencendo". */
export const WARNING_DAYS = 7;

/** A renovação vai no máximo até 12 meses a partir de hoje (a API recusa além disso). */
export const MAX_MONTHS = 12;

/** Atalhos de renovação, em meses. */
export const SHORTCUTS = [1, 2, 3] as const;

/** Durações do convite, de 1 a 12 meses; 3 é o padrão. */
export const INVITATION_MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
export const DEFAULT_INVITATION_MONTHS = 3;

/** O dia local de um instante, como `AAAA-MM-DD`. */
export function isoDay(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

function parse(day: string): Date {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year ?? 0, (month ?? 1) - 1, date ?? 1);
}

/** Soma meses a um dia; o dia 31 num mês de 30 vira o último dia do mês, como na API (Java `plusMonths`). */
export function plusMonths(day: string, months: number): string {
    const start = parse(day);
    const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(start.getDate(), lastDay));
    return isoDay(target);
}

/** Dias de hoje até a data (negativo quando já passou). */
export function daysUntil(day: string, today: string): number {
    return Math.round((parse(day).getTime() - parse(today).getTime()) / 86_400_000);
}

/** Dia por extenso curto, em português (`23/02/2027`). */
export function formatDay(day: string): string {
    return parse(day).toLocaleDateString('pt-BR');
}

export type FollowUpStatus = { kind: 'expired' } | { kind: 'ending'; days: number } | { kind: 'ok' };

/** Como o acompanhamento está hoje, para a lista de clientes. O vencido vem da API; o "vencendo" é da tela. */
export function followUpStatus(until: string, expired: boolean, today: string): FollowUpStatus {
    if (expired) return { kind: 'expired' };
    const days = daysUntil(until, today);
    if (days <= WARNING_DAYS) return { kind: 'ending', days: Math.max(days, 0) };
    return { kind: 'ok' };
}

/**
 * Data de um atalho de renovação: conta a partir da data atual quando ela ainda não passou, e de hoje quando já
 * venceu. Devolve `undefined` quando passaria do máximo de 12 meses a partir de hoje.
 */
export function shortcutDate(until: string, months: number, today: string): string | undefined {
    const base = daysUntil(until, today) >= 0 ? until : today;
    const date = plusMonths(base, months);
    return daysUntil(date, plusMonths(today, MAX_MONTHS)) > 0 ? undefined : date;
}

export function monthsLabel(months: number): string {
    return months === 1 ? '1 mês' : `${months} meses`;
}

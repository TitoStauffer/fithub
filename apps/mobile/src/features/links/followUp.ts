/**
 * Datas do acompanhamento no app do cliente (DEV-0226, FR-63, FR-64). A API manda dias do calendário (`AAAA-MM-DD`);
 * as contas são no dia local, sem hora, para "faltam N dias" não mudar com o fuso.
 */

/** A partir de quantos dias antes da data o app avisa o cliente. */
export const WARNING_DAYS = 7;

/** Por quantos dias depois da data o profissional ainda renova (DEV-0224). */
export const GRACE_DAYS = 30;

function parse(day: string): Date {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(year ?? 0, (month ?? 1) - 1, date ?? 1);
}

/** O dia local de um instante, como `AAAA-MM-DD`. */
export function isoDay(date: Date): string {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

/** Dias de hoje até a data (negativo quando já passou). */
export function daysUntil(day: string, today: string): number {
    return Math.round((parse(day).getTime() - parse(today).getTime()) / 86_400_000);
}

export function plusDays(day: string, days: number): string {
    const date = parse(day);
    date.setDate(date.getDate() + days);
    return isoDay(date);
}

export function formatDay(day: string): string {
    return parse(day).toLocaleDateString('pt-BR');
}

export type FollowUpNotice =
    { kind: 'expired'; lastRenewalDay: string } | { kind: 'ending'; days: number } | { kind: 'ok' };

/** O aviso de um vínculo ativo. O vencido vem da API; o "acabando" é da tela, de 7 dias antes até a data. */
export function followUpNotice(until: string, expired: boolean, today: string): FollowUpNotice {
    if (expired) return { kind: 'expired', lastRenewalDay: plusDays(until, GRACE_DAYS) };
    const days = daysUntil(until, today);
    if (days <= WARNING_DAYS) return { kind: 'ending', days: Math.max(days, 0) };
    return { kind: 'ok' };
}

export function monthsLabel(months: number): string {
    return months === 1 ? '1 mês' : `${months} meses`;
}

import { fetchMyEntitlement, type ClientEntitlement } from '../../lib/api';
import type { ApiFetch } from '../../lib/apiFetch';

/** O plano do cliente, lido do client-service (DEV-0237). */
export interface PlanApi {
    fetchEntitlement(): Promise<ClientEntitlement | null>;
}

export function planApiFrom(apiFetch: ApiFetch): PlanApi {
    return { fetchEntitlement: () => fetchMyEntitlement(apiFetch) };
}

/**
 * O que o Plus libera, da tabela do PRD (seção 9.2). Sem preço nem link de pagamento: o Plus é vendido só pela web, pelas
 * regras das lojas.
 */
export const PLUS_FEATURES = [
    'Fichas próprias sem limite',
    'Gráficos de evolução de todo o período',
    'Recordes lançados à mão',
    'Medidas e % de gordura na avaliação online',
    'Envio de fotos de evolução',
    'Registro de refeições',
] as const;

const pad = (value: number) => String(value).padStart(2, '0');

/** "aaaa-mm-dd" em "dd/mm/aaaa", sem Intl (nem todo motor do aparelho traz pt-BR). */
export function formatDay(isoDay: string): string {
    const [year, month, day] = isoDay.split('-');
    return `${day}/${month}/${year}`;
}

/**
 * O último dia do Plus fora do vínculo, no calendário de São Paulo, a partir do instante em que ele acaba: o instante é
 * exclusivo (o Plus que acaba à 00h de um dia vale até o dia anterior). São Paulo está em UTC−3, sem horário de verão
 * desde 2019.
 */
export function lastPlusDay(plusUntil: string): string {
    const last = new Date(Date.parse(plusUntil) - 1 - 3 * 60 * 60 * 1000);
    return `${pad(last.getUTCDate())}/${pad(last.getUTCMonth() + 1)}/${last.getUTCFullYear()}`;
}

/** O plano em texto, para a tela e para o leitor de tela: nunca só pela cor ou pela etiqueta. */
export function planSummary(entitlement: ClientEntitlement): { title: string; detail: string } {
    if (entitlement.plan === 'FREE') {
        return {
            title: 'Plano grátis',
            detail: 'Você registra treinos e peso, tem 1 ficha própria e vê a evolução dos últimos 90 dias.',
        };
    }
    switch (entitlement.reason) {
        case 'LINKED':
            return {
                title: 'Plus, pelo seu acompanhamento',
                detail: entitlement.linkedUntil
                    ? `Pago pelo seu profissional, até ${formatDay(entitlement.linkedUntil)}.`
                    : 'Pago pelo seu profissional, enquanto o acompanhamento durar.',
            };
        case 'AFTER_LINK':
            return {
                title: 'Plus, nos 30 dias depois do acompanhamento',
                detail: entitlement.plusUntil
                    ? `Até ${lastPlusDay(entitlement.plusUntil)}.`
                    : 'Por 30 dias depois do fim do acompanhamento.',
            };
        case 'PAID':
            return {
                title: 'Plus, pela sua assinatura',
                detail: entitlement.plusUntil
                    ? `Até ${lastPlusDay(entitlement.plusUntil)}.`
                    : 'Enquanto a assinatura estiver em dia.',
            };
        case 'COURTESY':
            // O Plus de cortesia do FitHub (DEV-0333), concedido pelo suporte, sem cobrança.
            return {
                title: 'Plus, de cortesia do FitHub',
                detail: entitlement.plusUntil
                    ? `Sem cobrança, até ${lastPlusDay(entitlement.plusUntil)}.`
                    : 'Sem cobrança.',
            };
        default:
            return { title: 'Plus', detail: 'Você tem tudo do Plus.' };
    }
}

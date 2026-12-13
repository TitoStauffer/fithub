import type { SummaryCard } from './progressSummary';

/** Como está a leitura que alimenta o cartão. */
export interface SummaryRead {
    isPending: boolean;
    isError: boolean;
}

/**
 * Um cartão do resumo; sem dado, o traço e o que falta. Enquanto a leitura não volta, ou quando ela falha, o cartão não
 * afirma ausência: diz que está carregando ou que não carregou (a aba aberta mostra o motivo do erro). Usado nos cartões
 * do topo da evolução do personal (DEV-0265) e no peso do painel de saúde da nutricionista (DEV-0327).
 */
export function SummaryItem({
    label,
    card,
    empty,
    read,
}: {
    label: string;
    card: SummaryCard | undefined;
    empty: string;
    read: SummaryRead;
}) {
    const detail = read.isPending
        ? 'Carregando…'
        : read.isError
          ? 'Não foi possível carregar.'
          : (card?.detail ?? empty);
    return (
        <li className="flex flex-col gap-1 rounded-lg bg-background p-4">
            <span className="text-sm text-muted-foreground">{label}</span>
            <span className="text-[22px] font-bold">{card?.value ?? '—'}</span>
            <span className="text-sm text-muted-foreground">{detail}</span>
        </li>
    );
}

import { useRef, type KeyboardEvent } from 'react';

import { cn } from '@/lib/utils';

import { LIMITS, letterOf, tabId, panelId, type PlanForm } from './planForm';

/**
 * Uma aba por divisão da ficha (DEV-0264), com "+" para criar outra. Segue o padrão de abas do WAI-ARIA: só a aba
 * aberta entra na ordem do Tab, e as setas, Home e End trocam de aba. A aba com erro leva um ponto e "(com erro)".
 */
export function DivisionTabs({
    form,
    selected,
    withErrors,
    readOnly,
    onSelect,
    onAdd,
}: {
    form: PlanForm;
    selected: number;
    withErrors: number[];
    readOnly: boolean;
    onSelect: (position: number) => void;
    onAdd: () => void;
}) {
    const tabs = useRef<(HTMLButtonElement | null)[]>([]);
    const count = form.divisions.length;

    const go = (position: number) => {
        onSelect(position);
        tabs.current[position]?.focus();
    };
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const next: Record<string, number> = {
            ArrowRight: (selected + 1) % count,
            ArrowLeft: (selected - 1 + count) % count,
            Home: 0,
            End: count - 1,
        };
        const target = next[event.key];
        if (target === undefined) return;
        event.preventDefault();
        go(target);
    };

    return (
        <div className="flex flex-wrap items-end gap-1 border-b border-border">
            <div
                role="tablist"
                aria-label="Divisões da ficha"
                className="flex flex-wrap gap-1"
                onKeyDown={onKeyDown}
            >
                {form.divisions.map((division, position) => {
                    const open = position === selected;
                    const hasError = withErrors.includes(position);
                    return (
                        <button
                            key={position}
                            ref={(element) => {
                                tabs.current[position] = element;
                            }}
                            type="button"
                            role="tab"
                            id={tabId(position)}
                            aria-selected={open}
                            aria-controls={open ? panelId(position) : undefined}
                            tabIndex={open ? 0 : -1}
                            // O ponto vermelho é só visual: o leitor de tela ouve "(com erro)" no nome da aba.
                            aria-label={hasError ? `Treino ${letterOf(position)} (com erro)` : undefined}
                            title={division.name || undefined}
                            onClick={() => onSelect(position)}
                            className={cn(
                                'min-h-11 border-b-[3px] px-4 text-base focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                open
                                    ? 'border-primary font-bold text-accent-text'
                                    : 'border-transparent font-medium text-muted-foreground',
                            )}
                        >
                            Treino {letterOf(position)}
                            {hasError ? (
                                <span aria-hidden="true" className="ml-1 text-destructive">
                                    •
                                </span>
                            ) : null}
                        </button>
                    );
                })}
            </div>
            {!readOnly && count < LIMITS.maxDivisions ? (
                <button
                    type="button"
                    aria-label="Nova divisão"
                    title="Nova divisão"
                    onClick={onAdd}
                    className="min-h-11 min-w-11 text-xl font-bold text-accent-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                    +
                </button>
            ) : null}
        </div>
    );
}

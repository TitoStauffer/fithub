import { useRef, type KeyboardEvent, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface TabItem {
    id: string;
    label: string;
}

/**
 * Abas com o painel da aba aberta (DEV-0265), no padrão de abas do WAI-ARIA: só a aba aberta entra na ordem do Tab,
 * as setas (dando a volta), Home e End trocam de aba e levam o foco junto. Só o painel aberto existe no DOM, e só a
 * aba aberta aponta para ele (`aria-controls`).
 */
export function Tabs({
    label,
    idPrefix,
    items,
    selected,
    onSelect,
    children,
}: {
    /** Nome do grupo de abas, para o leitor de tela. */
    label: string;
    /** Prefixo dos ids da aba e do painel, único na página. */
    idPrefix: string;
    items: TabItem[];
    selected: string;
    onSelect: (id: string) => void;
    /** O conteúdo da aba aberta. */
    children: ReactNode;
}) {
    const tabs = useRef<Record<string, HTMLButtonElement | null>>({});
    const index = Math.max(
        0,
        items.findIndex((item) => item.id === selected),
    );
    const tabId = (id: string) => `${idPrefix}-${id}-aba`;
    const panelId = (id: string) => `${idPrefix}-${id}-painel`;
    const current = items[index];

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const count = items.length;
        const next: Record<string, number> = {
            ArrowRight: (index + 1) % count,
            ArrowLeft: (index - 1 + count) % count,
            Home: 0,
            End: count - 1,
        };
        const target = items[next[event.key] ?? -1];
        if (!target) return;
        event.preventDefault();
        onSelect(target.id);
        tabs.current[target.id]?.focus();
    };

    return (
        <div className="space-y-4">
            <div
                role="tablist"
                aria-label={label}
                className="flex flex-wrap gap-1 border-b border-border"
                onKeyDown={onKeyDown}
            >
                {items.map((item) => {
                    const open = item.id === current?.id;
                    return (
                        <button
                            key={item.id}
                            ref={(element) => {
                                tabs.current[item.id] = element;
                            }}
                            type="button"
                            role="tab"
                            id={tabId(item.id)}
                            aria-selected={open}
                            aria-controls={open ? panelId(item.id) : undefined}
                            tabIndex={open ? 0 : -1}
                            onClick={() => onSelect(item.id)}
                            className={cn(
                                'min-h-11 border-b-[3px] px-4 text-base focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                open
                                    ? 'border-primary font-bold text-accent-text'
                                    : 'border-transparent font-medium text-muted-foreground',
                            )}
                        >
                            {item.label}
                        </button>
                    );
                })}
            </div>
            {current ? (
                <div role="tabpanel" id={panelId(current.id)} aria-labelledby={tabId(current.id)}>
                    {children}
                </div>
            ) : null}
        </div>
    );
}

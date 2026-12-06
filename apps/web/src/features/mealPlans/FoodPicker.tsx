import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';

import { Input } from '@/components/ui/field';
import { messageOf } from '@/features/clients/messages';
import { FOODS_KEY, useNutritionApi } from '@/features/foods/useNutritionApi';
import type { FoodSummary } from '@/lib/nutritionApi';
import { cn } from '@/lib/utils';

import type { PickedFood } from './mealPlanForm';

/** A lista aparece a partir de 2 letras, depois de uma pausa curta na digitação. */
export const MIN_QUERY = 2;
export const DEBOUNCE_MS = 250;

const KCAL = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** Os grupos da lista, na ordem de relevância da API (DEV-0278): os próprios primeiro, depois a TACO. */
function groupsOf(foods: FoodSummary[]): { title: string; foods: FoodSummary[] }[] {
    const own = foods.filter((food) => food.kind !== 'TACO');
    const taco = foods.filter((food) => food.kind === 'TACO');
    return [
        { title: 'Seus alimentos', foods: own },
        { title: 'Tabela TACO', foods: taco },
    ].filter((group) => group.foods.length > 0);
}

/**
 * Busca de alimento com autocomplete (DEV-0261), no padrão de combobox do WAI-ARIA: a lista aparece enquanto a
 * nutricionista digita, com os alimentos dela e os mais usados nos planos dela primeiro (`sort=relevance`) e as kcal
 * por 100 g (ou ml) em cada linha. Setas escolhem, Enter adiciona e Esc fecha; o clique também adiciona.
 */
export function FoodPicker({
    label,
    onPick,
}: {
    /** Nome acessível do campo, que diz para onde vai o alimento. */
    label: string;
    onPick: (food: PickedFood) => void;
}) {
    const api = useNutritionApi();
    const id = useId();
    const listId = `${id}-sugestoes`;
    const [draft, setDraft] = useState('');
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);

    // A busca espera a pausa na digitação, para não pedir a cada letra.
    useEffect(() => {
        const timer = setTimeout(() => setQuery(draft.trim()), DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [draft]);

    const results = useQuery({
        queryKey: [...FOODS_KEY, 'picker', query],
        queryFn: () => api.searchFoods({ name: query, size: 10, sort: 'relevance' }),
        enabled: query.length >= MIN_QUERY,
    });
    const groups = groupsOf(results.data?.items ?? []);
    const options = groups.flatMap((group) => group.foods);
    const expanded = open && draft.trim().length >= MIN_QUERY && query.length >= MIN_QUERY;

    const pick = (food: FoodSummary) => {
        onPick({ id: food.id ?? '', name: food.name ?? '', baseUnit: food.baseUnit ?? 'G' });
        setDraft('');
        setQuery('');
        setOpen(false);
        setActive(-1);
    };
    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!expanded || options.length === 0) {
                setOpen(true);
                return;
            }
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive((current) => (current + step + options.length) % options.length);
        } else if (event.key === 'Enter') {
            // Sem <form> próprio: o Enter não envia o formulário do plano.
            event.preventDefault();
            const food = options[active];
            if (expanded && food) pick(food);
        } else if (event.key === 'Escape') {
            // Com a lista aberta, o Esc só a fecha: sem isso, o navegador também apaga o campo de busca (type=search).
            if (expanded) event.preventDefault();
            setOpen(false);
            setActive(-1);
        }
    };
    const optionId = (index: number) => `${id}-opcao-${index}`;
    // A posição de cada opção na lista inteira, para as setas e o aria-activedescendant.
    const starts = groups.map((_, position) =>
        groups.slice(0, position).reduce((count, group) => count + group.foods.length, 0),
    );

    return (
        <div className="relative space-y-1">
            <label htmlFor={`${id}-campo`} className="block text-sm font-semibold">
                Alimento
            </label>
            <Input
                id={`${id}-campo`}
                type="search"
                role="combobox"
                // O nome acessível começa pelo rótulo visível (WCAG 2.5.3), e o resto diz qual refeição ou alimento.
                aria-label={`Alimento: ${label}`}
                aria-autocomplete="list"
                aria-expanded={expanded}
                aria-controls={listId}
                aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
                placeholder="Buscar alimento (ex.: arroz)"
                autoComplete="off"
                value={draft}
                onChange={(event) => {
                    setDraft(event.target.value);
                    setOpen(true);
                    setActive(-1);
                }}
                onKeyDown={onKeyDown}
                onBlur={() => setOpen(false)}
            />
            {expanded && results.isFetching ? <p role="status">Buscando…</p> : null}
            {expanded && results.isError ? <p role="alert">{messageOf(results.error)}</p> : null}
            {expanded && results.data && options.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum alimento encontrado.</p>
            ) : null}
            <div
                id={listId}
                role="listbox"
                aria-label="Sugestões"
                hidden={!expanded || options.length === 0}
                className="overflow-hidden rounded-md border border-border bg-card shadow-md"
            >
                {groups.map((group, groupIndex) => (
                    <div key={group.title} role="group" aria-label={group.title}>
                        <div
                            aria-hidden="true"
                            className="bg-background px-3 pt-2 pb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase"
                        >
                            {group.title}
                        </div>
                        {group.foods.map((food, foodIndex) => {
                            const position = (starts[groupIndex] ?? 0) + foodIndex;
                            const selected = position === active;
                            return (
                                <div
                                    key={food.id}
                                    id={optionId(position)}
                                    role="option"
                                    aria-selected={selected}
                                    // O mousedown não tira o foco do campo antes do clique escolher.
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => pick(food)}
                                    className={cn(
                                        'flex cursor-pointer items-center justify-between gap-3 border-t border-border px-3 py-2',
                                        selected && 'bg-accent text-accent-foreground',
                                    )}
                                >
                                    <span className="flex flex-col">
                                        <span className="font-semibold">{food.name}</span>
                                        <span className="text-sm text-muted-foreground">
                                            {food.kind === 'TACO' ? 'TACO' : 'Próprio'}
                                        </span>
                                    </span>
                                    <span className="text-sm whitespace-nowrap text-muted-foreground">
                                        {KCAL.format(food.energyKcal ?? 0)} kcal / 100{' '}
                                        {food.baseUnit === 'ML' ? 'ml' : 'g'}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </div>
    );
}

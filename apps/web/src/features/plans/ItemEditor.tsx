import { useId, useState, type ReactNode } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, NumberInput, Select } from '@/components/ui/field';
import { ExerciseMedia } from '@/features/exercises/ExerciseMedia';
import type { WorkoutPlanAlert } from '@/lib/trainingApi';

import { ExercisePicker } from './ExercisePicker';

/** Miniatura do GIF ou do ícone ao lado do nome do exercício na ficha (DEV-0209). */
const ITEM_MEDIA_SIZE = 48;
import { ITEM_COLUMNS, LIMITS, TECHNIQUES, regionLabel, type ItemForm } from './planForm';

/** Campos que ficam nos detalhes da linha: um erro neles abre os detalhes, para a pessoa ver o que corrigir. */
const DETAIL_KEYS = ['technique', 'note', 'alternatives', 'exerciseId'] as const;

/**
 * Um exercício da divisão numa linha compacta (DEV-0264): nome, séries, repetições, carga e descanso; a técnica, a
 * observação e as alternativas abrem em "Detalhes". Os alertas de restrição (DEV-0063) ficam sempre à vista.
 */
export function ItemEditor({
    item,
    path,
    errors,
    alerts,
    readOnly,
    first,
    last,
    canDuplicate,
    focusSets = false,
    onChange,
    onMove,
    onDuplicate,
    onRemove,
}: {
    item: ItemForm;
    /** Prefixo das chaves de erro da API, como `divisions[0].items[1]`. */
    path: string;
    errors: Record<string, string>;
    alerts: WorkoutPlanAlert[];
    readOnly: boolean;
    first: boolean;
    last: boolean;
    /** A divisão ainda cabe mais um exercício. */
    canDuplicate: boolean;
    /** Recém-adicionado pela busca: o foco vai para as séries. */
    focusSets?: boolean;
    onChange: (item: ItemForm) => void;
    onMove: (offset: -1 | 1) => void;
    onDuplicate: () => void;
    onRemove: () => void;
}) {
    const name = item.exercise.name;
    const detailsId = useId();
    const [open, setOpen] = useState(false);
    const detailError = DETAIL_KEYS.some((key) =>
        Object.keys(errors).some(
            (error) => error === `${path}.${key}` || error.startsWith(`${path}.${key}[`),
        ),
    );
    const expanded = open || detailError;
    const set = <K extends keyof ItemForm>(field: K, value: ItemForm[K]) =>
        onChange({ ...item, [field]: value });

    // A carga aceita fração (passos de 0,5 kg); séries, repetições e descanso são inteiros.
    const field = (
        key: 'sets' | 'repsMin' | 'repsMax' | 'loadKg' | 'restSeconds',
        label: string,
        unit?: string,
    ) => {
        const errorKey = `${path}.${key}`;
        return (
            <NumberInput
                aria-label={`${label} de ${name}`}
                decimal={key === 'loadKg'}
                unit={unit}
                autoFocus={key === 'sets' && focusSets}
                value={item[key]}
                disabled={readOnly}
                onValueChange={(value) => set(key, value)}
                aria-invalid={errors[errorKey] ? true : undefined}
                aria-describedby={errors[errorKey] ? `${errorKey}-erro` : undefined}
            />
        );
    };
    const errorOf = (key: string) =>
        errors[`${path}.${key}`] ? (
            <p id={`${path}.${key}-erro`} className="text-sm text-destructive">
                {errors[`${path}.${key}`]}
            </p>
        ) : null;

    return (
        <article aria-label={name} className="space-y-2 border-t border-border py-2">
            <div className={ITEM_COLUMNS}>
                <span className="flex items-center gap-2 font-semibold">
                    {item.exercise.media ? (
                        <ExerciseMedia exercise={item.exercise.media} size={ITEM_MEDIA_SIZE} />
                    ) : null}
                    {name}
                </span>
                {field('sets', 'Séries')}
                {field('repsMin', 'Repetições', 'reps')}
                {field('repsMax', 'Até (faixa)', 'reps')}
                {field('loadKg', 'Carga (kg)', 'kg')}
                {field('restSeconds', 'Descanso (s)', 's')}
                <div className="flex items-center gap-1 whitespace-nowrap">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-expanded={expanded}
                        aria-controls={detailsId}
                        onClick={() => setOpen(!expanded)}
                    >
                        Detalhes
                    </Button>
                    {!readOnly ? (
                        <>
                            <IconButton label="Subir" disabled={first} onClick={() => onMove(-1)}>
                                <path d="m18 15-6-6-6 6" />
                            </IconButton>
                            <IconButton label="Descer" disabled={last} onClick={() => onMove(1)}>
                                <path d="m6 9 6 6 6-6" />
                            </IconButton>
                            <IconButton label="Duplicar" disabled={!canDuplicate} onClick={onDuplicate}>
                                <rect x="8" y="8" width="13" height="13" rx="2" />
                                <path d="M4 16V5a1 1 0 0 1 1-1h11" />
                            </IconButton>
                            <IconButton label="Remover" danger onClick={onRemove}>
                                <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                            </IconButton>
                        </>
                    ) : null}
                </div>
            </div>
            {alerts.map((alert) => (
                // Alerta, não bloqueio (BR-11): o personal decide manter o exercício.
                <Alert key={`${alert.restrictionId}-${alert.exerciseId}`} tone="attention">
                    Atenção: {alert.alternative ? 'a alternativa' : 'o exercício'} envolve{' '}
                    {regionLabel(alert.region ?? '')}, região restrita do aluno — {alert.description}
                </Alert>
            ))}
            {errorOf('sets')}
            {errorOf('repsMin')}
            {errorOf('repsMax')}
            {errorOf('loadKg')}
            {errorOf('restSeconds')}
            <div id={detailsId} hidden={!expanded} className="space-y-2 rounded-md bg-accent/40 p-3 text-sm">
                {expanded ? (
                    <>
                        <div className="flex flex-wrap items-end gap-3">
                            <label className="space-y-1">
                                <span className="block">Técnica</span>
                                <Select
                                    aria-label={`Técnica de ${name}`}
                                    value={item.technique}
                                    disabled={readOnly}
                                    onChange={(event) =>
                                        set('technique', event.target.value as ItemForm['technique'])
                                    }
                                >
                                    <option value="">Nenhuma</option>
                                    {TECHNIQUES.map(([value, label]) => (
                                        <option key={value} value={value}>
                                            {label}
                                        </option>
                                    ))}
                                </Select>
                            </label>
                            <label className="block min-w-64 flex-1 space-y-1">
                                <span className="block">Observação</span>
                                <Input
                                    aria-label={`Observação de ${name}`}
                                    maxLength={LIMITS.maxNote}
                                    value={item.note}
                                    disabled={readOnly}
                                    onChange={(event) => set('note', event.target.value)}
                                />
                            </label>
                        </div>
                        {errorOf('technique')}
                        {errorOf('note')}
                        {errorOf('exerciseId')}
                        <div className="space-y-1">
                            <p>Alternativas{item.alternatives.length === 0 ? ': nenhuma' : ''}</p>
                            {errorOf('alternatives')}
                            <ul>
                                {item.alternatives.map((alternative, index) => (
                                    <li key={alternative.id} className="flex items-center gap-2">
                                        {alternative.name}
                                        {!readOnly ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                aria-label={`Remover a alternativa ${alternative.name}`}
                                                onClick={() =>
                                                    set(
                                                        'alternatives',
                                                        item.alternatives.filter(
                                                            (_, position) => position !== index,
                                                        ),
                                                    )
                                                }
                                            >
                                                Remover
                                            </Button>
                                        ) : null}
                                        {errorOf(`alternatives[${index}]`)}
                                    </li>
                                ))}
                            </ul>
                            {!readOnly && item.alternatives.length < LIMITS.maxAlternatives ? (
                                <ExercisePicker
                                    label={`Buscar alternativa para ${name}`}
                                    onPick={(picked) => {
                                        if (
                                            picked.id === item.exercise.id ||
                                            item.alternatives.some((a) => a.id === picked.id)
                                        )
                                            return;
                                        set('alternatives', [...item.alternatives, picked]);
                                    }}
                                />
                            ) : null}
                        </div>
                    </>
                ) : null}
            </div>
        </article>
    );
}

/** Botão só de ícone da linha, com o nome no `aria-label` e na dica. */
function IconButton({
    label,
    disabled = false,
    danger = false,
    onClick,
    children,
}: {
    label: string;
    disabled?: boolean;
    danger?: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={onClick}
            className={danger ? 'text-destructive' : undefined}
        >
            <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                {children}
            </svg>
        </Button>
    );
}

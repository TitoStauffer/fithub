import { Button } from '@/components/ui/button';
import type { WorkoutPlanAlert } from '@/lib/trainingApi';
import { Alert } from '@/components/ui/alert';
import { Input, NumberInput, Select } from '@/components/ui/field';

import { ExercisePicker } from './ExercisePicker';
import { LIMITS, TECHNIQUES, regionLabel, type ItemForm } from './planForm';

/** Um exercício da divisão: prescrição, alternativas, ordem e os alertas de restrição (DEV-0063). */
export function ItemEditor({
    item,
    path,
    errors,
    alerts,
    readOnly,
    first,
    last,
    onChange,
    onMove,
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
    onChange: (item: ItemForm) => void;
    onMove: (offset: -1 | 1) => void;
    onRemove: () => void;
}) {
    const name = item.exercise.name;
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
            <label className="space-y-1 text-sm">
                <span className="block">{label}</span>
                <NumberInput
                    aria-label={`${label} de ${name}`}
                    decimal={key === 'loadKg'}
                    unit={unit}
                    className="w-24"
                    value={item[key]}
                    disabled={readOnly}
                    onValueChange={(value) => set(key, value)}
                    aria-invalid={errors[errorKey] ? true : undefined}
                    aria-describedby={errors[errorKey] ? `${errorKey}-erro` : undefined}
                />
            </label>
        );
    };
    const errorOf = (key: string) =>
        errors[`${path}.${key}`] ? (
            <p id={`${path}.${key}-erro`} className="text-sm text-destructive">
                {errors[`${path}.${key}`]}
            </p>
        ) : null;

    return (
        <article aria-label={name} className="space-y-2 border-t border-border pt-3">
            <header className="flex flex-wrap items-center gap-2">
                <h6 className="font-medium">{name}</h6>
                {!readOnly ? (
                    <>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={first}
                            onClick={() => onMove(-1)}
                        >
                            Subir
                        </Button>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={last}
                            onClick={() => onMove(1)}
                        >
                            Descer
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
                            Remover
                        </Button>
                    </>
                ) : null}
            </header>
            {alerts.map((alert) => (
                // Alerta, não bloqueio (BR-11): o personal decide manter o exercício.
                <Alert key={`${alert.restrictionId}-${alert.exerciseId}`} tone="attention">
                    Atenção: {alert.alternative ? 'a alternativa' : 'o exercício'} envolve{' '}
                    {regionLabel(alert.region ?? '')}, região restrita do aluno — {alert.description}
                </Alert>
            ))}
            <div className="flex flex-wrap items-end gap-3">
                {field('sets', 'Séries')}
                {field('repsMin', 'Repetições', 'reps')}
                {field('repsMax', 'Até (faixa)', 'reps')}
                {field('loadKg', 'Carga (kg)', 'kg')}
                {field('restSeconds', 'Descanso (s)', 's')}
                <label className="space-y-1 text-sm">
                    <span className="block">Técnica</span>
                    <Select
                        aria-label={`Técnica de ${name}`}
                        value={item.technique}
                        disabled={readOnly}
                        onChange={(event) => set('technique', event.target.value as ItemForm['technique'])}
                    >
                        <option value="">Nenhuma</option>
                        {TECHNIQUES.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </label>
            </div>
            {errorOf('sets')}
            {errorOf('repsMin')}
            {errorOf('repsMax')}
            {errorOf('loadKg')}
            {errorOf('restSeconds')}
            {errorOf('exerciseId')}
            <label className="block space-y-1 text-sm">
                <span className="block">Observação</span>
                <Input
                    aria-label={`Observação de ${name}`}
                    className="w-full"
                    maxLength={LIMITS.maxNote}
                    value={item.note}
                    disabled={readOnly}
                    onChange={(event) => set('note', event.target.value)}
                />
            </label>
            {errorOf('note')}
            <div className="space-y-1 text-sm">
                <p>Alternativas{item.alternatives.length === 0 ? ': nenhuma' : ''}</p>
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
                                            item.alternatives.filter((_, position) => position !== index),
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
        </article>
    );
}

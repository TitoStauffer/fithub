import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { Input, NumberInput } from '@/components/ui/field';
import { messageOf } from '@/features/clients/messages';
import { useTrainingApi } from '@/features/exercises/useTrainingApi';
import { ApiProblemError } from '@/lib/api';
import { isSubscriptionExpired } from '@/features/subscription/subscription';
import { SubscriptionExpiredNotice } from '@/features/subscription/SubscriptionExpiredNotice';
import type { Exercise, TrainingProblemReason, WorkoutPlan, WorkoutPlanAlert } from '@/lib/trainingApi';

import { DivisionTabs } from './DivisionTabs';
import { ExercisePicker } from './ExercisePicker';
import { ItemEditor } from './ItemEditor';
import {
    ITEM_COLUMNS,
    LIMITS,
    copyOfDivision,
    copyOfItem,
    divisionsWithErrors,
    emptyForm,
    emptyItem,
    exerciseIdsOf,
    formOf,
    letterOf,
    panelId,
    tabId,
    toInput,
    validate,
    validateForPublishing,
    STATUS_LABELS,
    plansKey,
    type DivisionForm,
    type ItemForm,
    type PlanForm,
} from './planForm';

/**
 * O `reason` do 409 da edição concorrente (DEV-0345): só ele (ou o 409 sem `reason`, de servidor antigo) recarrega a
 * ficha. O outro 409, `PLAN_STATE_CONFLICT` (publicar a já publicada, editar a substituída), mostra o `detail`.
 */
const PLAN_EDIT_CONFLICT: TrainingProblemReason = 'PLAN_EDIT_CONFLICT';

function todayIso(now: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const planKey = (planId: string) => ['personal', 'plan', planId] as const;

/**
 * Editor da ficha do aluno vinculado (DEV-0063): `/app/clientes/:clientId/fichas/nova` ou `.../fichas/:planId`. Carrega a
 * ficha e os nomes dos exercícios antes de montar o formulário.
 */
export function PlanEditorPage({ now = new Date() }: { now?: Date }) {
    const { clientId = '', planId } = useParams();
    const api = useTrainingApi();
    // O aviso mora aqui: o editor é remontado quando a ficha muda de versão ou de estado, e o aviso tem de ficar.
    const [notice, setNotice] = useState<string>();
    const plan = useQuery({
        queryKey: planKey(planId ?? ''),
        queryFn: () => api.plan(planId ?? ''),
        enabled: Boolean(planId),
        retry: false,
    });
    const ids = plan.data ? exerciseIdsOf(plan.data) : [];
    const names = useQueries({
        queries: ids.map((id) => ({
            queryKey: ['personal', 'exercises', 'one', id],
            queryFn: () => api.exercise(id),
            staleTime: Infinity,
        })),
    });

    if (!planId) {
        return (
            <PlanEditor
                clientId={clientId}
                initial={emptyForm(todayIso(now))}
                notice={notice}
                onNotice={setNotice}
            />
        );
    }
    if (plan.isError) return <AccessEnded clientId={clientId} error={plan.error} />;
    if (plan.isPending || names.some((name) => name.isPending))
        return <p role="status">Carregando a ficha…</p>;

    const nameById = new Map<string, string>();
    const mediaById = new Map<string, Exercise>();
    names.forEach((name, index) => {
        const id = ids[index];
        if (id) nameById.set(id, name.data?.name ?? 'Exercício indisponível');
        if (id && name.data) mediaById.set(id, name.data);
    });
    // A chave troca a cada versão: recarregar depois de um conflito remonta o formulário com o que está salvo.
    return (
        <PlanEditor
            key={`${plan.data.id}-${plan.data.version}-${plan.data.status}`}
            clientId={clientId}
            plan={plan.data}
            initial={formOf(plan.data, nameById, mediaById)}
            notice={notice}
            onNotice={setNotice}
        />
    );
}

function AccessEnded({ clientId, error }: { clientId: string; error: unknown }) {
    const ended = error instanceof ApiProblemError && error.status === 404;
    return (
        <section className="space-y-3">
            <p role="alert">
                {ended
                    ? 'O acesso a esta ficha acabou: o vínculo foi encerrado ou a ficha não existe.'
                    : messageOf(error)}
            </p>
            <Link className="font-semibold underline" to={`/app/clientes/${clientId}`}>
                Voltar para o aluno
            </Link>
        </section>
    );
}

function PlanEditor({
    clientId,
    plan,
    initial,
    notice,
    onNotice: setNotice,
}: {
    clientId: string;
    plan?: WorkoutPlan;
    initial: PlanForm;
    notice: string | undefined;
    onNotice: (notice: string | undefined) => void;
}) {
    const api = useTrainingApi();
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const [form, setForm] = useState<PlanForm>(initial);
    const [current, setCurrent] = useState<WorkoutPlan | undefined>(plan);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [dirty, setDirty] = useState(false);
    const [confirmingPublish, setConfirmingPublish] = useState(false);
    const [accessEnded, setAccessEnded] = useState<unknown>();
    const [blocked, setBlocked] = useState<string>();
    // A aba aberta (DEV-0264) e o exercício recém-adicionado, que recebe o foco nas séries.
    const [selected, setSelected] = useState(0);
    const [added, setAdded] = useState<string>();
    const shown = Math.max(0, Math.min(selected, form.divisions.length - 1));
    const division = form.divisions[shown];
    const letter = letterOf(shown);
    const path = `divisions[${shown}]`;
    /**
     * Mostra os erros e, se a aba aberta não tem nenhum, abre a primeira divisão que tem. Fica antes do retorno
     * antecipado (`accessEnded`), porque o `onError` das mutações o chama de qualquer renderização.
     */
    const showErrors = (found: Record<string, string>) => {
        setErrors(found);
        const withErrors = divisionsWithErrors(found);
        const first = withErrors[0];
        if (first !== undefined && !withErrors.includes(shown)) setSelected(first);
    };

    const published = current?.status === 'PUBLISHED';
    const readOnly = current?.status === 'REPLACED';
    const alerts: WorkoutPlanAlert[] = current?.alerts ?? [];

    const handleError = async (error: unknown) => {
        // DEV-0102: sem assinatura válida, nada se cria, edita ou publica (BR-14).
        if (isSubscriptionExpired(error)) {
            setBlocked(error.message);
            return;
        }
        if (error instanceof ApiProblemError && error.status === 404) {
            setAccessEnded(error);
            return;
        }
        if (
            error instanceof ApiProblemError &&
            error.status === 409 &&
            (error.reason === null || error.reason === PLAN_EDIT_CONFLICT) &&
            current?.id
        ) {
            setNotice('A ficha mudou desde que você a abriu. Ela foi recarregada com o que está salvo.');
            await queryClient.invalidateQueries({ queryKey: planKey(current.id) });
            return;
        }
        if (error instanceof ApiProblemError && Object.keys(error.fieldErrors).length > 0) {
            showErrors(error.fieldErrors);
            return;
        }
        setNotice(messageOf(error));
    };

    const save = useMutation({
        mutationFn: () =>
            current?.id
                ? api.updatePlan(current.id, toInput(form, published ? current.version : undefined))
                : api.createPlan(clientId, toInput(form)),
        onSuccess: async (saved) => {
            setCurrent(saved);
            setDirty(false);
            setNotice(published ? `Ficha salva: versão ${saved.version} publicada.` : 'Ficha salva.');
            queryClient.setQueryData(planKey(saved.id ?? ''), saved);
            await queryClient.invalidateQueries({ queryKey: plansKey(clientId) });
            if (!current?.id)
                void navigate(`/app/clientes/${clientId}/fichas/${saved.id ?? ''}`, { replace: true });
        },
        onError: handleError,
    });

    const publish = useMutation({
        mutationFn: () => api.publishPlan(current?.id ?? ''),
        onSuccess: async (saved) => {
            setCurrent(saved);
            setConfirmingPublish(false);
            setNotice('Ficha publicada: o aluno já vê no app.');
            queryClient.setQueryData(planKey(saved.id ?? ''), saved);
            await queryClient.invalidateQueries({ queryKey: plansKey(clientId) });
        },
        onError: async (error) => {
            setConfirmingPublish(false);
            await handleError(error);
        },
    });

    if (accessEnded) return <AccessEnded clientId={clientId} error={accessEnded} />;

    // O foco nas séries do exercício novo vale uma vez só: qualquer outra mudança ou troca de aba o esquece, senão a
    // linha que monta de novo (ao voltar para a aba, ou outro exercício no mesmo lugar) roubaria o foco.
    const update = (next: PlanForm) => {
        setForm(next);
        setDirty(true);
        setAdded(undefined); // qualquer mudança esquece o foco
    };
    const select = (position: number) => {
        setAdded(undefined); // trocar de aba também
        setSelected(position);
    };
    const updateDivision = (position: number, division: DivisionForm) =>
        update({ ...form, divisions: form.divisions.map((d, i) => (i === position ? division : d)) });
    /**
     * Mudança de estrutura (mover, duplicar ou remover divisão ou exercício): os erros são por posição
     * (`divisions[1].items[0]…`) e passariam a apontar o lugar errado, então são esquecidos; o próximo salvar refaz.
     */
    const restructure = (next: PlanForm) => {
        update(next);
        setErrors({});
    };
    const restructureDivision = (position: number, division: DivisionForm) =>
        restructure({ ...form, divisions: form.divisions.map((d, i) => (i === position ? division : d)) });
    const updateItem = (position: number, index: number, item: ItemForm) => {
        const division = form.divisions[position];
        if (division)
            updateDivision(position, {
                ...division,
                items: division.items.map((it, i) => (i === index ? item : it)),
            });
    };
    const moveItem = (position: number, index: number, offset: -1 | 1) => {
        const division = form.divisions[position];
        if (!division) return;
        const swapped = [...division.items];
        const target = index + offset;
        const moved = swapped[index];
        const other = swapped[target];
        if (!moved || !other) return;
        swapped[index] = other;
        swapped[target] = moved;
        restructureDivision(position, { ...division, items: swapped });
    };
    const duplicateItem = (position: number, index: number) => {
        const division = form.divisions[position];
        const item = division?.items[index];
        if (!division || !item || division.items.length >= LIMITS.maxItems) return;
        const withCopy = [...division.items];
        withCopy.splice(index + 1, 0, copyOfItem(item));
        restructureDivision(position, { ...division, items: withCopy });
    };
    const duplicateDivision = (position: number) => {
        const division = form.divisions[position];
        if (!division || form.divisions.length >= LIMITS.maxDivisions) return;
        const withCopy = [...form.divisions];
        withCopy.splice(position + 1, 0, copyOfDivision(division));
        restructure({ ...form, divisions: withCopy });
        setSelected(position + 1);
    };
    const moveDivision = (position: number, offset: -1 | 1) => {
        const swapped = [...form.divisions];
        const moved = swapped[position];
        const other = swapped[position + offset];
        if (!moved || !other) return;
        swapped[position] = other;
        swapped[position + offset] = moved;
        restructure({ ...form, divisions: swapped });
        setSelected(position + offset);
    };
    const removeDivision = (position: number) => {
        restructure({ ...form, divisions: form.divisions.filter((_, i) => i !== position) });
        setSelected(Math.max(0, position - 1));
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (save.isPending || readOnly) return;
        setNotice(undefined);
        const found = validate(form);
        showErrors(found);
        if (Object.keys(found).length === 0) save.mutate();
    };

    const startPublishing = () => {
        const found = validateForPublishing(form);
        showErrors(found);
        if (Object.keys(found).length === 0) setConfirmingPublish(true);
    };

    const headerField = (key: 'name' | 'startsOn' | 'validityWeeks', label: string, type = 'text') => {
        const common = {
            className: 'block',
            value: form[key],
            disabled: readOnly,
            'aria-invalid': errors[key] ? true : undefined,
            'aria-describedby': errors[key] ? `${key}-erro` : undefined,
        };
        return (
            <label className="block space-y-1">
                <span className="text-sm font-medium">{label}</span>
                {type === 'number' ? (
                    // A validade em semanas é inteira (DEV-0260).
                    <NumberInput {...common} onValueChange={(value) => update({ ...form, [key]: value })} />
                ) : (
                    <Input
                        type={type}
                        {...common}
                        onChange={(event) => update({ ...form, [key]: event.target.value })}
                    />
                )}
            </label>
        );
    };
    const errorOf = (key: string) =>
        errors[key] ? (
            <p id={`${key}-erro`} className="text-sm text-destructive">
                {errors[key]}
            </p>
        ) : null;

    return (
        <section className="max-w-5xl space-y-4">
            <Link className="font-semibold underline" to={`/app/clientes/${clientId}`}>
                Voltar para o aluno
            </Link>
            <h3 className="text-2xl font-bold">
                {current
                    ? `Ficha: ${STATUS_LABELS[current.status ?? ''] ?? ''}, versão ${current.version}`
                    : 'Nova ficha'}
            </h3>
            {published ? (
                <p className="text-sm">
                    Esta ficha está publicada: salvar cria a versão {(current?.version ?? 0) + 1}, e os
                    treinos já registrados continuam na versão anterior.
                </p>
            ) : null}
            {readOnly ? (
                <p className="text-sm">Esta ficha foi substituída por outra e não muda mais.</p>
            ) : null}
            {blocked ? <SubscriptionExpiredNotice message={blocked} /> : null}
            {notice ? <p role="status">{notice}</p> : null}
            <form noValidate onSubmit={submit} className="space-y-4">
                <div className="flex flex-wrap gap-3">
                    {headerField('name', 'Nome da ficha')}
                    {headerField('startsOn', 'Início', 'date')}
                    {headerField('validityWeeks', 'Validade (semanas)', 'number')}
                </div>
                {errorOf('name')}
                {errorOf('startsOn')}
                {errorOf('validityWeeks')}
                {errorOf('divisions')}
                <DivisionTabs
                    form={form}
                    selected={shown}
                    withErrors={divisionsWithErrors(errors)}
                    readOnly={readOnly}
                    onSelect={select}
                    onAdd={() => {
                        update({ ...form, divisions: [...form.divisions, { name: '', items: [] }] });
                        setSelected(form.divisions.length);
                    }}
                />
                {division ? (
                    <div
                        role="tabpanel"
                        id={panelId(shown)}
                        aria-labelledby={tabId(shown)}
                        className="space-y-3 rounded-lg border border-border bg-card p-4"
                    >
                        <div className="flex flex-wrap items-center gap-2">
                            <Input
                                aria-label={`Nome da divisão ${letter}`}
                                placeholder="Ex.: Peito e tríceps"
                                className="w-auto flex-1"
                                maxLength={LIMITS.maxDivisionName}
                                value={division.name}
                                disabled={readOnly}
                                onChange={(event) =>
                                    updateDivision(shown, { ...division, name: event.target.value })
                                }
                            />
                            {!readOnly ? (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={form.divisions.length >= LIMITS.maxDivisions}
                                        onClick={() => duplicateDivision(shown)}
                                    >
                                        Duplicar treino {letter}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={shown === 0}
                                        onClick={() => moveDivision(shown, -1)}
                                    >
                                        Mover treino {letter} para antes
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={shown === form.divisions.length - 1}
                                        onClick={() => moveDivision(shown, 1)}
                                    >
                                        Mover treino {letter} para depois
                                    </Button>
                                    {form.divisions.length > 1 ? (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            className="text-destructive"
                                            onClick={() => removeDivision(shown)}
                                        >
                                            Remover treino {letter}
                                        </Button>
                                    ) : null}
                                </>
                            ) : null}
                        </div>
                        {errorOf(`${path}.name`)}
                        {errorOf(`${path}.items`)}
                        {division.items.length > 0 ? (
                            <div className="overflow-x-auto">
                                <div className="min-w-[52rem]">
                                    {/* Cabeçalho só visual: cada campo da linha tem o nome completo no aria-label. */}
                                    <div
                                        aria-hidden="true"
                                        className={`${ITEM_COLUMNS} pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase`}
                                    >
                                        <span>Exercício</span>
                                        <span>Séries</span>
                                        <span>Repetições</span>
                                        <span>Até</span>
                                        <span>Carga</span>
                                        <span>Descanso</span>
                                        <span />
                                    </div>
                                    {division.items.map((item, index) => (
                                        <ItemEditor
                                            key={`${item.exercise.id}-${index}`}
                                            item={item}
                                            path={`${path}.items[${index}]`}
                                            errors={errors}
                                            alerts={
                                                dirty
                                                    ? []
                                                    : alerts.filter(
                                                          (alert) =>
                                                              alert.divisionPosition === shown &&
                                                              alert.itemPosition === index,
                                                      )
                                            }
                                            readOnly={readOnly}
                                            first={index === 0}
                                            last={index === division.items.length - 1}
                                            canDuplicate={division.items.length < LIMITS.maxItems}
                                            focusSets={added === `${shown}-${index}`}
                                            onChange={(changed) => updateItem(shown, index, changed)}
                                            onMove={(offset) => moveItem(shown, index, offset)}
                                            onDuplicate={() => duplicateItem(shown, index)}
                                            onRemove={() =>
                                                restructureDivision(shown, {
                                                    ...division,
                                                    items: division.items.filter((_, i) => i !== index),
                                                })
                                            }
                                        />
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                Nenhum exercício no treino {letter}. Busque no catálogo para adicionar.
                            </p>
                        )}
                        {!readOnly && division.items.length < LIMITS.maxItems ? (
                            <ExercisePicker
                                label={`Buscar exercício para o treino ${letter}`}
                                onPick={(picked) => {
                                    updateDivision(shown, {
                                        ...division,
                                        items: [...division.items, emptyItem(picked)],
                                    });
                                    setAdded(`${shown}-${division.items.length}`);
                                }}
                            />
                        ) : null}
                    </div>
                ) : null}
                {!readOnly ? (
                    <div className="flex flex-wrap items-center gap-2">
                        <Button type="submit" disabled={save.isPending}>
                            {save.isPending ? 'Salvando…' : 'Salvar ficha'}
                        </Button>
                        {current?.status === 'DRAFT' && !confirmingPublish ? (
                            <Button
                                type="button"
                                variant="outline"
                                disabled={dirty}
                                onClick={startPublishing}
                            >
                                Publicar
                            </Button>
                        ) : null}
                        {current?.status === 'DRAFT' && dirty ? (
                            <span className="text-sm text-muted-foreground">Salve antes de publicar.</span>
                        ) : null}
                    </div>
                ) : null}
            </form>
            {confirmingPublish ? (
                <div role="group" aria-label="Confirmar publicação" className="space-y-2">
                    <p>
                        Publicar a ficha? O aluno passa a ver no app, e a ficha ativa anterior fica
                        substituída.
                    </p>
                    <Button type="button" disabled={publish.isPending} onClick={() => publish.mutate()}>
                        Confirmar publicação
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setConfirmingPublish(false)}>
                        Cancelar
                    </Button>
                </div>
            ) : null}
        </section>
    );
}

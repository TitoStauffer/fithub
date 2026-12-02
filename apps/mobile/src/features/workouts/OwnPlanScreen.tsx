import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiProblemError, type WorkoutPlan } from '../../lib/api';
import { messageOf } from '../profile/profileApi';
import { Alert, Button, type ColorRoles, Field, radius, Screen, space, Text, useStyles } from '../../ui';
import { BackButton } from '../../ui/Button';
import {
    emptyForm,
    fromPlan,
    letterOf,
    MAX_DIVISIONS,
    newItem,
    toInput,
    validate,
    validateForPublish,
    type ItemForm,
    type OwnPlanApi,
    type PlanForm,
} from './ownPlanForm';

function todayText(now: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
}

/** A ficha própria em edição: a mais nova ainda ativa (rascunho ou publicada); a substituída não volta. */
function current(plans: WorkoutPlan[]): WorkoutPlan | undefined {
    return plans.find((plan) => plan.status !== 'REPLACED');
}

/**
 * Minha ficha (DEV-0073, FR-52): o aluno monta a ficha própria com divisões e exercícios do catálogo, com séries,
 * repetições (ou faixa), carga e descanso. Sem técnica nem alternativas no app. Salvar grava o rascunho; "Publicar"
 * pede confirmação e exige exercício em cada divisão. Na ficha publicada, salvar cria a versão seguinte, e a tela avisa.
 * Com personal ativo (DEV-0256), a ficha que vale é a dele: a própria aparece só para consulta, sem editar nem publicar.
 */
export function OwnPlanScreen({
    api,
    now = new Date(),
    onDone,
}: {
    api: OwnPlanApi;
    now?: Date;
    onDone: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [plan, setPlan] = useState<WorkoutPlan | null>();
    const [locked, setLocked] = useState(false);
    const [form, setForm] = useState<PlanForm>();
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [message, setMessage] = useState<string>();
    const [notice, setNotice] = useState<string>();
    const [saving, setSaving] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [attempt, setAttempt] = useState(0);
    // O "hoje" do formulário novo é o da abertura da tela.
    const [today] = useState(() => todayText(now));

    useEffect(() => {
        let active = true;
        const load = async () => {
            // Sem os vínculos (client-service fora do ar), a tela abre editável e a API decide: com personal ativo, ela
            // responde 403 com a explicação (Code Review do PR #495).
            const [plans, followed] = await Promise.all([
                api.list(),
                api.followedByPersonal().catch(() => false),
            ]);
            const found = current(plans) ?? null;
            const ids = new Set(
                (found?.divisions ?? []).flatMap((division) =>
                    (division.items ?? []).map((item) => item.exerciseId ?? ''),
                ),
            );
            const names = new Map<string, string>();
            await Promise.all(
                [...ids].map(async (id) => {
                    const name = await api.exerciseName(id);
                    if (name) names.set(id, name);
                }),
            );
            return { found, names, followed };
        };
        load().then(
            ({ found, names, followed }) => {
                if (!active) return;
                setPlan(found);
                setLocked(followed);
                setForm(found ? fromPlan(found, names) : emptyForm(today));
            },
            (failure) => active && setMessage(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt, today]);

    if (!form) {
        return (
            <Screen>
                {message ? (
                    <>
                        <Alert>{message}</Alert>
                        <Button
                            onPress={() => {
                                setMessage(undefined);
                                setAttempt((value) => value + 1);
                            }}
                        >
                            Tentar de novo
                        </Button>
                    </>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando sua ficha…
                    </Text>
                )}
                <BackButton onPress={onDone} />
            </Screen>
        );
    }

    if (locked) {
        return <ReadOnlyPlan form={plan ? form : undefined} onDone={onDone} />;
    }

    const published = plan?.status === 'PUBLISHED';
    const change = (next: PlanForm) => {
        setForm(next);
        setNotice(undefined);
        setConfirming(false);
    };
    const changeItem = (d: number, i: number, patch: Partial<ItemForm>) =>
        change({
            ...form,
            divisions: form.divisions.map((division, dd) =>
                dd === d
                    ? {
                          ...division,
                          items: division.items.map((item, ii) => (ii === i ? { ...item, ...patch } : item)),
                      }
                    : division,
            ),
        });

    /** Grava o formulário; devolve a ficha gravada, ou nada se a validação ou a API recusou. */
    const save = async (): Promise<WorkoutPlan | undefined> => {
        const local = validate(form);
        setErrors(local);
        setMessage(undefined);
        if (Object.keys(local).length > 0) {
            setMessage('Confira os campos destacados.');
            return undefined;
        }
        setSaving(true);
        try {
            const body = toInput(form, published ? (plan?.version ?? null) : null);
            const saved = plan?.id ? await api.update(plan.id, body) : await api.create(body);
            setPlan(saved);
            return saved;
        } catch (failure) {
            // A regra é da API: o campo recusado aparece no item, e o digitado fica.
            if (failure instanceof ApiProblemError && Object.keys(failure.fieldErrors).length > 0) {
                setErrors(failure.fieldErrors);
                setMessage('Confira os campos destacados.');
            } else {
                setMessage(messageOf(failure));
            }
            return undefined;
        } finally {
            setSaving(false);
        }
    };

    const onSave = async () => {
        const saved = await save();
        if (saved) {
            setNotice(
                saved.status === 'PUBLISHED'
                    ? `Ficha salva: versão ${saved.version ?? ''} publicada.`
                    : 'Rascunho salvo. Publique para treinar com ela.',
            );
        }
    };

    const askPublish = () => {
        const blocking = { ...validate(form), ...validateForPublish(form) };
        setErrors(blocking);
        if (Object.keys(blocking).length > 0) {
            setMessage(
                'Para publicar, cada treino precisa de ao menos um exercício e os campos têm de estar certos.',
            );
            return;
        }
        setMessage(undefined);
        setConfirming(true);
    };

    const publish = async () => {
        setConfirming(false);
        const saved = await save();
        if (!saved?.id) return;
        setSaving(true);
        try {
            setPlan(await api.publish(saved.id));
            setNotice('Ficha publicada: ela já aparece no Treino de hoje.');
        } catch (failure) {
            if (failure instanceof ApiProblemError && Object.keys(failure.fieldErrors).length > 0) {
                setErrors(failure.fieldErrors);
            }
            setMessage(messageOf(failure));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Screen title="Minha ficha">
            {published ? (
                <Text accessibilityRole="alert" color="accentText">
                    Esta ficha está publicada: salvar gera a versão {(plan?.version ?? 0) + 1}, e os próximos
                    treinos usam a nova.
                </Text>
            ) : null}
            {message ? <Alert>{message}</Alert> : null}
            {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
            <Field
                label="Nome da ficha"
                value={form.name}
                onChangeText={(name) => change({ ...form, name })}
                error={errors.name}
            />
            <Field
                label="Início (dd/mm/aaaa)"
                value={form.startsOn}
                onChangeText={(startsOn) => change({ ...form, startsOn })}
                error={errors.startsOn}
            />
            <Field
                label="Validade (semanas)"
                value={form.validityWeeks}
                onChangeText={(validityWeeks) => change({ ...form, validityWeeks })}
                keyboardType="number-pad"
                error={errors.validityWeeks}
            />
            {errors.divisions ? <Alert>{errors.divisions}</Alert> : null}
            {form.divisions.map((division, d) => (
                <DivisionEditor
                    key={d}
                    api={api}
                    position={d}
                    name={division.name}
                    items={division.items}
                    errors={errors}
                    canRemove={form.divisions.length > 1}
                    onName={(name) =>
                        change({
                            ...form,
                            divisions: form.divisions.map((each, dd) =>
                                dd === d ? { ...each, name } : each,
                            ),
                        })
                    }
                    onAdd={(exercise) =>
                        change({
                            ...form,
                            divisions: form.divisions.map((each, dd) =>
                                dd === d ? { ...each, items: [...each.items, newItem(exercise)] } : each,
                            ),
                        })
                    }
                    onItem={(i, patch) => changeItem(d, i, patch)}
                    onRemoveItem={(i) =>
                        change({
                            ...form,
                            divisions: form.divisions.map((each, dd) =>
                                dd === d ? { ...each, items: each.items.filter((_, ii) => ii !== i) } : each,
                            ),
                        })
                    }
                    onRemove={() =>
                        change({ ...form, divisions: form.divisions.filter((_, dd) => dd !== d) })
                    }
                />
            ))}
            {form.divisions.length < MAX_DIVISIONS ? (
                <Button
                    onPress={() =>
                        change({ ...form, divisions: [...form.divisions, { name: '', items: [] }] })
                    }
                >
                    {`Adicionar treino ${letterOf(form.divisions.length)}`}
                </Button>
            ) : null}
            <Button disabled={saving} onPress={() => void onSave()}>
                {saving ? 'Salvando…' : 'Salvar ficha'}
            </Button>
            {published ? null : confirming ? (
                <View style={styles.confirm} accessibilityLabel="Confirmar publicação">
                    <Text>Publicar a ficha? Ela passa a aparecer no Treino de hoje.</Text>
                    <Button variant="primary" disabled={saving} onPress={() => void publish()}>
                        Confirmar publicação
                    </Button>
                    <Button variant="quiet" onPress={() => setConfirming(false)}>
                        Cancelar
                    </Button>
                </View>
            ) : (
                <Button variant="primary" disabled={saving} onPress={askPublish}>
                    Publicar
                </Button>
            )}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

function DivisionEditor({
    api,
    position,
    name,
    items,
    errors,
    canRemove,
    onName,
    onAdd,
    onItem,
    onRemoveItem,
    onRemove,
}: {
    api: OwnPlanApi;
    position: number;
    name: string;
    items: ItemForm[];
    errors: Record<string, string>;
    canRemove: boolean;
    onName: (name: string) => void;
    onAdd: (exercise: { id?: string; name?: string }) => void;
    onItem: (index: number, patch: Partial<ItemForm>) => void;
    onRemoveItem: (index: number) => void;
    onRemove: () => void;
}) {
    const styles = useStyles(makeStyles);
    const letter = letterOf(position);
    const path = `divisions[${position}]`;
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<{ id?: string; name?: string }[]>([]);
    const [searchError, setSearchError] = useState<string>();

    const search = async () => {
        setSearchError(undefined);
        try {
            setFound(await api.searchExercises(query.trim()));
        } catch (failure) {
            setSearchError(messageOf(failure));
        }
    };

    return (
        <View style={styles.card} accessibilityLabel={`Treino ${letter}`}>
            <Text variant="bodyStrong">Treino {letter}</Text>
            <Field
                label={`Nome do treino ${letter}`}
                value={name}
                onChangeText={onName}
                error={errors[`${path}.name`]}
            />
            {errors[`${path}.items`] ? <Alert>{errors[`${path}.items`]}</Alert> : null}
            {items.map((item, i) => {
                const itemPath = `${path}.items[${i}]`;
                const label = `${item.exerciseName} (treino ${letter})`;
                return (
                    <View key={`${item.exerciseId}-${i}`} style={styles.item}>
                        <Text variant="bodyStrong">{item.exerciseName}</Text>
                        {errors[`${itemPath}.exerciseId`] ? (
                            <Alert>{errors[`${itemPath}.exerciseId`]}</Alert>
                        ) : null}
                        <Field
                            label={`Séries de ${label}`}
                            value={item.sets}
                            onChangeText={(sets) => onItem(i, { sets })}
                            keyboardType="number-pad"
                            error={errors[`${itemPath}.sets`]}
                        />
                        <Field
                            label={`Repetições de ${label}`}
                            value={item.repsMin}
                            onChangeText={(repsMin) => onItem(i, { repsMin })}
                            keyboardType="number-pad"
                            error={errors[`${itemPath}.repsMin`]}
                        />
                        <Field
                            label={`Até (faixa, opcional) de ${label}`}
                            value={item.repsMax}
                            onChangeText={(repsMax) => onItem(i, { repsMax })}
                            keyboardType="number-pad"
                            error={errors[`${itemPath}.repsMax`]}
                        />
                        <Field
                            label={`Carga (kg, opcional) de ${label}`}
                            value={item.loadKg}
                            onChangeText={(loadKg) => onItem(i, { loadKg })}
                            keyboardType="decimal-pad"
                            error={errors[`${itemPath}.loadKg`]}
                        />
                        <Field
                            label={`Descanso (s, opcional) de ${label}`}
                            value={item.restSeconds}
                            onChangeText={(restSeconds) => onItem(i, { restSeconds })}
                            keyboardType="number-pad"
                            error={errors[`${itemPath}.restSeconds`]}
                        />
                        <Button variant="quiet" onPress={() => onRemoveItem(i)}>{`Remover ${label}`}</Button>
                    </View>
                );
            })}
            <Field label={`Buscar exercício para o treino ${letter}`} value={query} onChangeText={setQuery} />
            {searchError ? <Alert>{searchError}</Alert> : null}
            <Button disabled={query.trim().length < 2} onPress={() => void search()}>
                {`Buscar para o treino ${letter}`}
            </Button>
            {found.map((option) => (
                <Button
                    key={option.id}
                    onPress={() => {
                        onAdd(option);
                        setFound([]);
                        setQuery('');
                    }}
                >
                    {`Adicionar ${option.name ?? ''} ao treino ${letter}`}
                </Button>
            ))}
            {canRemove ? (
                <Button variant="destructive" onPress={onRemove}>{`Remover treino ${letter}`}</Button>
            ) : null}
        </View>
    );
}

/** A prescrição de um exercício em uma linha: séries, repetições (ou faixa), carga e descanso, o que tiver. */
function prescription(item: ItemForm): string {
    const reps =
        item.repsMax && item.repsMax !== item.repsMin ? `${item.repsMin}–${item.repsMax}` : item.repsMin;
    const parts = [`${item.sets} × ${reps}`];
    if (item.loadKg) parts.push(`${item.loadKg} kg`);
    if (item.restSeconds) parts.push(`descanso de ${item.restSeconds} s`);
    return parts.join(', ');
}

/**
 * "Minha ficha" com personal ativo (DEV-0256): só consulta, com o aviso de que a ficha do personal é a que vale e de que
 * a edição volta quando o vínculo terminar.
 */
function ReadOnlyPlan({ form, onDone }: { form: PlanForm | undefined; onDone: () => void }) {
    return (
        <Screen title="Minha ficha">
            <Text accessibilityRole="alert" color="accentText">
                Com personal ativo, a ficha que vale é a dele. A sua fica aqui para consulta e volta a ser
                editável quando o vínculo terminar.
            </Text>
            {form ? (
                <>
                    <Text variant="subtitle">{form.name}</Text>
                    {form.divisions.map((division, d) => (
                        <View key={d}>
                            <Text variant="bodyStrong">
                                {division.name
                                    ? `Treino ${letterOf(d)} — ${division.name}`
                                    : `Treino ${letterOf(d)}`}
                            </Text>
                            {division.items.map((item, i) => (
                                <Text key={i}>{`${item.exerciseName}: ${prescription(item)}`}</Text>
                            ))}
                        </View>
                    ))}
                </>
            ) : (
                <Text color="textSecondary">Você não tem ficha própria.</Text>
            )}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], gap: space[2] },
        item: { gap: space[1], paddingVertical: space[1] },
        confirm: { gap: space[2] },
    });

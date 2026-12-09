import Check from 'lucide-react-native/icons/check';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import type { ClientExercise, RecordedSet, SessionItem, SessionView } from '../../lib/api';
import { messageOf } from '../profile/profileApi';
import {
    Alert,
    Button,
    Card,
    Choices,
    type ColorRoles,
    Field,
    iconSize,
    radius,
    Screen,
    space,
    Text,
    useColors,
    useStyles,
} from '../../ui';
import { BackButton } from '../../ui/Button';
import { borderWidth, minTouchTarget, pressedOpacity } from '../../ui/theme';
import { ExerciseMedia, videoUrl } from './ExerciseMedia';
import { RestBar, useRestTimer } from './RestBar';
import {
    EXERCISE_STATE_LABELS,
    exerciseDetail,
    exerciseState,
    FEELING_LABELS,
    loadText,
    nudgeLoad,
    nudgeReps,
    parseLoad,
    parseReps,
    prefill,
    type SetDraft,
} from './sessionForm';
import { newSessionId, setsAndReps, TECHNIQUE_LABELS, type SessionApi } from './workoutsApi';

/**
 * Registro do treino (DEV-0071, FR-48, FR-49), pensado para a academia na DEV-0198: um exercício por vez, com o
 * progresso, o prescrito e o vídeo; cada série vem preenchida (último treino ou prescrito) e o ✓ grava com um toque.
 * Tocar na série abre o ajuste rápido de carga e repetições. Ao concluir a série, começa o descanso prescrito, na barra
 * embaixo. O id da série é gerado no aparelho, então o toque duplo e o reenvio não duplicam. Trocar pela alternativa
 * muda o exercício das próximas séries do item. Sem conexão, a tela avisa e mantém o que foi digitado (PRD §14).
 */
export function WorkoutSessionScreen({
    api,
    sessionId,
    newId = newSessionId,
    openUrl = (url) => Linking.openURL(url),
    clock,
    onRestEnd,
    onFinished,
    onBack,
}: {
    api: SessionApi;
    sessionId: string;
    newId?: () => string;
    openUrl?: (url: string) => Promise<unknown>;
    /** Relógio e fim do descanso injetáveis nos testes. */
    clock?: () => number;
    onRestEnd?: () => void;
    onFinished: () => void;
    onBack: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [session, setSession] = useState<SessionView>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    // Exercício escolhido por item (o do item ou uma alternativa), digitado por série e id de cada série nova.
    const [chosen, setChosen] = useState<Record<number, string>>({});
    const [drafts, setDrafts] = useState<Record<string, SetDraft>>({});
    // O id da série nova nasce no primeiro toque e vale para os reenvios: ref, para o toque duplo já ver o mesmo id.
    const newIds = useRef<Record<string, string>>({});
    const [busy, setBusy] = useState<string>();
    const [comment, setComment] = useState('');
    const [feeling, setFeeling] = useState<string>();
    // O exercício na tela (índice na lista) e a série com o ajuste aberto.
    const [index, setIndex] = useState<number>();
    const [editing, setEditing] = useState<string>();
    const rest = useRestTimer({ clock, onEnd: onRestEnd });

    useEffect(() => {
        let active = true;
        api.view(sessionId).then(
            (found) => {
                if (!active) return;
                setSession(found);
                setComment(found.comment ?? '');
                setFeeling(found.feeling == null ? undefined : String(found.feeling));
                // Abre no primeiro exercício com série por fazer; com tudo feito, no último.
                const items = found.items ?? [];
                const pending = items.findIndex((item) => (item.recorded?.length ?? 0) < (item.sets ?? 0));
                setIndex((current) => current ?? (pending >= 0 ? pending : Math.max(items.length - 1, 0)));
            },
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, sessionId, attempt]);

    if (!session) {
        return (
            <Screen>
                {error ? (
                    <>
                        <Alert>{error}</Alert>
                        <Button
                            onPress={() => {
                                setError(undefined);
                                setAttempt((current) => current + 1);
                            }}
                        >
                            Tentar de novo
                        </Button>
                    </>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando o treino…
                    </Text>
                )}
                <BackButton onPress={onBack} />
            </Screen>
        );
    }

    const correctable = session.correctable !== false;
    const items = session.items ?? [];
    const currentIndex = Math.min(index ?? 0, Math.max(items.length - 1, 0));
    const item = items[currentIndex];
    const last = currentIndex === items.length - 1;

    const replaceSet = (position: number, saved: RecordedSet | undefined, removedId?: string) => {
        setSession((current) =>
            current
                ? {
                      ...current,
                      items: current.items?.map((each) => {
                          if (each.position !== position) return each;
                          const others = (each.recorded ?? []).filter(
                              (set) => set.id !== (saved?.id ?? removedId),
                          );
                          const recorded = saved ? [...others, saved] : others;
                          return {
                              ...each,
                              recorded: recorded.sort((a, b) => (a.setNumber ?? 0) - (b.setNumber ?? 0)),
                          };
                      }),
                  }
                : current,
        );
    };

    /**
     * Grava a série. {@code doneWith} é o exercício feito: na série nova, o escolhido agora; na correção, o que a
     * série gravou, para corrigir carga e repetições não trocar o exercício sem o aluno pedir.
     */
    const confirm = async (
        target: SessionItem,
        setNumber: number,
        draft: SetDraft,
        setId: string,
        key: string,
        doneWith: string | undefined,
        isNew: boolean,
    ) => {
        const loadKg = parseLoad(draft.load);
        const reps = parseReps(draft.reps);
        if (loadKg === undefined || reps === undefined) {
            setError('Informe a carga (em kg) e as repetições da série.');
            return;
        }
        const position = target.position ?? 0;
        setBusy(key);
        setError(undefined);
        try {
            const saved = await api.record(sessionId, setId, {
                itemPosition: position,
                setNumber,
                loadKg,
                reps,
                exerciseId: doneWith && doneWith !== target.exercise?.id ? doneWith : null,
            });
            replaceSet(position, saved);
            // Gravada, a série mostra o que está no servidor: o rascunho sai e o ajuste fecha.
            setDrafts((all) => {
                const restDrafts = { ...all };
                delete restDrafts[key];
                return restDrafts;
            });
            setEditing((current) => (current === key ? undefined : current));
            // Só a série concluída agora começa o descanso; corrigir uma série feita não.
            if (isNew && target.restSeconds) rest.start(target.restSeconds);
        } catch (failure) {
            // Sem conexão: o valor digitado fica, e o reenvio usa o mesmo id.
            setError(messageOf(failure));
        } finally {
            setBusy(undefined);
        }
    };

    const remove = async (target: SessionItem, set: RecordedSet, key: string) => {
        setBusy(key);
        setError(undefined);
        try {
            await api.remove(sessionId, set.id ?? '');
            replaceSet(target.position ?? 0, undefined, set.id);
            setEditing(undefined);
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            setBusy(undefined);
        }
    };

    const finish = async () => {
        setBusy('finish');
        setError(undefined);
        try {
            const newComment = comment.trim() === '' ? null : comment.trim();
            const newFeeling = feeling ? Number(feeling) : null;
            // Envia sempre que mudou do que veio, inclusive quando o aluno apaga o comentário ou a sensação.
            if (newComment !== (session.comment ?? null) || newFeeling !== (session.feeling ?? null)) {
                await api.feedback(sessionId, {
                    comment: newComment,
                    feeling: newFeeling,
                });
            }
            if (!session.finishedAt) await api.finish(sessionId);
            onFinished();
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            setBusy(undefined);
        }
    };

    const goTo = (next: number) => {
        setEditing(undefined);
        setIndex(next);
    };

    return (
        <View style={styles.page}>
            <Screen
                title={
                    session.divisionName
                        ? `Treino ${session.divisionLetter ?? ''} — ${session.divisionName}`
                        : `Treino ${session.divisionLetter ?? ''}`
                }
            >
                {correctable ? null : (
                    <Text accessibilityRole="alert" color="accentText">
                        Este treino é de outro dia: já não dá para registrar nem corrigir as séries.
                    </Text>
                )}
                {error ? <Alert>{error}</Alert> : null}
                {items.length > 1 ? (
                    <ExerciseOverview items={items} currentIndex={currentIndex} onSelect={goTo} />
                ) : null}
                {item ? (
                    <ExerciseCard
                        key={item.position}
                        item={item}
                        progress={`Exercício ${currentIndex + 1} de ${items.length}`}
                        exerciseId={chosen[item.position ?? 0] ?? item.exercise?.id}
                        correctable={correctable}
                        drafts={drafts}
                        editing={editing}
                        busy={busy}
                        openUrl={(url) =>
                            // Sem app para abrir o link, o aparelho recusa: a tela avisa em vez de ficar parada.
                            openUrl(url).catch(() => setError('Não deu para abrir o vídeo neste aparelho.'))
                        }
                        onChoose={(exerciseId) =>
                            setChosen((all) => ({ ...all, [item.position ?? 0]: exerciseId }))
                        }
                        onEdit={(key) => setEditing((current) => (current === key ? undefined : key))}
                        onDraft={(key, draft) => setDrafts((all) => ({ ...all, [key]: draft }))}
                        onConfirm={(setNumber, draft, recorded, key, doneWith) => {
                            newIds.current[key] ??= newId();
                            const id = recorded?.id ?? newIds.current[key];
                            void confirm(item, setNumber, draft, id, key, doneWith, !recorded);
                        }}
                        onRemove={(recorded, key) => void remove(item, recorded, key)}
                    />
                ) : null}
                {items.length > 1 ? (
                    <View style={styles.paging}>
                        {currentIndex > 0 ? (
                            <View style={styles.pagingButton}>
                                <Button variant="quiet" onPress={() => goTo(currentIndex - 1)}>
                                    Exercício anterior
                                </Button>
                            </View>
                        ) : null}
                        {last ? null : (
                            <View style={styles.pagingButton}>
                                <Button onPress={() => goTo(currentIndex + 1)}>Próximo exercício</Button>
                            </View>
                        )}
                    </View>
                ) : null}
                {correctable && last ? (
                    <>
                        <Field
                            label="Comentário do treino"
                            value={comment}
                            onChangeText={setComment}
                            multiline
                            maxLength={500}
                        />
                        <Choices
                            label="Como foi o treino?"
                            options={Object.entries(FEELING_LABELS).map(([value, text]) => ({
                                value,
                                label: text,
                            }))}
                            selected={feeling ? [feeling] : []}
                            onToggle={(value) =>
                                setFeeling((currentValue) => (currentValue === value ? undefined : value))
                            }
                        />
                        <Button variant="primary" disabled={busy === 'finish'} onPress={() => void finish()}>
                            {busy === 'finish'
                                ? 'Finalizando…'
                                : session.finishedAt
                                  ? 'Salvar e voltar'
                                  : 'Finalizar treino'}
                        </Button>
                    </>
                ) : null}
                <BackButton onPress={onBack} />
            </Screen>
            {rest.running ? (
                <RestBar
                    remainingSeconds={rest.remainingSeconds}
                    onAddExtra={rest.addExtra}
                    onSkip={rest.skip}
                />
            ) : null}
        </View>
    );
}

function ExerciseCard({
    item,
    progress,
    exerciseId,
    correctable,
    drafts,
    editing,
    busy,
    openUrl,
    onChoose,
    onEdit,
    onDraft,
    onConfirm,
    onRemove,
}: {
    item: SessionItem;
    progress: string;
    exerciseId: string | undefined;
    correctable: boolean;
    drafts: Record<string, SetDraft>;
    editing: string | undefined;
    busy: string | undefined;
    openUrl: (url: string) => Promise<unknown>;
    onChoose: (exerciseId: string) => void;
    onEdit: (key: string) => void;
    onDraft: (key: string, draft: SetDraft) => void;
    onConfirm: (
        setNumber: number,
        draft: SetDraft,
        recorded: RecordedSet | undefined,
        key: string,
        doneWith: string | undefined,
    ) => void;
    onRemove: (recorded: RecordedSet, key: string) => void;
}) {
    const styles = useStyles(makeStyles);
    const position = item.position ?? 0;
    const exercises = [item.exercise, ...(item.alternatives ?? [])].filter((each): each is ClientExercise =>
        Boolean(each),
    );
    const current = exercises.find((each) => each.id === exerciseId);
    const options = exercises.filter((each) => each.id !== exerciseId);
    const prescribed = [
        setsAndReps(item),
        item.loadKg != null ? `${loadText(item.loadKg)} kg` : null,
        item.restSeconds ? `descanso ${item.restSeconds} s` : null,
        item.technique ? TECHNIQUE_LABELS[item.technique] : null,
    ].filter(Boolean);
    // Mídia do exercício em tela: a da alternativa escolhida. O GIF aparece aqui; o link do personal abre fora.
    const video = videoUrl(current?.mediaUrl);

    return (
        <View style={styles.exercise} accessibilityLabel={current?.name ?? 'Exercício'}>
            <Text variant="caption" color="textSecondary">
                {progress}
            </Text>
            <Text variant="title" accessibilityRole="header">
                {current?.name}
            </Text>
            <View style={styles.media}>
                <ExerciseMedia exercise={current} />
            </View>
            <Text color="textSecondary">Prescrito: {prescribed.join(' · ')}</Text>
            {item.note ? <Text color="textSecondary">{item.note}</Text> : null}
            {video ? (
                <Button variant="quiet" onPress={() => void openUrl(video)}>
                    Ver vídeo
                </Button>
            ) : null}
            {correctable
                ? options.map((option) => (
                      <Button key={option.id} variant="quiet" onPress={() => onChoose(option.id ?? '')}>
                          {option.id === item.exercise?.id
                              ? `Voltar para ${option.name ?? ''}`
                              : `Trocar por ${option.name ?? ''}`}
                      </Button>
                  ))
                : null}
            <Card style={styles.sets}>
                {Array.from({ length: item.sets ?? 0 }, (_, setIndex) => setIndex + 1).map((setNumber) => {
                    const key = `${position}-${setNumber}`;
                    const recorded = item.recorded?.find((each) => each.setNumber === setNumber);
                    const draft =
                        drafts[key] ??
                        (recorded
                            ? { load: loadText(recorded.loadKg), reps: String(recorded.reps ?? 0) }
                            : prefill(item, setNumber, exerciseId));
                    // A série registrada mostra e corrige o exercício que gravou, não o escolhido agora.
                    const setExerciseId = recorded ? (recorded.exerciseId ?? item.exercise?.id) : exerciseId;
                    const setName = exercises.find((each) => each.id === setExerciseId)?.name;
                    const label = `${setName ?? current?.name ?? ''}, série ${setNumber}`;
                    // A da vez é a primeira sem registro: o ✓ dela vai no destaque.
                    const next =
                        !recorded &&
                        Array.from({ length: setNumber - 1 }, (_, earlier) => earlier + 1).every((earlier) =>
                            item.recorded?.some((each) => each.setNumber === earlier),
                        );
                    return (
                        <SetRow
                            key={key}
                            setNumber={setNumber}
                            label={label}
                            draft={draft}
                            recorded={recorded}
                            next={next}
                            divider={setNumber > 1}
                            open={editing === key}
                            correctable={correctable}
                            busy={busy === key}
                            onToggle={() => onEdit(key)}
                            onDraft={(change) => onDraft(key, { ...draft, ...change })}
                            onConfirm={() => onConfirm(setNumber, draft, recorded, key, setExerciseId)}
                            onRemove={() => recorded && onRemove(recorded, key)}
                        />
                    );
                })}
            </Card>
        </View>
    );
}

/** Desenho que o leitor de tela pula; o rótulo do item já diz o estado. */
const decorative = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Os exercícios da sessão com o estado de cada um (DEV-0252), na tela aprovada: o feito com o check e o nome riscado
 * e esmaecido, o da vez no cartão com borda no destaque e o a fazer com o círculo vazio, sempre com a etiqueta escrita.
 * O leitor de tela anuncia, por exemplo, "Remada curvada, agora, série 2 de 4"; tocar leva ao exercício.
 */
function ExerciseOverview({
    items,
    currentIndex,
    onSelect,
}: {
    items: SessionItem[];
    currentIndex: number;
    onSelect: (index: number) => void;
}) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const states = items.map((each, index) => exerciseState(each, index === currentIndex));
    const done = states.filter((state) => state === 'done').length;
    return (
        <View style={styles.overview}>
            <Text variant="secondary" color="textSecondary">
                {done} de {items.length} exercícios feitos
            </Text>
            {items.map((each, index) => {
                const state = states[index] ?? 'todo';
                const name = each.exercise?.name ?? 'Exercício';
                const detail = exerciseDetail(each, state);
                const label = EXERCISE_STATE_LABELS[state];
                return (
                    <Pressable
                        key={each.position ?? index}
                        accessibilityRole="button"
                        accessibilityLabel={`${name}, ${label.toLocaleLowerCase('pt-BR')}, ${detail}`}
                        accessibilityState={{ selected: index === currentIndex }}
                        onPress={() => onSelect(index)}
                        style={({ pressed }) => [
                            styles.overviewItem,
                            state === 'current' ? styles.overviewCurrent : null,
                            state === 'done' ? styles.overviewDone : null,
                            pressed ? styles.pressed : null,
                        ]}
                    >
                        <View
                            testID={`exercise-mark-${state}`}
                            style={[
                                styles.mark,
                                state === 'done'
                                    ? styles.checkDone
                                    : state === 'current'
                                      ? styles.markCurrent
                                      : styles.checkLater,
                            ]}
                            {...decorative}
                        >
                            {state === 'done' ? (
                                <Check size={iconSize.small} color={colors.onAccent} />
                            ) : null}
                        </View>
                        <View style={styles.overviewText}>
                            <Text
                                variant="bodyStrong"
                                color={state === 'done' ? 'textSecondary' : 'text'}
                                style={state === 'done' ? styles.struck : null}
                            >
                                {name}
                            </Text>
                            <Text variant="secondary" color="textSecondary">
                                {detail}
                            </Text>
                        </View>
                        <View style={[styles.tag, styles[`tag_${state}`]]}>
                            <Text
                                variant="secondary"
                                color={
                                    state === 'current'
                                        ? 'onAccent'
                                        : state === 'done'
                                          ? 'text'
                                          : 'textSecondary'
                                }
                            >
                                {label}
                            </Text>
                        </View>
                    </Pressable>
                );
            })}
        </View>
    );
}

function SetRow({
    setNumber,
    label,
    draft,
    recorded,
    next,
    divider,
    open,
    correctable,
    busy,
    onToggle,
    onDraft,
    onConfirm,
    onRemove,
}: {
    setNumber: number;
    label: string;
    draft: SetDraft;
    recorded: RecordedSet | undefined;
    next: boolean;
    divider: boolean;
    open: boolean;
    correctable: boolean;
    busy: boolean;
    onToggle: () => void;
    onDraft: (change: Partial<SetDraft>) => void;
    onConfirm: () => void;
    onRemove: () => void;
}) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const summary = `${draft.load} kg × ${draft.reps}`;
    return (
        <View style={[styles.set, divider ? styles.setDivider : null]}>
            <View style={styles.setLine}>
                <Text variant="secondary" color="textSecondary" style={styles.setNumber}>
                    {setNumber}
                </Text>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Ajustar ${label}: ${draft.load} kg, ${draft.reps} repetições${
                        recorded ? ', registrada' : ''
                    }`}
                    accessibilityState={{ expanded: open }}
                    disabled={!correctable}
                    onPress={onToggle}
                    style={({ pressed }) => [styles.summary, pressed ? styles.pressed : null]}
                >
                    <Text
                        variant={next ? 'bodyStrong' : 'body'}
                        color={recorded || next ? 'text' : 'textSecondary'}
                        tabular
                    >
                        {summary}
                    </Text>
                </Pressable>
                {recorded ? (
                    <View testID={`set-done-${setNumber}`} style={[styles.check, styles.checkDone]}>
                        <Check size={iconSize.small} color={colors.onAccent} />
                    </View>
                ) : correctable ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Confirmar ${label}`}
                        accessibilityState={{ disabled: busy }}
                        disabled={busy}
                        onPress={onConfirm}
                        style={({ pressed }) => [
                            styles.check,
                            next ? styles.checkNext : styles.checkLater,
                            pressed ? styles.pressed : null,
                        ]}
                    >
                        <Check size={iconSize.small} color={next ? colors.onAccent : colors.controlBorder} />
                    </Pressable>
                ) : null}
            </View>
            {open && correctable ? (
                <View style={styles.editor}>
                    <View style={styles.row}>
                        <Stepper
                            label={`Menos carga em ${label}`}
                            text="−"
                            onPress={() => onDraft({ load: nudgeLoad(draft.load, -1) })}
                        />
                        <View style={styles.field}>
                            <Field
                                label={`Carga (kg) de ${label}`}
                                value={draft.load}
                                onChangeText={(load) => onDraft({ load })}
                                keyboardType="decimal-pad"
                            />
                        </View>
                        <Stepper
                            label={`Mais carga em ${label}`}
                            text="+"
                            onPress={() => onDraft({ load: nudgeLoad(draft.load, 1) })}
                        />
                    </View>
                    <View style={styles.row}>
                        <Stepper
                            label={`Menos repetições em ${label}`}
                            text="−"
                            onPress={() => onDraft({ reps: nudgeReps(draft.reps, -1) })}
                        />
                        <View style={styles.field}>
                            <Field
                                label={`Repetições de ${label}`}
                                value={draft.reps}
                                onChangeText={(reps) => onDraft({ reps })}
                                keyboardType="number-pad"
                            />
                        </View>
                        <Stepper
                            label={`Mais repetições em ${label}`}
                            text="+"
                            onPress={() => onDraft({ reps: nudgeReps(draft.reps, 1) })}
                        />
                    </View>
                    {recorded ? (
                        <View style={styles.row}>
                            <View style={styles.field}>
                                <Button disabled={busy} onPress={onConfirm}>
                                    {`Corrigir ${label}`}
                                </Button>
                            </View>
                            <View style={styles.field}>
                                <Button variant="quiet" disabled={busy} onPress={onRemove}>
                                    {`Apagar ${label}`}
                                </Button>
                            </View>
                        </View>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}

function Stepper({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
    const styles = useStyles(makeStyles);
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            style={({ pressed }) => [styles.stepper, pressed ? styles.pressed : null]}
        >
            <Text variant="title" color="accentText">
                {text}
            </Text>
        </Pressable>
    );
}

const CHECK = space[8];

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        page: { flex: 1, backgroundColor: colors.background },
        exercise: { gap: space[2] },
        media: { alignItems: 'center' },
        sets: { gap: 0, paddingVertical: space[1] },
        set: { paddingVertical: space[2], gap: space[2] },
        setDivider: { borderTopWidth: borderWidth.control, borderTopColor: colors.divider },
        setLine: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
        setNumber: { width: space[4] },
        summary: { flex: 1, minHeight: minTouchTarget, justifyContent: 'center' },
        check: {
            width: CHECK,
            height: CHECK,
            borderRadius: radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            // A área de toque chega a 44 sem aumentar o desenho.
            margin: (minTouchTarget - CHECK) / 2,
        },
        checkDone: { backgroundColor: colors.success },
        checkNext: { backgroundColor: colors.accent },
        checkLater: { borderWidth: borderWidth.focus, borderColor: colors.controlBorder },
        editor: { gap: space[2] },
        row: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
        field: { flex: 1 },
        stepper: {
            width: minTouchTarget,
            height: minTouchTarget,
            borderRadius: radius.md,
            borderWidth: borderWidth.control,
            borderColor: colors.controlBorder,
            alignItems: 'center',
            justifyContent: 'center',
        },
        paging: { flexDirection: 'row', gap: space[2] },
        overview: { gap: space[2] },
        overviewItem: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            minHeight: minTouchTarget,
            padding: space[3],
            borderRadius: radius.lg,
            borderWidth: borderWidth.control,
            borderColor: colors.divider,
            backgroundColor: colors.surface,
        },
        overviewCurrent: { borderWidth: borderWidth.focus, borderColor: colors.accent },
        overviewDone: { backgroundColor: colors.background },
        overviewText: { flex: 1 },
        struck: { textDecorationLine: 'line-through' },
        mark: {
            width: space[6],
            height: space[6],
            borderRadius: radius.full,
            alignItems: 'center',
            justifyContent: 'center',
        },
        markCurrent: { borderWidth: space[1] + 2, borderColor: colors.accent },
        tag: { paddingHorizontal: space[2], paddingVertical: space[1] / 2, borderRadius: radius.full },
        tag_done: { borderWidth: borderWidth.control, borderColor: colors.success },
        tag_current: { backgroundColor: colors.accent },
        tag_todo: { borderWidth: borderWidth.control, borderColor: colors.controlBorder },
        pagingButton: { flex: 1 },
        pressed: { opacity: pressedOpacity },
    });

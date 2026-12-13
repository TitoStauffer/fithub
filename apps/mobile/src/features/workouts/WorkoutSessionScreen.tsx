import Check from 'lucide-react-native/icons/check';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import {
    ApiProblemError,
    type ClientExercise,
    type RecordedSet,
    type SessionItem,
    type SessionView,
} from '../../lib/api';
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
import { videoUrl } from './ExerciseMedia';
import { RestBar, useRestTimer } from './RestBar';
import { type MediaPreferenceStore, SessionMedia, useMediaCollapsed } from './SessionMedia';
import {
    EXERCISE_STATE_LABELS,
    exerciseDetail,
    exerciseState,
    FEELING_LABELS,
    lastTimeText,
    loadText,
    nudgeLoad,
    nudgeReps,
    parseLoad,
    parseReps,
    pendingSets,
    prefill,
    type SetDraft,
} from './sessionForm';
import { UndoBar } from './UndoBar';
import { newSessionId, setsAndReps, TECHNIQUE_LABELS, type SessionApi } from './workoutsApi';

/** Uma série nova a gravar: o número, a chave na tela e o que vai ser gravado. */
interface PendingSet {
    setNumber: number;
    key: string;
    draft: SetDraft;
}

/** O último registro, que o "Desfazer" apaga (DEV-0340): uma série ou as do "Concluir todas". */
interface LastRecord {
    itemIndex: number;
    position: number;
    sets: { key: string; set: RecordedSet }[];
    message: string;
    token: number;
}

/**
 * Registro do treino (DEV-0071, FR-48, FR-49), pensado para a academia na DEV-0198 e com menos toques na DEV-0340: um
 * exercício por vez, com o GIF compacto no topo, o prescrito e a série da vez já preenchida (último treino ou
 * prescrito), com − e + na carga e nas repetições. "Feito" grava com um toque, começa o descanso e passa à série
 * seguinte; com o exercício completo, a tela vai ao próximo com série por fazer. "Concluir todas como prescrito" grava
 * as séries restantes de uma vez. Depois de gravar, "Desfazer" fica uns 5 s embaixo, no lugar de confirmações. Tocar
 * numa série feita abre a correção. O id da série é gerado no aparelho, então o toque duplo e o reenvio não duplicam.
 * Sem conexão, a tela avisa e mantém o que foi digitado (PRD §14); nada fica numa fila para depois.
 */
export function WorkoutSessionScreen({
    api,
    sessionId,
    newId = newSessionId,
    openUrl = (url) => Linking.openURL(url),
    clock,
    onRestEnd,
    mediaStore,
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
    /** Onde fica a escolha de recolher a imagem do exercício; injetável nos testes. */
    mediaStore?: MediaPreferenceStore;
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
    // O exercício na tela (índice na lista) e a série feita com a correção aberta.
    const [index, setIndex] = useState<number>();
    const [editing, setEditing] = useState<string>();
    const [undo, setUndo] = useState<LastRecord>();
    const undoToken = useRef(0);
    const rest = useRestTimer({ clock, onEnd: onRestEnd });
    const media = useMediaCollapsed(mediaStore);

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

    const goTo = (next: number) => {
        setEditing(undefined);
        setIndex(next);
    };

    /**
     * Grava a série e devolve o que o servidor guardou; carga ou repetições inválidas avisam e devolvem `undefined`.
     * {@code doneWith} é o exercício feito: na série nova, o escolhido agora; na correção, o que a série gravou, para
     * corrigir carga e repetições não trocar o exercício sem o aluno pedir. A falha da API sobe para quem chamou.
     */
    const save = async (
        target: SessionItem,
        setNumber: number,
        draft: SetDraft,
        key: string,
        doneWith: string | undefined,
        recorded?: RecordedSet,
    ): Promise<RecordedSet | undefined> => {
        // O id nasce antes do primeiro await: o toque duplo já encontra o mesmo.
        newIds.current[key] ??= newId();
        const setId = recorded?.id ?? newIds.current[key];
        const loadKg = parseLoad(draft.load);
        const reps = parseReps(draft.reps);
        if (loadKg === undefined || reps === undefined) {
            setError('Informe a carga (em kg) e as repetições da série.');
            return undefined;
        }
        const position = target.position ?? 0;
        const saved = await api.record(sessionId, setId, {
            itemPosition: position,
            setNumber,
            loadKg,
            reps,
            exerciseId: doneWith && doneWith !== target.exercise?.id ? doneWith : null,
        });
        replaceSet(position, saved);
        // Gravada, a série mostra o que está no servidor: o rascunho sai e a correção fecha.
        setDrafts((all) => {
            const restDrafts = { ...all };
            delete restDrafts[key];
            return restDrafts;
        });
        setEditing((current) => (current === key ? undefined : current));
        return saved;
    };

    /** O "Desfazer" vale só para o último registro: cada registro novo toma o lugar do anterior. */
    const offerUndo = (next: Omit<LastRecord, 'token'>) => {
        undoToken.current += 1;
        setUndo({ ...next, token: undoToken.current });
    };

    /**
     * A série apagada ou corrigida sai do "Desfazer" (DEV-0342): desfazer não pode apagar a série que já não existe nem
     * a correção, como se fosse um registro novo. Sem série que sobre, o aviso some; com sobra, a contagem segue a mesma.
     */
    const dropFromUndo = (setId: string | undefined) => {
        setUndo((current) => {
            if (!current) return current;
            const sets = current.sets.filter((each) => each.set.id !== setId);
            if (sets.length === 0) return undefined;
            return { ...current, sets, message: recordMessage(sets) };
        });
    };

    /**
     * "Feito" e "Concluir todas" (DEV-0340): grava as séries novas em ordem e para na primeira falha. O que gravou
     * começa o descanso e vira o "Desfazer"; com o exercício completo, a tela vai ao próximo com série por fazer.
     */
    const record = async (target: SessionItem, sets: PendingSet[], doneWith: string | undefined) => {
        const itemIndex = items.indexOf(target);
        const position = target.position ?? 0;
        setBusy(`record-${position}`);
        setError(undefined);
        const saved: LastRecord['sets'] = [];
        try {
            for (const each of sets) {
                const set = await save(target, each.setNumber, each.draft, each.key, doneWith);
                if (!set) break;
                saved.push({ key: each.key, set });
            }
        } catch (failure) {
            // Sem conexão: o valor digitado fica, e o reenvio usa o mesmo id.
            setError(messageOf(failure));
        } finally {
            setBusy(undefined);
        }
        if (saved.length === 0) return;
        if (target.restSeconds) rest.start(target.restSeconds);
        offerUndo({ itemIndex, position, sets: saved, message: recordMessage(saved) });
        const savedNumbers = saved.map((each) => each.set.setNumber);
        const remaining = pendingSets(target).filter((setNumber) => !savedNumbers.includes(setNumber));
        if (remaining.length > 0) return;
        const next = items.findIndex((each, at) => at > itemIndex && pendingSets(each).length > 0);
        if (next >= 0) goTo(next);
    };

    /**
     * Desfaz o último registro pela exclusão das séries no servidor, da última para a primeira, e volta ao exercício
     * dele. Se uma exclusão falhar, o aviso continua com as séries que ainda não foram apagadas; a série que já não
     * existe (404) conta como apagada.
     */
    const undoLast = async () => {
        const target = undo;
        if (!target) return;
        setBusy('undo');
        setError(undefined);
        const left = [...target.sets];
        try {
            for (const { key, set } of [...target.sets].reverse()) {
                await api.remove(sessionId, set.id ?? '').catch((failure: unknown) => {
                    // O 404 diz que a série já não existe: para o "Desfazer", ela já está desfeita (DEV-0342).
                    if (!(failure instanceof ApiProblemError && failure.status === 404)) throw failure;
                });
                left.pop();
                replaceSet(target.position, undefined, set.id);
                // A série apagada nasce de novo com outro id, se for feita outra vez.
                delete newIds.current[key];
            }
            setUndo(undefined);
            rest.skip();
            goTo(target.itemIndex);
        } catch (failure) {
            setError(messageOf(failure));
            // O que sobrou volta ao aviso, com a contagem de novo: o "Desfazer" ainda apaga o resto.
            offerUndo({ ...target, sets: left, message: recordMessage(left) });
        } finally {
            setBusy(undefined);
        }
    };

    const correct = async (
        target: SessionItem,
        set: RecordedSet,
        draft: SetDraft,
        key: string,
        doneWith: string | undefined,
    ) => {
        setBusy(key);
        setError(undefined);
        try {
            // Corrigir uma série feita não começa o descanso nem oferece o "Desfazer"; corrigida, ela sai do aviso.
            const saved = await save(target, set.setNumber ?? 0, draft, key, doneWith, set);
            if (saved) dropFromUndo(set.id);
        } catch (failure) {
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
            dropFromUndo(set.id);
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

    // Com séries por fazer na tela, a ação principal é o "Feito"; o fim do treino fica secundário até lá.
    const setsLeft = item ? pendingSets(item).length > 0 : false;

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
                        mediaCollapsed={media.collapsed}
                        onToggleMedia={media.toggle}
                        loadInstructions={api.instructions}
                        openUrl={(url) =>
                            // Sem app para abrir o link, o aparelho recusa: a tela avisa em vez de ficar parada.
                            openUrl(url).catch(() => setError('Não deu para abrir o vídeo neste aparelho.'))
                        }
                        onChoose={(exerciseId) =>
                            setChosen((all) => ({ ...all, [item.position ?? 0]: exerciseId }))
                        }
                        onEdit={(key) => setEditing((current) => (current === key ? undefined : key))}
                        onDraft={(key, draft) => setDrafts((all) => ({ ...all, [key]: draft }))}
                        onRecord={(sets, doneWith) => void record(item, sets, doneWith)}
                        onCorrect={(recorded, draft, key, doneWith) =>
                            void correct(item, recorded, draft, key, doneWith)
                        }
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
                        <Button
                            variant={setsLeft ? 'secondary' : 'primary'}
                            disabled={busy === 'finish'}
                            onPress={() => void finish()}
                        >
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
            {undo ? (
                <UndoBar
                    message={undo.message}
                    token={undo.token}
                    disabled={busy !== undefined}
                    onUndo={() => void undoLast()}
                    onDismiss={() => setUndo(undefined)}
                />
            ) : null}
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

/** O texto do aviso com "Desfazer": a série, quando é uma, ou quantas foram. */
function recordMessage(sets: LastRecord['sets']): string {
    return sets.length === 1
        ? `Série ${sets[0]?.set.setNumber ?? ''} registrada`
        : `${sets.length} séries registradas`;
}

function ExerciseCard({
    item,
    progress,
    exerciseId,
    correctable,
    drafts,
    editing,
    busy,
    mediaCollapsed,
    onToggleMedia,
    loadInstructions,
    openUrl,
    onChoose,
    onEdit,
    onDraft,
    onRecord,
    onCorrect,
    onRemove,
}: {
    item: SessionItem;
    progress: string;
    exerciseId: string | undefined;
    correctable: boolean;
    drafts: Record<string, SetDraft>;
    editing: string | undefined;
    busy: string | undefined;
    mediaCollapsed: boolean;
    onToggleMedia: () => void;
    loadInstructions?: SessionApi['instructions'];
    openUrl: (url: string) => Promise<unknown>;
    onChoose: (exerciseId: string) => void;
    onEdit: (key: string) => void;
    onDraft: (key: string, draft: SetDraft) => void;
    onRecord: (sets: PendingSet[], doneWith: string | undefined) => void;
    onCorrect: (recorded: RecordedSet, draft: SetDraft, key: string, doneWith: string | undefined) => void;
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
    const pending = pendingSets(item);
    const currentSet = pending[0];
    const keyOf = (setNumber: number) => `${position}-${setNumber}`;
    const recordedOf = (setNumber: number) => item.recorded?.find((each) => each.setNumber === setNumber);
    const draftOf = (setNumber: number): SetDraft => {
        const recorded = recordedOf(setNumber);
        return (
            drafts[keyOf(setNumber)] ??
            (recorded
                ? { load: loadText(recorded.loadKg), reps: String(recorded.reps ?? 0) }
                : prefill(item, setNumber, exerciseId))
        );
    };
    const labelOf = (setNumber: number, name: string | undefined) =>
        `${name ?? current?.name ?? ''}, série ${setNumber}`;
    const busyRecording = busy !== undefined;

    return (
        <View style={styles.exercise} accessibilityLabel={current?.name ?? 'Exercício'}>
            <Text variant="caption" color="textSecondary">
                {progress}
            </Text>
            <Text variant="title" accessibilityRole="header">
                {current?.name}
            </Text>
            <SessionMedia
                exercise={current}
                collapsed={mediaCollapsed}
                onToggle={onToggleMedia}
                loadInstructions={loadInstructions}
            />
            <Text color="textSecondary">Prescrito: {prescribed.join(' · ')}</Text>
            {item.note ? <Text color="textSecondary">{item.note}</Text> : null}
            {correctable && currentSet !== undefined ? (
                <Card style={styles.current}>
                    <Text variant="subtitle" accessibilityRole="header">
                        {`Série ${currentSet} de ${item.sets ?? 0}`}
                    </Text>
                    {lastTimeText(item, currentSet, exerciseId) ? (
                        <Text color="textSecondary" tabular>
                            {lastTimeText(item, currentSet, exerciseId)}
                        </Text>
                    ) : null}
                    <ValueEditor
                        label={labelOf(currentSet, current?.name)}
                        draft={draftOf(currentSet)}
                        onDraft={(change) =>
                            onDraft(keyOf(currentSet), { ...draftOf(currentSet), ...change })
                        }
                    />
                    <Button
                        variant="primary"
                        disabled={busyRecording}
                        onPress={() =>
                            onRecord(
                                [
                                    {
                                        setNumber: currentSet,
                                        key: keyOf(currentSet),
                                        draft: draftOf(currentSet),
                                    },
                                ],
                                exerciseId,
                            )
                        }
                    >
                        {busy === `record-${position}` ? 'Salvando…' : 'Feito'}
                    </Button>
                    {pending.length > 1 ? (
                        <Button
                            variant="quiet"
                            disabled={busyRecording}
                            onPress={() =>
                                onRecord(
                                    pending.map((setNumber) => ({
                                        setNumber,
                                        key: keyOf(setNumber),
                                        draft: draftOf(setNumber),
                                    })),
                                    exerciseId,
                                )
                            }
                        >
                            Concluir todas como prescrito
                        </Button>
                    ) : null}
                </Card>
            ) : null}
            <Card style={styles.sets}>
                {Array.from({ length: item.sets ?? 0 }, (_, setIndex) => setIndex + 1).map((setNumber) => {
                    const key = keyOf(setNumber);
                    const recorded = recordedOf(setNumber);
                    // A série registrada mostra e corrige o exercício que gravou, não o escolhido agora.
                    const setExerciseId = recorded ? (recorded.exerciseId ?? item.exercise?.id) : exerciseId;
                    const setName = exercises.find((each) => each.id === setExerciseId)?.name;
                    const draft = draftOf(setNumber);
                    return (
                        <SetRow
                            key={key}
                            setNumber={setNumber}
                            label={labelOf(setNumber, setName)}
                            draft={draft}
                            recorded={recorded}
                            next={setNumber === currentSet}
                            divider={setNumber > 1}
                            open={editing === key}
                            correctable={correctable}
                            busy={busy === key}
                            onToggle={() => onEdit(key)}
                            onDraft={(change) => onDraft(key, { ...draft, ...change })}
                            onCorrect={() => recorded && onCorrect(recorded, draft, key, setExerciseId)}
                            onRemove={() => recorded && onRemove(recorded, key)}
                        />
                    );
                })}
            </Card>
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

/**
 * Uma série na lista: a feita, com o ✓ e o toque que abre a correção; a por fazer, com o círculo, e a da vez em
 * destaque. A série por fazer se registra no cartão da série da vez, em cima (DEV-0340).
 */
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
    onCorrect,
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
    onCorrect: () => void;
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
                {recorded ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Ajustar ${label}: ${draft.load} kg, ${draft.reps} repetições, registrada`}
                        accessibilityState={{ expanded: open }}
                        disabled={!correctable}
                        onPress={onToggle}
                        style={({ pressed }) => [styles.summary, pressed ? styles.pressed : null]}
                    >
                        <Text tabular>{summary}</Text>
                    </Pressable>
                ) : (
                    <View
                        style={styles.summary}
                        accessible
                        accessibilityLabel={`${label}: ${draft.load} kg, ${draft.reps} repetições, ${
                            next ? 'agora' : 'a fazer'
                        }`}
                    >
                        <Text
                            variant={next ? 'bodyStrong' : 'body'}
                            color={next ? 'text' : 'textSecondary'}
                            tabular
                        >
                            {summary}
                        </Text>
                    </View>
                )}
                <View
                    testID={recorded ? `set-done-${setNumber}` : `set-todo-${setNumber}`}
                    style={[
                        styles.check,
                        recorded ? styles.checkDone : next ? styles.markCurrent : styles.checkLater,
                    ]}
                    {...decorative}
                >
                    {recorded ? <Check size={iconSize.small} color={colors.onAccent} /> : null}
                </View>
            </View>
            {open && correctable && recorded ? (
                <View style={styles.editor}>
                    <ValueEditor label={label} draft={draft} onDraft={onDraft} />
                    <View style={styles.row}>
                        <View style={styles.field}>
                            <Button disabled={busy} onPress={onCorrect}>
                                {`Corrigir ${label}`}
                            </Button>
                        </View>
                        <View style={styles.field}>
                            <Button variant="quiet" disabled={busy} onPress={onRemove}>
                                {`Apagar ${label}`}
                            </Button>
                        </View>
                    </View>
                </View>
            ) : null}
        </View>
    );
}

/** Carga e repetições com − e + dos lados; tocar no número ainda deixa digitar (DEV-0198, DEV-0340). */
function ValueEditor({
    label,
    draft,
    onDraft,
}: {
    label: string;
    draft: SetDraft;
    onDraft: (change: Partial<SetDraft>) => void;
}) {
    const styles = useStyles(makeStyles);
    return (
        <>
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
        </>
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
        current: { gap: space[3], borderWidth: borderWidth.focus, borderColor: colors.accent },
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
            margin: (minTouchTarget - CHECK) / 2,
        },
        checkDone: { backgroundColor: colors.success },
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

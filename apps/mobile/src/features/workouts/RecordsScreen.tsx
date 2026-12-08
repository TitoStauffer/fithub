import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiProblemError, type ExerciseRecords, type RecordMark } from '../../lib/api';
import { useIsFree } from '../plan/PlanProvider';
import { PlusNotice } from '../plan/PlusNotice';
import { messageOf } from '../profile/profileApi';
import { Alert, Button, type ColorRoles, Field, radius, Screen, space, Text, useStyles } from '../../ui';
import { BackButton } from '../../ui/Button';
import { parseLoad, parseReps } from './sessionForm';
import { formatDate, formatKg, type HistoryApi } from './workoutsApi';

const SOURCE_LABELS: Record<string, string> = {
    SET: 'registrada no treino',
    MANUAL: 'lançado à mão',
};

/** dd/mm/aaaa como aaaa-mm-dd; outro formato, `undefined`. */
export function isoDate(text: string): string | undefined {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
    return match ? `${match[3]}-${match[2]}-${match[1]}` : undefined;
}

function todayText(now: Date): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
}

/** Nome sem acento e em minúscula, para a busca achar "supino" em "Supino reto" e "remada" em "Remada". */
export function searchKey(text: string): string {
    return text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

/** Os recordes cujo exercício contém o texto buscado; busca vazia mostra todos. */
export function matchingRecords(records: ExerciseRecords[], query: string): ExerciseRecords[] {
    const key = searchKey(query);
    if (!key) return records;
    return records.filter((record) => searchKey(record.exerciseName ?? '').includes(key));
}

/**
 * O nome que o leitor de tela lê no botão do cartão: o exercício e os melhores valores (DEV-0253). O rótulo do botão
 * substitui o texto de dentro dele, por isso os valores entram aqui e o histórico aberto fica fora do botão.
 */
export function recordLabel(record: ExerciseRecords, open = false): string {
    const parts = [record.exerciseName ?? ''];
    if (record.maxLoad) parts.push(`maior carga ${formatKg(record.maxLoad.valueKg ?? 0)}`);
    if (record.estimatedOneRepMax)
        parts.push(`1RM estimado ${formatKg(record.estimatedOneRepMax.valueKg ?? 0)}`);
    // Fechado, o resumo das marcas anteriores está dentro do botão e entra no nome; aberto, o histórico fica fora.
    if (!open) parts.push(previousSummary(record));
    return parts.join(', ');
}

/** "Antes: 95 kg (14/11/2026), 90 kg (31/10/2026)"; sem marca anterior, "Primeira marca". */
export function previousSummary(record: ExerciseRecords): string {
    const previous = (record.previousMaxLoads ?? []).slice(0, 2);
    if (previous.length === 0) return 'Primeira marca';
    return `Antes: ${previous.map((mark) => `${formatKg(mark.valueKg ?? 0)} (${formatDate(mark.date)})`).join(', ')}`;
}

function markText(mark: RecordMark): string {
    return `${formatKg(mark.valueKg ?? 0)} — ${mark.reps} × ${formatKg(mark.loadKg ?? 0)} em ${formatDate(mark.date)}, ${
        SOURCE_LABELS[mark.source ?? ''] ?? ''
    }`;
}

/**
 * Recordes pessoais (DEV-0072, FR-53, FR-54; DEV-0253): um cartão por exercício, com a maior carga e o 1RM estimado em
 * destaque e as marcas anteriores resumidas. Tocar no cartão abre o histórico do exercício: cada marca com a data e a
 * origem (série do treino ou lançamento manual). A busca pelo nome filtra os cartões no aparelho, porque a resposta já
 * vem com um item por exercício. "Lançar recorde" abre o formulário manual; quem valida é a API.
 */
export function RecordsScreen({
    api,
    now = new Date(),
    onDone,
}: {
    api: HistoryApi;
    now?: Date;
    onDone: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [records, setRecords] = useState<ExerciseRecords[]>();
    const [error, setError] = useState<string>();
    const [notice, setNotice] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const [adding, setAdding] = useState(false);
    const [query, setQuery] = useState('');
    const [expanded, setExpanded] = useState<string>();
    const free = useIsFree();

    useEffect(() => {
        let active = true;
        api.records().then(
            (found) => active && setRecords(found),
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt]);

    if (adding) {
        return (
            <ManualRecordForm
                api={api}
                today={todayText(now)}
                onSaved={() => {
                    setAdding(false);
                    setNotice('Recorde lançado.');
                    setAttempt((current) => current + 1);
                }}
                onCancel={() => setAdding(false)}
            />
        );
    }

    return (
        <Screen title="Recordes">
            {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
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
            ) : null}
            {records === undefined && !error ? (
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando os recordes…
                </Text>
            ) : null}
            {/* No grátis, os recordes vêm só dos treinos (DEV-0234); lançar à mão é do Plus (DEV-0237). */}
            {free ? (
                <PlusNotice>Lançar recorde à mão, além dos que vêm dos treinos registrados.</PlusNotice>
            ) : (
                <Button variant="primary" onPress={() => setAdding(true)}>
                    Lançar recorde
                </Button>
            )}
            {records?.length === 0 ? (
                <Text>Ainda não há recordes. Eles aparecem com as séries registradas.</Text>
            ) : null}
            {records && records.length > 0 ? (
                <Field
                    label="Buscar exercício"
                    value={query}
                    onChangeText={setQuery}
                    autoCorrect={false}
                    returnKeyType="search"
                />
            ) : null}
            {records && records.length > 0 && matchingRecords(records, query).length === 0 ? (
                <Text accessibilityLiveRegion="polite">Nenhum exercício com esse nome.</Text>
            ) : null}
            {matchingRecords(records ?? [], query).map((record) => {
                const open = expanded === record.exerciseId;
                return (
                    <View
                        key={record.exerciseId}
                        testID={`record-card-${record.exerciseId}`}
                        style={styles.card}
                    >
                        <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ expanded: open }}
                            accessibilityLabel={recordLabel(record, open)}
                            accessibilityHint={
                                open ? 'Fecha o histórico do exercício' : 'Abre o histórico do exercício'
                            }
                            onPress={() => setExpanded(open ? undefined : record.exerciseId)}
                            style={styles.cardButton}
                        >
                            <View style={styles.header}>
                                <Text variant="bodyStrong" style={styles.name}>
                                    {record.exerciseName}
                                </Text>
                                {record.maxLoad?.date ? (
                                    <Text variant="secondary">em {formatDate(record.maxLoad.date)}</Text>
                                ) : null}
                            </View>
                            <View style={styles.tiles}>
                                <View
                                    testID={`record-best-${record.exerciseId}`}
                                    style={[styles.tile, styles.tileBest]}
                                >
                                    <Text variant="secondary" color="onAccentSoft">
                                        Maior carga
                                    </Text>
                                    <Text variant="title">
                                        {record.maxLoad ? formatKg(record.maxLoad.valueKg ?? 0) : '—'}
                                    </Text>
                                </View>
                                <View testID={`record-orm-${record.exerciseId}`} style={styles.tile}>
                                    <Text variant="secondary">1RM estimado</Text>
                                    <Text variant="title">
                                        {record.estimatedOneRepMax
                                            ? formatKg(record.estimatedOneRepMax.valueKg ?? 0)
                                            : '—'}
                                    </Text>
                                </View>
                            </View>
                            {open ? null : <Text color="textSecondary">{previousSummary(record)}</Text>}
                        </Pressable>
                        {open ? (
                            <View style={styles.details}>
                                {record.maxLoad ? <Text>Maior carga: {markText(record.maxLoad)}</Text> : null}
                                {record.estimatedOneRepMax ? (
                                    <Text>1RM estimado: {markText(record.estimatedOneRepMax)}</Text>
                                ) : null}
                                {(record.previousMaxLoads ?? []).length === 0 ? (
                                    <Text color="textSecondary">Primeira marca deste exercício.</Text>
                                ) : (
                                    <>
                                        <Text variant="bodyStrong">Marcas anteriores</Text>
                                        {(record.previousMaxLoads ?? []).map((mark) => (
                                            <Text key={`${mark.date}-${mark.sourceId}`}>
                                                {markText(mark)}
                                            </Text>
                                        ))}
                                    </>
                                )}
                            </View>
                        ) : null}
                    </View>
                );
            })}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

/** Recorde feito fora do app: exercício do catálogo, carga, repetições e data (não futura). */
function ManualRecordForm({
    api,
    today,
    onSaved,
    onCancel,
}: {
    api: HistoryApi;
    today: string;
    onSaved: () => void;
    onCancel: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<{ id?: string; name?: string }[]>([]);
    const [exercise, setExercise] = useState<{ id?: string; name?: string }>();
    const [load, setLoad] = useState('');
    const [reps, setReps] = useState('');
    const [date, setDate] = useState(today);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [message, setMessage] = useState<string>();
    const [saving, setSaving] = useState(false);

    const search = async () => {
        setMessage(undefined);
        try {
            setFound(await api.searchExercises(query.trim()));
        } catch (failure) {
            setMessage(messageOf(failure));
        }
    };

    const save = async () => {
        const local: Record<string, string> = {};
        const loadKg = parseLoad(load);
        const repetitions = parseReps(reps);
        const performedOn = isoDate(date);
        if (!exercise?.id) local.exerciseId = 'Escolha o exercício.';
        if (loadKg === undefined) local.loadKg = 'Informe a carga em kg.';
        if (repetitions === undefined) local.reps = 'Informe as repetições.';
        if (!performedOn) local.performedOn = 'Use a data no formato dd/mm/aaaa.';
        setErrors(local);
        setMessage(undefined);
        if (Object.keys(local).length > 0) return;
        setSaving(true);
        try {
            await api.addRecord({
                exerciseId: exercise?.id ?? '',
                loadKg: loadKg ?? 0,
                reps: repetitions ?? 0,
                performedOn: performedOn ?? '',
            });
            onSaved();
        } catch (failure) {
            // A regra é da API: o campo recusado aparece no formulário, e o digitado fica.
            if (failure instanceof ApiProblemError && Object.keys(failure.fieldErrors).length > 0) {
                setErrors(failure.fieldErrors);
            } else {
                setMessage(messageOf(failure));
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Screen title="Lançar recorde">
            {message ? <Alert>{message}</Alert> : null}
            {exercise ? (
                <View style={styles.row}>
                    <Text variant="bodyStrong">Exercício: {exercise.name}</Text>
                    <Button variant="quiet" onPress={() => setExercise(undefined)}>
                        Trocar exercício
                    </Button>
                </View>
            ) : (
                <>
                    <Field
                        label="Buscar exercício"
                        value={query}
                        onChangeText={setQuery}
                        error={errors.exerciseId}
                    />
                    <Button disabled={query.trim().length < 2} onPress={() => void search()}>
                        Buscar
                    </Button>
                    {found.map((option) => (
                        <Button key={option.id} onPress={() => setExercise(option)}>
                            {`Escolher ${option.name ?? ''}`}
                        </Button>
                    ))}
                </>
            )}
            <Field
                label="Carga (kg)"
                value={load}
                onChangeText={setLoad}
                keyboardType="decimal-pad"
                error={errors.loadKg}
            />
            <Field
                label="Repetições"
                value={reps}
                onChangeText={setReps}
                keyboardType="number-pad"
                error={errors.reps}
            />
            <Field label="Data (dd/mm/aaaa)" value={date} onChangeText={setDate} error={errors.performedOn} />
            <Button variant="primary" disabled={saving} onPress={() => void save()}>
                {saving ? 'Salvando…' : 'Salvar recorde'}
            </Button>
            <Button variant="quiet" onPress={onCancel}>
                Cancelar
            </Button>
        </Screen>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], gap: space[2] },
        cardButton: { gap: space[2] },
        row: { gap: space[2] },
        header: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: space[2],
        },
        name: { flexShrink: 1 },
        tiles: { flexDirection: 'row', gap: space[2] },
        tile: { flex: 1, backgroundColor: colors.background, borderRadius: radius.md, padding: space[3] },
        tileBest: { backgroundColor: colors.accentSoft },
        details: { gap: space[1] },
    });

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { HistoryFilter, SessionSummary, SessionView } from '../../lib/api';
import { messageOf } from '../profile/profileApi';
import {
    Alert,
    Button,
    Choice,
    type ColorRoles,
    EmptyState,
    Field,
    Illustration,
    radius,
    Screen,
    space,
    Text,
    useStyles,
} from '../../ui';
import { BackButton } from '../../ui/Button';
import { FEELING_LABELS } from './sessionForm';
import { formatKg, type HistoryApi, type SessionApi } from './workoutsApi';

/** Data e hora ISO como dd/mm/aaaa, no fuso do aparelho. */
export function formatDay(iso: string | undefined): string {
    if (!iso) return '';
    const date = new Date(iso);
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function divisionTitle(letter: string | undefined, name: string | null | undefined): string {
    return name ? `Treino ${letter ?? ''} — ${name}` : `Treino ${letter ?? ''}`;
}

const MONTHS = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
];

/** "Dezembro de 2026", pelo início do treino no fuso do aparelho; sem data, "Sem data". */
export function monthTitle(iso: string | undefined): string {
    if (!iso) return 'Sem data';
    const date = new Date(iso);
    return `${MONTHS[date.getMonth()]} de ${date.getFullYear()}`;
}

/**
 * Os treinos em grupos por mês, na ordem em que chegaram (a API manda do mais novo para o mais antigo). Um mês que
 * continua na página seguinte segue no mesmo grupo.
 */
export function groupByMonth(items: SessionSummary[]): { title: string; items: SessionSummary[] }[] {
    const groups: { title: string; items: SessionSummary[] }[] = [];
    for (const item of items) {
        const title = monthTitle(item.startedAt);
        const last = groups[groups.length - 1];
        if (last && last.title === title) last.items.push(item);
        else groups.push({ title, items: [item] });
    }
    return groups;
}

/** As letras de divisão já vistas mais as dos treinos que chegaram, em ordem. */
function withLetters(current: string[], found: SessionSummary[]): string[] {
    const seen = new Set(current);
    for (const each of found) if (each.divisionLetter) seen.add(each.divisionLetter);
    return [...seen].sort();
}

/** A busca vai à API a partir de 2 letras, como a do catálogo; até 120, o limite da API (DEV-0282). */
const MIN_SEARCH = 2;
const MAX_SEARCH = 120;
/** Espera o aluno parar de digitar antes de pedir a página de novo. */
const SEARCH_DELAY_MS = 350;

/**
 * Histórico de treinos (DEV-0072, FR-58; DEV-0253): os treinos finalizados, do mais novo para o mais antigo, em
 * páginas de 20, agrupados por mês. Filtra pela divisão e busca pelo nome de um exercício feito no treino; os dois
 * filtros vão para a API, que pagina o resultado. O detalhe mostra exercício por exercício com as séries, o
 * comentário e a sensação. O histórico é do aluno e continua depois que o vínculo acaba (BR-06).
 */
export function HistoryScreen({
    api,
    sessionApi,
    onDone,
    onOpenSession,
}: {
    api: HistoryApi;
    sessionApi: SessionApi;
    onDone: () => void;
    /** Abre o treino como tela da pilha (abas, DEV-0196); sem ele, o detalhe abre dentro desta tela. */
    onOpenSession?: (sessionId: string) => void;
}) {
    const styles = useStyles(makeStyles);
    // A lista com o filtro com que foi carregada: trocado o filtro, a lista antiga some até a nova chegar, e uma
    // página atrasada do filtro anterior não entra na lista nova.
    const [result, setResult] = useState<{
        key: string;
        items: SessionSummary[];
        total: number;
        page: number;
    }>();
    const [error, setError] = useState<string>();
    const [loadingMore, setLoadingMore] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [opened, setOpened] = useState<string>();
    const [division, setDivision] = useState<string>();
    const [query, setQuery] = useState('');
    const [exercise, setExercise] = useState<string>();
    // As divisões já vistas viram os filtros; ficam mesmo quando o filtro esconde as outras.
    const [letters, setLetters] = useState<string[]>([]);

    useEffect(() => {
        const text = query.trim();
        const next = text.length >= MIN_SEARCH ? text : undefined;
        const timer = setTimeout(() => setExercise(next), SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [query]);

    const filter: HistoryFilter = { division, exercise };
    const key = JSON.stringify([division ?? '', exercise ?? '', attempt]);
    const current = result?.key === key ? result : undefined;
    const items = current?.items;
    const total = current?.total ?? 0;
    const page = current?.page ?? 0;

    useEffect(() => {
        let active = true;
        const requested = JSON.stringify([division ?? '', exercise ?? '', attempt]);
        api.history(0, { division, exercise }).then(
            (found) => {
                if (!active) return;
                setResult({ key: requested, items: found.items ?? [], total: found.total ?? 0, page: 0 });
                setLetters((current) => withLetters(current, found.items ?? []));
            },
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt, division, exercise]);

    if (opened)
        return <SessionDetail api={sessionApi} sessionId={opened} onBack={() => setOpened(undefined)} />;

    const more = async () => {
        setLoadingMore(true);
        setError(undefined);
        try {
            const found = await api.history(page + 1, filter);
            setResult((latest) =>
                latest?.key === key
                    ? {
                          key,
                          items: [...latest.items, ...(found.items ?? [])],
                          total: found.total ?? 0,
                          page: page + 1,
                      }
                    : latest,
            );
            setLetters((current) => withLetters(current, found.items ?? []));
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            setLoadingMore(false);
        }
    };

    const filtered = division !== undefined || exercise !== undefined;

    return (
        <Screen title="Histórico de treinos">
            <Field
                label="Buscar exercício"
                placeholder="Ex.: supino"
                value={query}
                onChangeText={(text) => {
                    setError(undefined);
                    setQuery(text);
                }}
                maxLength={MAX_SEARCH}
                autoCorrect={false}
                returnKeyType="search"
            />
            {letters.length > 1 || division ? (
                <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Divisão">
                    <Choice
                        role="radio"
                        label="Todos"
                        checked={division === undefined}
                        onPress={() => {
                            setError(undefined);
                            setDivision(undefined);
                        }}
                    />
                    {letters.map((letter) => (
                        <Choice
                            key={letter}
                            role="radio"
                            label={`Treino ${letter}`}
                            checked={division === letter}
                            onPress={() => {
                                setError(undefined);
                                setDivision(letter);
                            }}
                        />
                    ))}
                </View>
            ) : null}
            {error ? (
                <>
                    <Alert>{error}</Alert>
                    {items === undefined ? (
                        <Button
                            onPress={() => {
                                setError(undefined);
                                setAttempt((current) => current + 1);
                            }}
                        >
                            Tentar de novo
                        </Button>
                    ) : null}
                </>
            ) : null}
            {items === undefined && !error ? (
                <Text accessibilityLiveRegion="polite" color="textSecondary">
                    Carregando o histórico…
                </Text>
            ) : null}
            {items?.length === 0 && !filtered ? (
                <EmptyState
                    illustration={<Illustration name="history" />}
                    title="Você ainda não finalizou nenhum treino."
                    message="Cada treino que você finalizar aparece aqui, do mais novo para o mais antigo."
                />
            ) : null}
            {items?.length === 0 && filtered ? (
                <Text accessibilityLiveRegion="polite">Nenhum treino com esse filtro.</Text>
            ) : null}
            {groupByMonth(items ?? []).map((group) => (
                <View key={group.title} style={styles.month}>
                    <Text accessibilityRole="header" variant="secondary" style={styles.monthTitle}>
                        {group.title}
                    </Text>
                    {group.items.map((session) => (
                        <Pressable
                            key={session.id}
                            accessibilityRole="button"
                            accessibilityLabel={`${formatDay(session.startedAt)}, ${session.planName ?? ''}, ${divisionTitle(
                                session.divisionLetter,
                                session.divisionName,
                            )}`}
                            onPress={() =>
                                onOpenSession ? onOpenSession(session.id ?? '') : setOpened(session.id)
                            }
                            style={styles.card}
                        >
                            <Text variant="bodyStrong">
                                {divisionTitle(session.divisionLetter, session.divisionName)}
                            </Text>
                            <Text color="textSecondary">
                                {formatDay(session.startedAt)} · {session.planName} ·{' '}
                                {session.setCount === 1 ? '1 série' : `${session.setCount ?? 0} séries`}
                                {session.feeling ? ` · ${FEELING_LABELS[String(session.feeling)] ?? ''}` : ''}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            ))}
            {items && items.length < total ? (
                <Button disabled={loadingMore} onPress={() => void more()}>
                    {loadingMore ? 'Carregando…' : 'Carregar mais'}
                </Button>
            ) : null}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

/** Um treino feito, só para ler: cada exercício com as séries, o comentário e a sensação. */
export function SessionDetail({
    api,
    sessionId,
    onBack,
}: {
    api: SessionApi;
    sessionId: string;
    onBack: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [session, setSession] = useState<SessionView>();
    const [error, setError] = useState<string>();

    useEffect(() => {
        let active = true;
        api.view(sessionId).then(
            (found) => active && setSession(found),
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, sessionId]);

    if (!session) {
        return (
            <Screen>
                {error ? (
                    <Alert>{error}</Alert>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando o treino…
                    </Text>
                )}
                <BackButton onPress={onBack} />
            </Screen>
        );
    }

    return (
        <Screen title={divisionTitle(session.divisionLetter, session.divisionName)}>
            <Text>{formatDay(session.startedAt)}</Text>
            {(session.items ?? []).map((item) => {
                const names = new Map(
                    [item.exercise, ...(item.alternatives ?? [])].map((each) => [each?.id, each?.name]),
                );
                return (
                    <View key={item.position} style={styles.card}>
                        <Text variant="bodyStrong">{item.exercise?.name}</Text>
                        {(item.recorded ?? []).length === 0 ? <Text>Nenhuma série registrada.</Text> : null}
                        {(item.recorded ?? []).map((set) => (
                            <Text key={set.id}>
                                Série {set.setNumber}: {formatKg(set.loadKg ?? 0)} × {set.reps}
                                {set.exerciseId && set.exerciseId !== item.exercise?.id
                                    ? ` (${names.get(set.exerciseId) ?? 'alternativa'})`
                                    : ''}
                            </Text>
                        ))}
                    </View>
                );
            })}
            {session.comment ? <Text>Comentário: {session.comment}</Text> : null}
            {session.feeling ? <Text>Sensação: {FEELING_LABELS[String(session.feeling)]}</Text> : null}
            <BackButton onPress={onBack} label="Voltar ao histórico" />
        </Screen>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], gap: space[2] },
        chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
        month: { gap: space[2] },
        monthTitle: { marginTop: space[2], textTransform: 'uppercase', letterSpacing: 0.5 },
    });

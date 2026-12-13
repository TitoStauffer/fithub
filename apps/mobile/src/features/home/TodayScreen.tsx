import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { ActivePlan, ClientProfile, MealPlanToday } from '../../lib/api';
import {
    Alert,
    Button,
    Card,
    type ColorRoles,
    EmptyState,
    Illustration,
    radius,
    Screen,
    Skeleton,
    space,
    Text,
    useStyles,
} from '../../ui';
import { borderWidth, minTouchTarget, pressedOpacity } from '../../ui/theme';
import type { MealsApi } from '../meals/mealsApi';
import { messageOf } from '../profile/profileApi';
import { periodStart, type ProgressApi } from '../progress/progressApi';
import { formatKg, newSessionId, type HistoryApi, type WorkoutsApi } from '../workouts/workoutsApi';
import {
    featuredPlan,
    greeting,
    lastLoads,
    lastWorkoutText,
    mealDetail,
    mealTimeline,
    nextWorkout,
    trainedDays,
    WEEKDAY_LETTERS,
    WEEKDAY_NAMES,
    weekDays,
    workoutLines,
    workoutPhrase,
    type WorkoutLine,
    type MealState,
    type TimelineMeal,
} from './today';

/** Desenho que o leitor de tela pula; o texto ao lado já diz o mesmo. */
const decorative = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
} as const;

interface Week {
    trained: Set<string>;
    dietPercent?: number;
}

/** O resumo do treino (DEV-0251): a carga da última vez de cada exercício e quando foi o último treino. */
interface Recent {
    loads: Record<string, number>;
    lastWorkout: string;
}

/**
 * Aba Hoje (DEV-0197): responde "o que eu faço agora?". Saudação, o cartão do próximo treino no destaque, as refeições
 * de hoje em linha do tempo e a semana em bolinhas, como o Tito escolheu em desenho lado a lado.
 */
export function TodayScreen({
    profile,
    workouts,
    meals,
    history,
    progress,
    statusBanner,
    healthCard,
    onOpenSession,
    onOpenWorkout,
    onLogMeal,
    onBuildOwnPlan,
    onAcceptInvitation,
    now = () => new Date(),
    newId = newSessionId,
}: {
    profile: ClientProfile;
    workouts: WorkoutsApi;
    meals: MealsApi;
    history: HistoryApi;
    progress: ProgressApi;
    /** Aviso de serviço fora do ar; só aparece quando o app não alcança o FitHub. */
    statusBanner?: ReactNode;
    /** O cartão "Seu dia" (DEV-0323), logo depois do treino e antes das refeições; fora com a área em construção desligada. */
    healthCard?: ReactNode;
    onOpenSession: (sessionId: string) => void;
    /** O treino de hoje completo, com os exercícios. */
    onOpenWorkout: () => void;
    onLogMeal: (today: MealPlanToday, position: number) => void;
    onBuildOwnPlan: () => void;
    onAcceptInvitation: () => void;
    now?: () => Date;
    newId?: () => string;
}) {
    const styles = useStyles(makeStyles);
    const [plans, setPlans] = useState<ActivePlan[]>();
    // `null` é "sem plano alimentar"; `undefined`, ainda não carregado.
    const [mealPlan, setMealPlan] = useState<MealPlanToday | null>();
    const [week, setWeek] = useState<Week>();
    const [recent, setRecent] = useState<Recent>();
    const [error, setError] = useState<string>();
    const [starting, setStarting] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const today = now();
    const days = weekDays(today);

    // O treino e as refeições vêm de serviços diferentes: um fora do ar não esconde o outro.
    useEffect(() => {
        let active = true;
        void Promise.allSettled([workouts.activePlans(), meals.today()]).then(([foundPlans, foundMeals]) => {
            if (!active) return;
            if (foundPlans.status === 'fulfilled') setPlans(foundPlans.value);
            if (foundMeals.status === 'fulfilled') setMealPlan(foundMeals.value);
            const failure = [foundPlans, foundMeals].find((result) => result.status === 'rejected');
            if (failure) setError(messageOf(failure.reason));
        });
        return () => {
            active = false;
        };
    }, [workouts, meals, attempt]);

    // A semana é complemento: se a leitura falhar, o cartão fica de fora e o resto da tela segue.
    const monday = days[0] ?? '';
    useEffect(() => {
        let active = true;
        // O resumo do treino usa a mesma página do histórico e a evolução das últimas 12 semanas (DEV-0251); falhar
        // um deles tira só a parte dele.
        void Promise.allSettled([
            history.history(0),
            progress.diet(monday),
            progress.training(periodStart(today, 12)),
        ]).then(([page, diet, training]) => {
            if (!active) return;
            const sessions = page.status === 'fulfilled' ? (page.value?.items ?? []) : undefined;
            setWeek(
                sessions && diet.status === 'fulfilled'
                    ? {
                          trained: trainedDays(sessions, weekOf(monday)),
                          dietPercent: diet.value?.adherence?.percent,
                      }
                    : undefined,
            );
            setRecent(
                sessions
                    ? {
                          loads: lastLoads(training.status === 'fulfilled' ? training.value : undefined),
                          lastWorkout: lastWorkoutText(sessions, today),
                      }
                    : undefined,
            );
        });
        return () => {
            active = false;
        };
        // `today` muda a cada render; o dia que importa já está em `monday`.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [history, progress, monday, attempt]);

    const retry = () => {
        setError(undefined);
        setAttempt((current) => current + 1);
    };

    const plan = plans ? featuredPlan(plans) : undefined;
    const loading = plans === undefined && mealPlan === undefined && !error;

    const start = async (chosen: ActivePlan) => {
        setStarting(true);
        try {
            const session = await workouts.start(chosen.planId ?? '', newId());
            onOpenSession(session.id ?? '');
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            setStarting(false);
        }
    };

    const noPlan = plans !== undefined && plans.length === 0;
    const noMeals = mealPlan !== undefined && !mealPlan?.plan;

    return (
        <Screen title="Hoje">
            {statusBanner}
            <View style={styles.greeting}>
                <Text variant="display" accessibilityRole="header">
                    {greeting(today, profile.name)}
                </Text>
                {workoutPhrase(plan) ? <Text color="textSecondary">{workoutPhrase(plan)}</Text> : null}
            </View>

            {error ? (
                <>
                    <Alert>{error}</Alert>
                    <Button onPress={retry}>Tentar de novo</Button>
                </>
            ) : null}

            {loading ? <Loading /> : null}

            {plan ? (
                <WorkoutCard
                    plan={plan}
                    lines={workoutLines(plan, recent?.loads ?? {})}
                    lastWorkout={recent?.lastWorkout}
                    starting={starting}
                    onStart={() => void start(plan)}
                    onContinue={() => onOpenSession(plan.openSessionId ?? '')}
                    onOpenWorkout={onOpenWorkout}
                />
            ) : noPlan ? (
                <EmptyState
                    illustration={<Illustration name="workout" />}
                    title="Sem ficha ainda."
                    message="Quando seu personal publicar, ela aparece aqui. Você também pode montar a sua."
                    action={{ label: 'Montar minha ficha', onPress: onBuildOwnPlan }}
                />
            ) : null}

            {healthCard}

            {mealPlan !== undefined ? (
                <View style={styles.section}>
                    <Text variant="subtitle" accessibilityRole="header">
                        Refeições de hoje
                    </Text>
                    {mealPlan?.plan ? (
                        <MealTimeline
                            meals={mealTimeline(mealPlan)}
                            onPress={(position) => onLogMeal(mealPlan, position)}
                        />
                    ) : (
                        <Card>
                            <Text color="textSecondary">
                                Sem plano alimentar ainda. Quando sua nutricionista publicar, ele aparece
                                aqui.
                            </Text>
                        </Card>
                    )}
                </View>
            ) : null}

            {noPlan || noMeals ? (
                <Button variant="quiet" onPress={onAcceptInvitation}>
                    Aceitar convite
                </Button>
            ) : null}

            {week ? <WeekCard days={days} today={days[(today.getDay() + 6) % 7] ?? ''} week={week} /> : null}
        </Screen>
    );
}

/** Esqueleto no lugar do cartão do treino e das refeições, com o carregamento anunciado ao leitor de tela. */
function Loading() {
    return (
        <>
            <Text accessibilityLiveRegion="polite" color="textSecondary">
                Carregando seu dia…
            </Text>
            <Card>
                <Skeleton width="40%" />
                <Skeleton width="70%" lines={2} />
                <Skeleton lines={2} />
            </Card>
            <Card>
                <Skeleton width="60%" />
                <Skeleton width="50%" />
                <Skeleton width="55%" />
            </Card>
        </>
    );
}

function WorkoutCard({
    plan,
    lines,
    lastWorkout,
    starting,
    onStart,
    onContinue,
    onOpenWorkout,
}: {
    plan: ActivePlan;
    lines: WorkoutLine[];
    lastWorkout?: string;
    starting: boolean;
    onStart: () => void;
    onContinue: () => void;
    onOpenWorkout: () => void;
}) {
    const styles = useStyles(makeStyles);
    const { letter, name, exercises } = nextWorkout(plan);
    const label = [letter ? `Treino ${letter}` : 'Próximo treino', name.toLocaleLowerCase('pt-BR')]
        .filter(Boolean)
        .join(' · ');
    return (
        <View style={styles.workout} accessibilityLabel={`Próximo treino, ficha ${plan.name ?? ''}`}>
            <Text variant="secondary" color="onAccent">
                {label}
            </Text>
            <Text variant="subtitle" color="onAccent">
                {plan.name}
            </Text>
            {/* De quem é a ficha (DEV-0212); a própria do aluno não tem profissional. */}
            {plan.professionalName ? (
                <Text variant="secondary" color="onAccent">
                    {`com ${plan.professionalName}`}
                </Text>
            ) : null}
            <Text variant="secondary" color="onAccent">
                {exercises === 1 ? '1 exercício' : `${exercises} exercícios`}
            </Text>
            {lastWorkout ? (
                <Text variant="secondary" color="onAccent">
                    {lastWorkout}
                </Text>
            ) : null}
            {lines.length > 0 ? (
                <View style={styles.exercises}>
                    {lines.map((line) => (
                        <View
                            key={line.key}
                            style={styles.exercise}
                            accessible
                            accessibilityLabel={[
                                line.name,
                                line.sets,
                                line.lastLoadKg === undefined
                                    ? ''
                                    : `última vez ${formatKg(line.lastLoadKg)}`,
                            ]
                                .filter(Boolean)
                                .join(', ')}
                        >
                            <View style={styles.exerciseName}>
                                <Text variant="bodyStrong" color="onAccent">
                                    {line.name}
                                </Text>
                                {line.sets ? (
                                    <Text variant="secondary" color="onAccent">
                                        {line.sets}
                                    </Text>
                                ) : null}
                            </View>
                            {line.lastLoadKg === undefined ? null : (
                                <View style={styles.exerciseLast}>
                                    <Text variant="secondary" color="onAccent">
                                        última vez
                                    </Text>
                                    <Text variant="bodyStrong" color="onAccent" tabular>
                                        {formatKg(line.lastLoadKg)}
                                    </Text>
                                </View>
                            )}
                        </View>
                    ))}
                </View>
            ) : null}
            <View style={styles.workoutActions}>
                {plan.openSessionId ? (
                    <Button variant="inverse" onPress={onContinue}>
                        Continuar treino
                    </Button>
                ) : (
                    <Button variant="inverse" onPress={onStart} disabled={starting}>
                        {starting ? 'Começando…' : 'Começar treino'}
                    </Button>
                )}
                <Pressable
                    accessibilityRole="button"
                    onPress={onOpenWorkout}
                    style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}
                >
                    <Text variant="bodyStrong" color="onAccent">
                        Ver exercícios
                    </Text>
                </Pressable>
            </View>
        </View>
    );
}

/** Cor da bolinha de cada estado: cheia quando registrada, contorno quando ainda vai acontecer. */
const dotColors = (colors: ColorRoles): Record<MealState, { fill: string; ring: string }> => ({
    DONE: { fill: colors.success, ring: colors.success },
    PARTIAL: { fill: colors.surface, ring: colors.success },
    SKIPPED: { fill: colors.controlBorder, ring: colors.controlBorder },
    NEXT: { fill: colors.surface, ring: colors.accent },
    LATER: { fill: colors.surface, ring: colors.controlBorder },
});

function MealTimeline({ meals, onPress }: { meals: TimelineMeal[]; onPress: (position: number) => void }) {
    const styles = useStyles(makeStyles);
    const DOT = useStyles(dotColors);
    return (
        <Card style={styles.timeline}>
            {meals.map((meal, index) => {
                const detail = mealDetail(meal);
                const next = meal.state === 'NEXT';
                return (
                    <Pressable
                        key={meal.position}
                        accessibilityRole="button"
                        accessibilityLabel={detail ? `${meal.name}, ${detail}` : meal.name}
                        onPress={() => onPress(meal.position)}
                        style={({ pressed }) => [styles.meal, pressed ? styles.pressed : null]}
                    >
                        <View style={styles.rail} {...decorative}>
                            <View
                                testID={`dot-${meal.state}`}
                                style={[
                                    styles.dot,
                                    {
                                        backgroundColor: DOT[meal.state].fill,
                                        borderColor: DOT[meal.state].ring,
                                    },
                                ]}
                            />
                            {index < meals.length - 1 ? <View style={styles.line} /> : null}
                        </View>
                        <View style={styles.mealText}>
                            <Text variant={next ? 'bodyStrong' : 'body'}>{meal.name}</Text>
                            {detail ? (
                                <Text variant="secondary" color={next ? 'accentText' : 'textSecondary'}>
                                    {detail}
                                </Text>
                            ) : null}
                        </View>
                    </Pressable>
                );
            })}
        </Card>
    );
}

function WeekCard({ days, today, week }: { days: string[]; today: string; week: Week }) {
    const styles = useStyles(makeStyles);
    const count = week.trained.size;
    const summary = count === 1 ? '1 treino na semana' : `${count} treinos na semana`;
    const trainedNames = days
        .filter((day) => week.trained.has(day))
        .map((day) => WEEKDAY_NAMES[days.indexOf(day)]);
    return (
        <Card>
            <Text variant="subtitle" accessibilityRole="header">
                Sua semana
            </Text>
            <View
                style={styles.week}
                accessible
                accessibilityLabel={
                    trainedNames.length
                        ? `${summary}: ${trainedNames.join(', ')}`
                        : 'Nenhum treino na semana ainda'
                }
            >
                {days.map((day, index) => {
                    const done = week.trained.has(day);
                    return (
                        <View key={day} style={styles.weekDay} {...decorative}>
                            <View
                                testID={done ? 'week-done' : day === today ? 'week-today' : 'week-rest'}
                                style={[
                                    styles.weekDot,
                                    done
                                        ? styles.weekDone
                                        : day === today
                                          ? styles.weekToday
                                          : styles.weekRest,
                                ]}
                            />
                            <Text variant="caption" color="textSecondary">
                                {WEEKDAY_LETTERS[index]}
                            </Text>
                        </View>
                    );
                })}
            </View>
            <Text color="textSecondary">{summary}</Text>
            {week.dietPercent !== undefined ? (
                <Text color="textSecondary">Dieta: {Math.round(week.dietPercent)}% das refeições feitas</Text>
            ) : null}
        </Card>
    );
}

/** Os sete dias a partir da segunda (aaaa-mm-dd), sem depender do array recriado a cada render. */
function weekOf(monday: string): string[] {
    const [year = 0, month = 1, date = 1] = monday.split('-').map(Number);
    return weekDays(new Date(year, month - 1, date));
}

const DOT_SIZE = space[3];
const WEEK_DOT = space[6] + space[1];

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        greeting: { gap: space[1] },
        section: { gap: space[2] },
        workout: {
            backgroundColor: colors.accent,
            borderRadius: radius.lg,
            padding: space[4],
            gap: space[1],
        },
        workoutActions: { marginTop: space[3], gap: space[1] },
        exercises: { marginTop: space[2], gap: space[2] },
        exercise: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
        exerciseName: { flex: 1 },
        exerciseLast: { alignItems: 'flex-end' },
        link: { minHeight: minTouchTarget, alignItems: 'center', justifyContent: 'center' },
        pressed: { opacity: pressedOpacity },
        timeline: { gap: 0 },
        meal: { flexDirection: 'row', gap: space[3], minHeight: minTouchTarget },
        rail: { alignItems: 'center', width: DOT_SIZE },
        dot: {
            width: DOT_SIZE,
            height: DOT_SIZE,
            borderRadius: radius.full,
            borderWidth: borderWidth.focus,
            marginTop: space[1] + space[1] / 2,
        },
        line: {
            flex: 1,
            width: borderWidth.focus,
            backgroundColor: colors.divider,
            marginVertical: space[1],
        },
        mealText: { flex: 1, paddingBottom: space[3] },
        week: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: space[2] },
        weekDay: { alignItems: 'center', gap: space[1] },
        weekDot: { width: WEEK_DOT, height: WEEK_DOT, borderRadius: radius.full },
        weekDone: { backgroundColor: colors.accent },
        weekToday: { borderWidth: borderWidth.focus, borderColor: colors.accent },
        weekRest: { backgroundColor: colors.divider },
    });

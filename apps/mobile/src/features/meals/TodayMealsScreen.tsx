import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Meal, MealItem, MealLog, MealPlanToday, NutrientAmounts } from '../../lib/api';
import {
    Alert,
    Badge,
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
import { BackButton } from '../../ui/Button';
import { useIsFree } from '../plan/PlanProvider';
import { PlusNotice } from '../plan/PlusNotice';
import { messageOf } from '../profile/profileApi';
import { formatNumber } from '../progress/progressApi';
import {
    LOG_STATUS_LABELS,
    amountText,
    consumedToday,
    differenceText,
    macrosText,
    type MealsApi,
} from './mealsApi';

/** Desenho que o leitor de tela pula; o texto ao lado já diz o mesmo. */
const decorative = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Refeições de hoje (DEV-0089, FR-50), no visual da DEV-0199: o consumido estimado do dia em destaque, com as calorias
 * e uma barra por macro contra o plano (escolha do Tito); depois o plano alimentar publicado, com cada refeição na
 * ordem (horário e observação), os alimentos com a quantidade (ou a medida caseira), as alternativas com a diferença
 * de macros, os macros da refeição e o registro de hoje de cada refeição. No grátis, registrar refeição nova é do Plus
 * (DEV-0309): o aviso fica no lugar dos botões de registrar, e o registro já feito hoje continua corrigível.
 */
export function TodayMealsScreen({
    api,
    onLog,
    onDone,
}: {
    api: MealsApi;
    /** Leva ao registro da refeição (DEV-0090); sem ele, a tela só mostra. */
    onLog?: (today: MealPlanToday, mealPosition: number) => void;
    onDone: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [today, setToday] = useState<MealPlanToday | null>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);
    const free = useIsFree();

    useEffect(() => {
        let active = true;
        // Falha de conexão avisa, mas mantém na tela o que já tinha carregado (PRD §14).
        api.today().then(
            (found) => active && setToday(found),
            (failure) => active && setError(messageOf(failure)),
        );
        return () => {
            active = false;
        };
    }, [api, attempt]);

    const load = () => {
        setError(undefined);
        setAttempt((current) => current + 1);
    };

    if (today === undefined) {
        return (
            <Screen>
                {error ? (
                    <>
                        <Alert>{error}</Alert>
                        <Button onPress={load}>Tentar de novo</Button>
                    </>
                ) : (
                    <>
                        <Text accessibilityLiveRegion="polite" color="textSecondary">
                            Carregando suas refeições…
                        </Text>
                        <Card>
                            <Skeleton width="50%" lines={2} />
                            <Skeleton lines={3} />
                        </Card>
                        <Card>
                            <Skeleton width="60%" />
                            <Skeleton lines={2} />
                        </Card>
                    </>
                )}
                <BackButton onPress={onDone} />
            </Screen>
        );
    }

    const plan = today?.plan;
    const logs = today?.logs ?? [];
    return (
        <Screen title="Refeições de hoje">
            {error ? (
                <>
                    <Alert>{error}</Alert>
                    <Button onPress={load}>Tentar de novo</Button>
                </>
            ) : null}
            {!plan || !today ? (
                <EmptyState
                    illustration={<Illustration name="meals" />}
                    title="Você ainda não tem plano alimentar."
                    message="Quando a sua nutricionista publicar, ele aparece aqui, com as refeições do dia e as trocas de cada alimento."
                />
            ) : (
                <>
                    <ConsumedCard consumed={consumedToday(today)} planned={plan.day} />
                    <View style={styles.planHeader}>
                        <Text variant="subtitle">{plan.name}</Text>
                        {plan.note ? <Text color="textSecondary">{plan.note}</Text> : null}
                    </View>
                    {onLog && free ? (
                        <PlusNotice>
                            Registrar as refeições do plano, com as trocas e a foto do prato.
                        </PlusNotice>
                    ) : null}
                    {(plan.meals ?? []).map((meal) => {
                        const log = logs.find((each) => each.mealPosition === meal.position);
                        // No grátis, só o registro de hoje se corrige; a refeição sem registro fica sem o botão.
                        const canLog = onLog && (log || !free);
                        return (
                            <MealCard
                                key={meal.position}
                                meal={meal}
                                log={log}
                                onLog={canLog ? () => onLog(today, meal.position ?? 0) : undefined}
                            />
                        );
                    })}
                </>
            )}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

/** Número inteiro com ponto de milhar, sem Intl (nem todo motor do aparelho traz pt-BR): 2100 vira "2.100". */
function thousands(value: number): string {
    return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const MACROS = [
    { key: 'proteinG', label: 'Proteína' },
    { key: 'carbsG', label: 'Carboidrato' },
    { key: 'fatG', label: 'Gordura' },
] as const;

/** O consumido estimado do dia em destaque, com as calorias e uma barra por macro contra o plano. */
function ConsumedCard({
    consumed,
    planned,
}: {
    consumed: ReturnType<typeof consumedToday>;
    planned: NutrientAmounts | undefined;
}) {
    const styles = useStyles(makeStyles);
    return (
        <Card accessibilityLabel="Consumido hoje">
            <View>
                <View style={styles.kcal}>
                    <Text variant="display" color="accentText" tabular>
                        {thousands(consumed.energyKcal)}
                    </Text>
                    <Text color="textSecondary">de {thousands(planned?.energyKcal ?? 0)} kcal</Text>
                </View>
                <Text variant="secondary" color="textSecondary">
                    Estimado pelo que você marcou hoje
                </Text>
            </View>
            {MACROS.map(({ key, label }) => {
                const goal = planned?.[key] ?? 0;
                const share = goal > 0 ? Math.min(consumed[key] / goal, 1) : 0;
                return (
                    <View key={key} style={styles.macro}>
                        <Text variant="secondary" color="textSecondary" tabular>
                            {label} {formatNumber(consumed[key])} / {formatNumber(goal)} g
                        </Text>
                        <View style={styles.track} testID={`bar-${key}`} {...decorative}>
                            <View style={[styles.fill, { width: `${Math.round(share * 100)}%` }]} />
                        </View>
                    </View>
                );
            })}
        </Card>
    );
}

function MealCard({ meal, log, onLog }: { meal: Meal; log: MealLog | undefined; onLog?: () => void }) {
    const styles = useStyles(makeStyles);
    const status = log ? (LOG_STATUS_LABELS[log.status ?? ''] ?? log.status ?? '') : undefined;
    return (
        <Card accessibilityLabel={`Refeição ${meal.name}`}>
            <View style={styles.mealHeader}>
                <View style={styles.mealTitle}>
                    <Text variant="subtitle">
                        {meal.suggestedTime ? `${meal.suggestedTime} · ` : ''}
                        {meal.name}
                    </Text>
                    {meal.note ? <Text color="textSecondary">{meal.note}</Text> : null}
                </View>
                <View accessibilityLiveRegion="polite">
                    <Badge tone={log ? 'accent' : 'neutral'}>
                        {status ? `Registrada hoje: ${status}` : 'Ainda não registrada'}
                    </Badge>
                </View>
            </View>
            {(meal.items ?? []).map((item, index) => (
                <ItemLine key={`${item.foodId}-${index}`} item={item} />
            ))}
            <Text variant="secondary" color="textSecondary">
                Total da refeição: {macrosText(meal.total)}
            </Text>
            {onLog ? (
                <Button variant={log ? 'secondary' : 'primary'} onPress={onLog}>
                    {log ? 'Corrigir registro' : 'Registrar refeição'}
                </Button>
            ) : null}
        </Card>
    );
}

function ItemLine({ item }: { item: MealItem }) {
    const styles = useStyles(makeStyles);
    return (
        <View style={styles.item}>
            <Text variant="bodyStrong">
                {item.foodName} — {amountText(item)}
            </Text>
            <Text variant="secondary" color="textSecondary">
                {macrosText(item.nutrients)}
            </Text>
            {(item.alternatives ?? []).map((alternative, index) => (
                <Text key={`${alternative.foodId}-${index}`} variant="secondary" color="textSecondary">
                    {index === 0 ? 'Ou' : 'Ou ainda'}: {alternative.foodName} — {alternative.amount}{' '}
                    {alternative.baseUnit === 'ML' ? 'ml' : 'g'} ({differenceText(alternative.difference)})
                </Text>
            ))}
        </View>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        kcal: { flexDirection: 'row', alignItems: 'baseline', gap: space[2], flexWrap: 'wrap' },
        macro: { gap: space[1] },
        track: {
            height: space[2],
            borderRadius: radius.full,
            backgroundColor: colors.divider,
            overflow: 'hidden',
        },
        fill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.accent },
        planHeader: { gap: space[1] },
        mealHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
        mealTitle: { flex: 1, gap: space[1] },
        item: { gap: space[1] },
    });

import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Meal, MealItem, MealLog, MealPlanToday } from '../../lib/api';
import { Alert, Button, Card, EmptyState, Screen, Skeleton, space, Text } from '../../ui';
import { messageOf } from '../profile/profileApi';
import { LOG_STATUS_LABELS, amountText, differenceText, macrosText, type MealsApi } from './mealsApi';

/**
 * Refeições de hoje (DEV-0089, FR-50): o plano alimentar publicado, com cada refeição na ordem (horário e observação),
 * os alimentos com a quantidade (ou a medida caseira), as alternativas com a diferença de macros, os macros da
 * refeição e do dia e o registro de hoje de cada refeição.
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
    const [today, setToday] = useState<MealPlanToday | null>();
    const [error, setError] = useState<string>();
    const [attempt, setAttempt] = useState(0);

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
                        <Skeleton lines={4} />
                    </>
                )}
                <Button variant="quiet" onPress={onDone}>
                    Voltar
                </Button>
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
            {!plan ? (
                <EmptyState
                    title="Você ainda não tem plano alimentar."
                    message="Quando a sua nutricionista publicar, ele aparece aqui."
                />
            ) : (
                <>
                    <Text variant="subtitle">{plan.name}</Text>
                    {plan.note ? <Text color="textSecondary">{plan.note}</Text> : null}
                    {(plan.meals ?? []).map((meal) => (
                        <MealCard
                            key={meal.position}
                            meal={meal}
                            log={logs.find((each) => each.mealPosition === meal.position)}
                            onLog={onLog && today ? () => onLog(today, meal.position ?? 0) : undefined}
                        />
                    ))}
                    <Text variant="bodyStrong">Total do dia: {macrosText(plan.day)}</Text>
                </>
            )}
            <Button variant="quiet" onPress={onDone}>
                Voltar
            </Button>
        </Screen>
    );
}

function MealCard({ meal, log, onLog }: { meal: Meal; log: MealLog | undefined; onLog?: () => void }) {
    return (
        <Card accessibilityLabel={`Refeição ${meal.name}`}>
            <Text variant="subtitle">
                {meal.suggestedTime ? `${meal.suggestedTime} · ` : ''}
                {meal.name}
            </Text>
            {meal.note ? <Text color="textSecondary">{meal.note}</Text> : null}
            {(meal.items ?? []).map((item, index) => (
                <ItemLine key={`${item.foodId}-${index}`} item={item} />
            ))}
            <Text variant="secondary">Total da refeição: {macrosText(meal.total)}</Text>
            <Text
                accessibilityLiveRegion="polite"
                variant="secondary"
                color={log ? 'success' : 'textSecondary'}
            >
                {log
                    ? `Registrada hoje: ${LOG_STATUS_LABELS[log.status ?? ''] ?? log.status}`
                    : 'Ainda não registrada'}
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
    return (
        <View style={styles.item}>
            <Text>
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

const styles = StyleSheet.create({ item: { gap: space[1] / 2 } });

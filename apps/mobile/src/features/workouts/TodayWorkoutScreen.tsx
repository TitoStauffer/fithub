import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import type { ActivePlan, ClientExercise, ClientWorkoutItem } from '../../lib/api';
import { messageOf } from '../profile/profileApi';
import {
    Alert,
    Button,
    type ColorRoles,
    EmptyState,
    Illustration,
    radius,
    Screen,
    space,
    Text,
    useStyles,
} from '../../ui';
import { BackButton } from '../../ui/Button';
import { ExerciseMedia, hostedGifUrl, videoUrl } from './ExerciseMedia';
import {
    formatDate,
    formatKg,
    newSessionId,
    setsAndReps,
    TECHNIQUE_LABELS,
    type WorkoutsApi,
} from './workoutsApi';

/**
 * Treino de hoje (DEV-0070, FR-47): cada ficha ativa (a do personal e, se houver, a própria) com o próximo treino da
 * sequência e a prescrição de cada exercício. A mídia abre fora do app, pelo link. "Começar treino" inicia a sessão
 * com o id gerado no aparelho; com sessão aberta, a ficha mostra "Continuar treino".
 */
export function TodayWorkoutScreen({
    api,
    onOpenSession,
    onBuildOwnPlan,
    openUrl = (url) => Linking.openURL(url),
    newId = newSessionId,
    onDone,
}: {
    api: WorkoutsApi;
    /** Leva ao registro das séries (DEV-0071); sem ele, a tela só avisa que o treino começou. */
    onOpenSession?: (sessionId: string, planId: string) => void;
    /** Leva ao editor da ficha própria (DEV-0073), pelo convite de quem não tem ficha. */
    onBuildOwnPlan?: () => void;
    openUrl?: (url: string) => Promise<unknown>;
    newId?: () => string;
    onDone: () => void;
}) {
    const [plans, setPlans] = useState<ActivePlan[]>();
    const [error, setError] = useState<string>();
    const [notice, setNotice] = useState<string>();
    const [starting, setStarting] = useState<string>();

    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let active = true;
        // Falha de conexão avisa, mas mantém na tela o que já tinha carregado (PRD §14).
        api.activePlans().then(
            (found) => active && setPlans(found),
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

    const open = (sessionId: string, planId: string) => {
        if (onOpenSession) onOpenSession(sessionId, planId);
        else setNotice('Treino iniciado. O registro das séries chega na próxima versão do app.');
    };

    const start = async (plan: ActivePlan) => {
        const planId = plan.planId ?? '';
        setStarting(planId);
        setNotice(undefined);
        try {
            const session = await api.start(planId, newId());
            setPlans((current) =>
                current?.map((each) =>
                    each.planId === planId ? { ...each, openSessionId: session.id } : each,
                ),
            );
            open(session.id ?? '', planId);
        } catch (failure) {
            setError(messageOf(failure));
        } finally {
            setStarting(undefined);
        }
    };

    if (plans === undefined) {
        return (
            <Screen>
                {error ? (
                    <>
                        <Alert>{error}</Alert>
                        <Button onPress={load}>Tentar de novo</Button>
                    </>
                ) : (
                    <Text accessibilityLiveRegion="polite" color="textSecondary">
                        Carregando seu treino…
                    </Text>
                )}
                <BackButton onPress={onDone} />
            </Screen>
        );
    }

    return (
        <Screen title="Treino de hoje">
            {error ? (
                <>
                    <Alert>{error}</Alert>
                    <Button onPress={load}>Tentar de novo</Button>
                </>
            ) : null}
            {notice ? <Text accessibilityLiveRegion="polite">{notice}</Text> : null}
            {plans.length === 0 ? (
                <EmptyState
                    illustration={<Illustration name="workout" />}
                    title="Você ainda não tem ficha de treino."
                    message="Peça a ficha ao seu personal, ou monte a sua própria."
                    action={
                        onBuildOwnPlan ? { label: 'Montar minha ficha', onPress: onBuildOwnPlan } : undefined
                    }
                />
            ) : (
                plans.map((plan) => (
                    <PlanCard
                        key={plan.planId}
                        plan={plan}
                        starting={starting === plan.planId}
                        onStart={() => void start(plan)}
                        onContinue={() => open(plan.openSessionId ?? '', plan.planId ?? '')}
                        openUrl={openUrl}
                    />
                ))
            )}
            <BackButton onPress={onDone} />
        </Screen>
    );
}

function PlanCard({
    plan,
    starting,
    onStart,
    onContinue,
    openUrl,
}: {
    plan: ActivePlan;
    starting: boolean;
    onStart: () => void;
    onContinue: () => void;
    openUrl: (url: string) => Promise<unknown>;
}) {
    const styles = useStyles(makeStyles);
    const division = plan.divisions?.find((each) => each.position === plan.nextDivision);
    const title = `Próximo: Treino ${plan.nextDivisionLetter ?? ''}`;
    return (
        <View style={styles.card} accessibilityLabel={`Ficha ${plan.name ?? ''}`}>
            <Text variant="subtitle">{plan.name}</Text>
            {plan.expired ? (
                <Text accessibilityRole="alert" color="accentText">
                    Esta ficha venceu em {formatDate(plan.expiresOn)}. Você continua treinando nela; peça a
                    nova ao seu personal.
                </Text>
            ) : null}
            <Text variant="bodyStrong" accessibilityRole="header">
                {division?.name ? `${title} — ${division.name}` : title}
            </Text>
            {(division?.items ?? []).map((item, index) => (
                <ExerciseRow key={`${item.exercise?.id ?? ''}-${index}`} item={item} openUrl={openUrl} />
            ))}
            {plan.openSessionId ? (
                <Button variant="primary" onPress={onContinue}>
                    Continuar treino
                </Button>
            ) : (
                <Button variant="primary" onPress={onStart} disabled={starting}>
                    {starting ? 'Começando…' : 'Começar treino'}
                </Button>
            )}
        </View>
    );
}

/** Na lista o GIF vai menor, ao lado do nome; na sessão, no tamanho dele. */
const LIST_MEDIA_SIZE = 96;

function ExerciseRow({
    item,
    openUrl,
}: {
    item: ClientWorkoutItem;
    openUrl: (url: string) => Promise<unknown>;
}) {
    const styles = useStyles(makeStyles);
    const name = item.exercise?.name ?? 'Exercício';
    const details = [
        setsAndReps(item),
        item.loadKg != null ? `carga sugerida ${formatKg(item.loadKg)}` : null,
        item.restSeconds != null ? `descanso ${item.restSeconds} s` : null,
        item.technique ? TECHNIQUE_LABELS[item.technique] : null,
    ].filter(Boolean);
    const alternatives = (item.alternatives ?? []).map((alternative) => alternative.name).filter(Boolean);
    const video = videoUrl(item.exercise?.mediaUrl);
    return (
        <View style={styles.exercise} accessibilityLabel={name}>
            <View style={styles.exerciseHeader}>
                <ExerciseMedia exercise={item.exercise} size={LIST_MEDIA_SIZE} />
                <View style={styles.exerciseText}>
                    <Text variant="bodyStrong">{name}</Text>
                    <Text>{details.join(' · ')}</Text>
                </View>
            </View>
            {item.note ? <Text>Observação: {item.note}</Text> : null}
            {alternatives.length > 0 ? <Text>Alternativas: {alternatives.join(', ')}</Text> : null}
            {video ? <Button onPress={() => void openUrl(video)}>Ver vídeo de {name}</Button> : null}
            <Credit exercise={item.exercise} />
        </View>
    );
}

/**
 * Crédito do texto do exercício importado (ADR-010): fonte, licença e autor. O da mídia fica junto do GIF, e só no
 * link de fora (wger) vem aqui.
 */
function Credit({ exercise }: { exercise?: ClientExercise }) {
    const attribution = exercise?.attribution;
    if (!attribution) return null;
    const media =
        attribution.mediaAuthor && attribution.mediaLicense && !hostedGifUrl(exercise?.mediaUrl)
            ? ` Mídia: ${attribution.mediaAuthor} (${attribution.mediaLicense}).`
            : '';
    return (
        <Text variant="caption" color="textSecondary">
            Fonte: {attribution.source} ({attribution.license}), por {attribution.author}.{media}
        </Text>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space[4], gap: space[3] },
        exercise: { gap: space[1], paddingVertical: space[1] },
        exerciseHeader: { flexDirection: 'row', gap: space[3], alignItems: 'flex-start' },
        exerciseText: { flex: 1, gap: space[1] },
    });

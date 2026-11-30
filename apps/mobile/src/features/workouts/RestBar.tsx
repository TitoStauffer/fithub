import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type ColorRoles, radius, space, Text, useStyles } from '../../ui';
import { minTouchTarget, pressedOpacity } from '../../ui/theme';

/** Quanto o "+15 s" acrescenta ao descanso. */
export const EXTRA_REST_MS = 15_000;

/** Vibração leve do fim do descanso; no Jest e onde o aparelho não vibra, não faz nada. */
export function restEndedHaptic(): void {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}

/** Segundos como "1:05". */
export function clockText(totalSeconds: number): string {
    const seconds = Math.max(0, Math.ceil(totalSeconds));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Cronômetro de descanso (DEV-0198): começa com o descanso prescrito ao concluir a série, aceita "+15 s" e "pular", e
 * vibra de leve no fim. O tempo é calculado pelo relógio, não pela soma dos intervalos, então não atrasa se o aparelho
 * segurar o intervalo.
 */
export function useRestTimer({
    clock = Date.now,
    onEnd = restEndedHaptic,
}: { clock?: () => number; onEnd?: () => void } = {}) {
    const [endsAt, setEndsAt] = useState<number>();
    const [now, setNow] = useState(clock);

    useEffect(() => {
        if (endsAt === undefined) return;
        // O intervalo para no fim: até o React aplicar o novo estado, outro tique viria e vibraria de novo.
        const tick = () => {
            const current = clock();
            setNow(current);
            if (current >= endsAt) {
                clearInterval(interval);
                setEndsAt(undefined);
                onEnd();
            }
        };
        const interval = setInterval(tick, 250);
        return () => clearInterval(interval);
    }, [endsAt, clock, onEnd]);

    const start = useCallback(
        (seconds: number) => {
            const current = clock();
            setNow(current);
            setEndsAt(seconds > 0 ? current + seconds * 1000 : undefined);
        },
        [clock],
    );

    return {
        running: endsAt !== undefined,
        remainingSeconds: endsAt === undefined ? 0 : (endsAt - now) / 1000,
        start,
        addExtra: () => setEndsAt((current) => (current === undefined ? current : current + EXTRA_REST_MS)),
        skip: () => setEndsAt(undefined),
    };
}

/** A barra do descanso, embaixo da tela, com o treino visível em cima (escolha do Tito na DEV-0198). */
export function RestBar({
    remainingSeconds,
    onAddExtra,
    onSkip,
}: {
    remainingSeconds: number;
    onAddExtra: () => void;
    onSkip: () => void;
}) {
    const styles = useStyles(makeStyles);
    const time = clockText(remainingSeconds);
    return (
        <View style={styles.bar} testID="rest-bar">
            <View
                style={styles.time}
                accessible
                accessibilityRole="timer"
                accessibilityLabel={`Descanso: ${time}`}
            >
                <Text variant="caption" color="surface">
                    Descanso
                </Text>
                <Text variant="title" color="surface" tabular>
                    {time}
                </Text>
            </View>
            <BarButton label="+15 s" accessibilityLabel="Mais 15 segundos de descanso" onPress={onAddExtra} />
            <BarButton label="Pular" accessibilityLabel="Pular o descanso" onPress={onSkip} />
        </View>
    );
}

function BarButton({
    label,
    accessibilityLabel,
    onPress,
}: {
    label: string;
    accessibilityLabel: string;
    onPress: () => void;
}) {
    const styles = useStyles(makeStyles);
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={onPress}
            style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}
        >
            <Text variant="bodyStrong" color="accentSoft">
                {label}
            </Text>
        </Pressable>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        bar: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[2],
            backgroundColor: colors.text,
            borderRadius: radius.md,
            paddingVertical: space[2],
            paddingHorizontal: space[4],
            marginHorizontal: space[4],
            marginBottom: space[2],
        },
        time: { flex: 1 },
        button: {
            minHeight: minTouchTarget,
            minWidth: minTouchTarget,
            paddingHorizontal: space[2],
            alignItems: 'center',
            justifyContent: 'center',
        },
        pressed: { opacity: pressedOpacity },
    });

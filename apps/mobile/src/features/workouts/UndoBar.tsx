import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { type ColorRoles, radius, space, Text, useStyles } from '../../ui';
import { minTouchTarget, pressedOpacity } from '../../ui/theme';

/** Quanto tempo o "Desfazer" fica na tela depois do registro (DEV-0340). */
export const UNDO_MS = 5_000;

/**
 * O aviso do registro com "Desfazer" (DEV-0340), no lugar de diálogos de confirmação: fica uns 5 s embaixo, em cima da
 * barra do descanso, e some sozinho. Cada aviso novo recomeça a contagem.
 */
export function UndoBar({
    message,
    token,
    disabled,
    onUndo,
    onDismiss,
}: {
    message: string;
    /** Muda a cada registro, para a contagem recomeçar mesmo com o mesmo texto. */
    token: number;
    /** Com outro registro ou exclusão em andamento, o "Desfazer" espera. */
    disabled: boolean;
    onUndo: () => void;
    onDismiss: () => void;
}) {
    const styles = useStyles(makeStyles);

    // Só o aviso novo recomeça a contagem; o onDismiss novo a cada render não.
    const dismiss = useRef(onDismiss);
    useEffect(() => {
        dismiss.current = onDismiss;
    });
    useEffect(() => {
        const timer = setTimeout(() => dismiss.current(), UNDO_MS);
        return () => clearTimeout(timer);
    }, [token]);

    return (
        <View style={styles.bar} testID="undo-bar">
            <Text color="surface" style={styles.message} accessibilityLiveRegion="polite">
                {message}
            </Text>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Desfazer"
                disabled={disabled}
                onPress={onUndo}
                style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}
            >
                <Text variant="bodyStrong" color="accentSoft">
                    Desfazer
                </Text>
            </Pressable>
        </View>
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
            paddingVertical: space[1],
            paddingHorizontal: space[4],
            marginHorizontal: space[4],
            marginBottom: space[2],
        },
        message: { flex: 1 },
        button: {
            minHeight: minTouchTarget,
            minWidth: minTouchTarget,
            paddingHorizontal: space[2],
            alignItems: 'center',
            justifyContent: 'center',
        },
        pressed: { opacity: pressedOpacity },
    });

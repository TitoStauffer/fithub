import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from './Text';
import {
    borderWidth,
    colors,
    disabledOpacity,
    minTouchTarget,
    pressedOpacity,
    radius,
    space,
    type ColorRoles,
} from './theme';

/**
 * Principal: a ação da tela (uma por tela). Secundário: as outras ações. Destrutivo: o que apaga ou encerra.
 * Discreto: voltar, cancelar e atalhos.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'quiet';

const LABEL_COLOR: Record<ButtonVariant, keyof ColorRoles> = {
    primary: 'onAccent',
    secondary: 'accentText',
    destructive: 'onDanger',
    quiet: 'accentText',
};

export function Button({
    children,
    onPress,
    disabled,
    variant = 'secondary',
}: {
    children: ReactNode;
    onPress: () => void;
    disabled?: boolean;
    variant?: ButtonVariant;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(disabled) }}
            disabled={disabled}
            onPress={onPress}
            style={({ pressed }) => [
                styles.base,
                styles[variant],
                pressed ? styles.pressed : null,
                disabled ? styles.disabled : null,
            ]}
        >
            <Text variant="bodyStrong" color={LABEL_COLOR[variant]} style={styles.label}>
                {children}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    base: {
        minHeight: minTouchTarget,
        paddingHorizontal: space[5],
        paddingVertical: space[2],
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'stretch',
    },
    primary: { backgroundColor: colors.accent },
    secondary: {
        backgroundColor: colors.surface,
        borderWidth: borderWidth.control,
        borderColor: colors.divider,
    },
    destructive: { backgroundColor: colors.danger },
    quiet: { backgroundColor: 'transparent' },
    pressed: { opacity: pressedOpacity },
    disabled: { opacity: disabledOpacity },
    label: { textAlign: 'center' },
});

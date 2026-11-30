import { NavigationContext } from '@react-navigation/native';
import { useContext, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { Text } from './Text';
import {
    borderWidth,
    type ColorRoles,
    disabledOpacity,
    minTouchTarget,
    pressedOpacity,
    radius,
    space,
    useStyles,
} from './theme';

/**
 * Principal: a ação da tela (uma por tela). Secundário: as outras ações. Destrutivo: o que apaga ou encerra.
 * Discreto: voltar, cancelar e atalhos. Invertido: a ação principal dentro de um cartão no destaque (DEV-0197).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'quiet' | 'inverse';

const LABEL_COLOR: Record<ButtonVariant, keyof ColorRoles> = {
    primary: 'onAccent',
    secondary: 'accentText',
    destructive: 'onDanger',
    quiet: 'accentText',
    inverse: 'accentText',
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
    const styles = useStyles(makeStyles);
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

/**
 * "Voltar" no fim da tela. Dentro de uma pilha das abas (DEV-0196) ele some: lá valem a seta do cabeçalho e o gesto de
 * voltar do sistema. Fora dela (cadastro, testes de cada tela), continua.
 */
export function BackButton({
    onPress,
    disabled,
    label = 'Voltar',
}: {
    onPress: () => void;
    disabled?: boolean;
    label?: string;
}) {
    const navigation = useContext(NavigationContext);
    if (navigation) return null;
    return (
        <Button variant="quiet" onPress={onPress} disabled={disabled}>
            {label}
        </Button>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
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
        inverse: { backgroundColor: colors.surface },
        pressed: { opacity: pressedOpacity },
        disabled: { opacity: disabledOpacity },
        label: { textAlign: 'center' },
    });

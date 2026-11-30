import Check from 'lucide-react-native/icons/check';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { Text } from './Text';
import {
    borderWidth,
    type ColorRoles,
    iconSize,
    minTouchTarget,
    radius,
    space,
    textStyleOf,
    useColors,
    useStyles,
} from './theme';

/** Campo de texto com rótulo e a mensagem de erro logo abaixo, ligada para leitores de tela. */
export function Field({
    label,
    error,
    onFocus,
    onBlur,
    style,
    ...input
}: { label: string; error?: string } & Omit<TextInputProps, 'accessibilityLabel'>) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    const [focused, setFocused] = useState(false);
    return (
        <View style={styles.field}>
            <Text variant="secondary" style={styles.label}>
                {label}
            </Text>
            <TextInput
                accessibilityLabel={label}
                accessibilityHint={error}
                placeholderTextColor={colors.textSecondary}
                selectionColor={colors.accent}
                onFocus={(event) => {
                    setFocused(true);
                    onFocus?.(event);
                }}
                onBlur={(event) => {
                    setFocused(false);
                    onBlur?.(event);
                }}
                style={[
                    styles.input,
                    focused ? styles.inputFocused : null,
                    error ? styles.inputError : null,
                    style,
                ]}
                {...input}
            />
            {error ? (
                <Text variant="secondary" color="danger">
                    {error}
                </Text>
            ) : null}
        </View>
    );
}

/** Grupo de opções de escolha única ou múltipla, como pílulas selecionáveis. */
export function Choices<T extends string>({
    label,
    options,
    selected,
    onToggle,
    error,
}: {
    label: string;
    options: { value: T; label: string }[];
    selected: readonly T[];
    onToggle: (value: T) => void;
    error?: string;
}) {
    const styles = useStyles(makeStyles);
    return (
        <View style={styles.field} accessibilityLabel={label}>
            <Text variant="secondary" style={styles.label}>
                {label}
            </Text>
            <View style={styles.choices}>
                {options.map((option) => (
                    <Choice
                        key={option.value}
                        label={option.label}
                        checked={selected.includes(option.value)}
                        onPress={() => onToggle(option.value)}
                    />
                ))}
            </View>
            {error ? (
                <Text variant="secondary" color="danger">
                    {error}
                </Text>
            ) : null}
        </View>
    );
}

/**
 * Uma opção em pílula. Caixa de seleção por padrão; `radio` quando a tela monta o próprio grupo de escolha única
 * (como o "Como foi?" do registro da refeição).
 */
export function Choice({
    label,
    checked,
    onPress,
    role = 'checkbox',
}: {
    label: string;
    checked: boolean;
    onPress: () => void;
    role?: 'checkbox' | 'radio';
}) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    return (
        <Pressable
            accessibilityRole={role}
            accessibilityState={{ checked }}
            accessibilityLabel={label}
            onPress={onPress}
            style={[styles.choice, checked ? styles.choiceChecked : null]}
        >
            {/* A marca, além da cor, diz o que está escolhido. */}
            {checked ? (
                <Check
                    testID="choice-check"
                    size={iconSize.small}
                    color={colors.onAccentSoft}
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                />
            ) : null}
            <Text variant={checked ? 'bodyStrong' : 'body'} color={checked ? 'onAccentSoft' : 'text'}>
                {label}
            </Text>
        </Pressable>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        field: { gap: space[1], alignSelf: 'stretch' },
        label: { fontFamily: textStyleOf('bodyStrong').fontFamily },
        input: {
            ...textStyleOf('body'),
            color: colors.text,
            backgroundColor: colors.surface,
            minHeight: minTouchTarget,
            borderWidth: borderWidth.control,
            borderColor: colors.controlBorder,
            borderRadius: radius.sm,
            paddingHorizontal: space[3],
            paddingVertical: space[2],
        },
        // O anel de foco engrossa sem mexer no tamanho do campo: a borda cresce para dentro do espaçamento.
        inputFocused: {
            borderWidth: borderWidth.focus,
            borderColor: colors.accent,
            paddingHorizontal: space[3] - (borderWidth.focus - borderWidth.control),
            paddingVertical: space[2] - (borderWidth.focus - borderWidth.control),
        },
        inputError: { borderColor: colors.danger },
        choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
        choice: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[1],
            minHeight: minTouchTarget,
            paddingHorizontal: space[4],
            borderWidth: borderWidth.control,
            borderColor: colors.controlBorder,
            borderRadius: radius.full,
            backgroundColor: colors.surface,
        },
        choiceChecked: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
    });

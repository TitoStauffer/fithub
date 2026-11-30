import type { ThemePreference } from '@fithub/design-tokens';
import { StyleSheet, View } from 'react-native';

import { Card, Choice, space, Text, useTheme } from '../../ui';

/** As opções do tema, na ordem do Perfil (DEV-0219). */
export const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: 'De acordo com o aparelho' },
    { value: 'light', label: 'Claro' },
    { value: 'dark', label: 'Escuro' },
];

/**
 * A escolha do tema do app no Perfil (DEV-0219, decisão do Tito): claro, escuro ou de acordo com o aparelho, o padrão.
 * A escolha vale na hora e fica guardada no aparelho.
 */
export function ThemeChoice() {
    const { preference, setPreference } = useTheme();
    return (
        <Card>
            <Text variant="subtitle" accessibilityRole="header">
                Tema do app
            </Text>
            <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="Tema do app">
                {THEME_OPTIONS.map((option) => (
                    <Choice
                        key={option.value}
                        role="radio"
                        label={option.label}
                        checked={preference === option.value}
                        onPress={() => setPreference(option.value)}
                    />
                ))}
            </View>
        </Card>
    );
}

const styles = StyleSheet.create({ options: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] } });

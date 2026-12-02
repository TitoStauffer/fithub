import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { type ColorRoles, minTouchTarget, space, useStyles } from './theme';

/** Espessura do traço da aba escolhida, como na tela aprovada (DEV-0249). */
const SELECTED_BAR = 3;

/**
 * Abas no topo de uma tela (DEV-0249): rótulos lado a lado, com rolagem lateral quando não cabem, e um traço no destaque
 * embaixo da escolhida. O leitor de tela anuncia a lista como lista de abas e cada uma como aba, com o estado de
 * selecionada.
 */
export function SectionTabs<Key extends string>({
    label,
    items,
    selected,
    onSelect,
}: {
    /** Nome da lista para o leitor de tela ("Seções do treino"). */
    label: string;
    items: readonly { key: Key; label: string }[];
    selected: Key;
    onSelect: (key: Key) => void;
}) {
    const styles = useStyles(makeStyles);
    return (
        <View style={styles.bar} accessibilityRole="tablist" accessibilityLabel={label}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {items.map((item) => {
                    const on = item.key === selected;
                    return (
                        <Pressable
                            key={item.key}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: on }}
                            onPress={() => onSelect(item.key)}
                            style={[styles.tab, on ? styles.selected : null]}
                        >
                            <Text
                                variant={on ? 'bodyStrong' : 'body'}
                                color={on ? 'accentText' : 'textSecondary'}
                            >
                                {item.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </ScrollView>
        </View>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        bar: { borderBottomWidth: 1, borderBottomColor: colors.divider },
        row: { gap: space[1] },
        tab: {
            minHeight: minTouchTarget,
            justifyContent: 'center',
            paddingHorizontal: space[3],
            borderBottomWidth: SELECTED_BAR,
            borderBottomColor: 'transparent',
        },
        selected: { borderBottomColor: colors.accent },
    });

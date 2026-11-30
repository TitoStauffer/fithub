import ChevronRight from 'lucide-react-native/icons/chevron-right';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';

import { Text } from './Text';
import {
    type ColorRoles,
    iconSize,
    minTouchTarget,
    pressedOpacity,
    radius,
    space,
    useColors,
    useStyles,
} from './theme';

/** Cartão claro sobre o fundo areia, sem sombra. */
export function Card({ style, ...props }: ViewProps) {
    const styles = useStyles(makeStyles);
    return <View {...props} style={[styles.card, style]} />;
}

/**
 * Linha de lista que abre outra tela: título, apoio opcional e a seta. Em sequência dentro de um `Card`, ganha o
 * divisor entre os itens (`divider`).
 */
export function ListItem({
    title,
    subtitle,
    onPress,
    divider,
    destructive,
}: {
    title: string;
    subtitle?: string;
    onPress: () => void;
    divider?: boolean;
    /** O que apaga ou encerra (excluir a conta): o título na cor de perigo. */
    destructive?: boolean;
}) {
    const styles = useStyles(makeStyles);
    const colors = useColors();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
            onPress={onPress}
            style={({ pressed }) => [
                styles.item,
                divider ? styles.itemDivider : null,
                pressed ? styles.pressed : null,
            ]}
        >
            <View style={styles.itemText}>
                <Text color={destructive ? 'danger' : 'text'}>{title}</Text>
                {subtitle ? (
                    <Text variant="secondary" color="textSecondary">
                        {subtitle}
                    </Text>
                ) : null}
            </View>
            <ChevronRight size={iconSize.small} color={colors.controlBorder} />
        </Pressable>
    );
}

export type BadgeTone = 'accent' | 'neutral';

/** Etiqueta de estado em pílula: destaque suave para o que pede atenção, neutra para o resto. */
export function Badge({ children, tone = 'accent' }: { children: ReactNode; tone?: BadgeTone }) {
    const styles = useStyles(makeStyles);
    return (
        <View style={[styles.badge, tone === 'accent' ? styles.badgeAccent : styles.badgeNeutral]}>
            <Text variant="caption" color={tone === 'accent' ? 'onAccentSoft' : 'textSecondary'}>
                {children}
            </Text>
        </View>
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        card: {
            backgroundColor: colors.surface,
            borderRadius: radius.lg,
            padding: space[4],
            gap: space[3],
            alignSelf: 'stretch',
        },
        item: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space[3],
            minHeight: minTouchTarget,
            paddingVertical: space[2],
        },
        itemDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
        itemText: { flex: 1 },
        pressed: { opacity: pressedOpacity },
        badge: {
            alignSelf: 'flex-start',
            paddingHorizontal: space[2],
            paddingVertical: space[1],
            borderRadius: radius.full,
        },
        badgeAccent: { backgroundColor: colors.accentSoft },
        badgeNeutral: { backgroundColor: colors.background },
    });

import type { ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';
import { type ColorRoles, radius, space, textStyles, useStyles } from './theme';

/** Desenho que o leitor de tela pula, no iOS e no Android. */
const decorative = {
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * Estado vazio como convite: diz o que vai aparecer ali e, quando existe, o caminho para chegar lá. A ilustração
 * (SVG próprio, nas cores da paleta) é opcional e decorativa.
 */
export function EmptyState({
    title,
    message,
    illustration,
    action,
}: {
    title: string;
    message?: string;
    illustration?: ReactNode;
    action?: { label: string; onPress: () => void };
}) {
    const styles = useStyles(makeStyles);
    return (
        <View style={styles.empty}>
            {illustration ? (
                <View testID="illustration" {...decorative}>
                    {illustration}
                </View>
            ) : null}
            <Text variant="subtitle" accessibilityRole="header" style={styles.center}>
                {title}
            </Text>
            {message ? (
                <Text color="textSecondary" style={styles.center}>
                    {message}
                </Text>
            ) : null}
            {action ? (
                <Button variant="primary" onPress={action.onPress}>
                    {action.label}
                </Button>
            ) : null}
        </View>
    );
}

/**
 * Bloco cinza no lugar do conteúdo que ainda carrega. É só desenho: fica fora do leitor de tela, e quem o usa
 * anuncia o carregamento num texto com região viva.
 */
export function Skeleton({
    width = '100%',
    lines = 1,
}: {
    width?: DimensionValue;
    /** Quantas linhas de texto o bloco ocupa (altura do corpo). */
    lines?: number;
}) {
    const styles = useStyles(makeStyles);
    return (
        <View
            testID="skeleton"
            {...decorative}
            style={[styles.skeleton, { width, height: textStyles.body.lineHeight * lines }]}
        />
    );
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        empty: { alignItems: 'center', gap: space[3], paddingVertical: space[8], alignSelf: 'stretch' },
        center: { textAlign: 'center' },
        skeleton: { backgroundColor: colors.divider, borderRadius: radius.sm },
    });

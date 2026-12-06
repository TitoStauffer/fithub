import ShieldCheck from 'lucide-react-native/icons/shield-check';
import { StyleSheet, View } from 'react-native';

import { iconSize, space, Text, useColors } from '../../ui';

/**
 * Selo "Registro conferido" (DEV-0268, FR-60): o FitHub conferiu o registro do profissional no conselho. Sem
 * conferência, ou com o registro recusado, nada aparece: o cliente não vê "não conferido".
 */
export function RegistrationBadge({ verified }: { verified: boolean | undefined }) {
    const colors = useColors();
    if (verified !== true) {
        return null;
    }
    return (
        <View style={styles.badge} accessible accessibilityLabel="Registro conferido">
            <ShieldCheck size={iconSize.small} color={colors.success} />
            <Text variant="caption" color="success">
                Registro conferido
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space[1] },
});

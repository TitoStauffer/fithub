// Só as quatro faces da escala: o índice do pacote puxaria as 14 para o build.
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { useFonts } from 'expo-font';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { fontFaces, useStyles, type ColorRoles } from './theme';

/**
 * Segura o app no fundo areia até a Plus Jakarta Sans carregar, para nenhum texto aparecer na fonte do sistema e
 * depois pular. Se a fonte não carregar, o app abre com a do sistema: fonte nunca trava a pessoa.
 */
export function FontGate({ children }: { children: ReactNode }) {
    const styles = useStyles(makeStyles);
    const [loaded, error] = useFonts({
        [fontFaces[400]]: PlusJakartaSans_400Regular,
        [fontFaces[500]]: PlusJakartaSans_500Medium,
        [fontFaces[600]]: PlusJakartaSans_600SemiBold,
        [fontFaces[700]]: PlusJakartaSans_700Bold,
    });

    if (!loaded && !error) return <View testID="font-gate" style={styles.waiting} />;
    return children;
}

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({ waiting: { flex: 1, backgroundColor: colors.background } });

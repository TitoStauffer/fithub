import { createContext, useContext, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';
import { colors, screenMargin, space } from './theme';

/**
 * O que aparece no fim de toda tela de dentro de um provedor (hoje, o status do serviço e "Sair" na área do
 * cliente). Some quando as abas chegarem (DEV-0196) e "Sair" for para o Perfil.
 */
export const ScreenFooter = createContext<ReactNode>(null);

/**
 * Tela do app: fundo areia, conteúdo dentro da área segura do aparelho (entalhe, ilha e barra de início), título
 * como cabeçalho e rolagem.
 */
export function Screen({ title, children }: { title?: string; children: ReactNode }) {
    const insets = useSafeAreaInsets();
    const footer = useContext(ScreenFooter);
    return (
        <View style={[styles.screen, { paddingTop: insets.top }]}>
            <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                    styles.content,
                    {
                        paddingLeft: screenMargin.mobile + insets.left,
                        paddingRight: screenMargin.mobile + insets.right,
                        paddingBottom: space[8] + insets.bottom,
                    },
                ]}
            >
                {title ? (
                    <Text variant="title" accessibilityRole="header">
                        {title}
                    </Text>
                ) : null}
                {children}
                {footer}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, gap: space[4], paddingTop: space[4] },
});

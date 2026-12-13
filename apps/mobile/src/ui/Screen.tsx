import { NavigationContext } from '@react-navigation/native';
import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';
import { type ColorRoles, screenMargin, space, useStyles } from './theme';

/**
 * O que aparece no fim de toda tela de dentro de um provedor. Fora das abas (carregando o perfil, primeiro cadastro),
 * é por ele que o status do serviço e o "Sair" continuam alcançáveis.
 */
export const ScreenFooter = createContext<ReactNode>(null);

/**
 * Abas de seção no topo da tela (DEV-0249). Quem fornece é a tela que reúne as seções, que também é dona do título do
 * cabeçalho: com abas, a tela de cada seção não troca o título e as desenha antes do próprio conteúdo, na mesma rolagem.
 */
export const ScreenTop = createContext<ReactNode>(null);

/**
 * Tela do app: fundo areia, título, rolagem e a área segura do aparelho (entalhe, ilha e barra de início).
 *
 * Dentro de uma pilha das abas (DEV-0196), o título vai para o cabeçalho do navegador, que no iPhone é o título grande
 * que encolhe ao rolar, e a rolagem é a primeira filha da tela, como o cabeçalho nativo pede para acompanhar. Fora
 * dele (entrada, carregamento, cadastro e os testes de cada tela), a própria tela desenha o título.
 */
/**
 * Rolagem só quando precisa (DEV-0339): no iPhone, o `ScrollView` quica mesmo com o conteúdo menor que a tela, a menos
 * que `alwaysBounceVertical` seja falso. Com ele falso, a tela curta fica parada e a longa continua rolando e quicando.
 */
const scrollOnlyWhenNeeded = { alwaysBounceVertical: false, keyboardShouldPersistTaps: 'handled' } as const;

export function Screen({ title, children }: { title?: string; children: ReactNode }) {
    const styles = useStyles(makeStyles);
    const navigation = useContext(NavigationContext);
    const insets = useSafeAreaInsets();
    const footer = useContext(ScreenFooter);
    const top = useContext(ScreenTop);

    useLayoutEffect(() => {
        if (navigation && title && !top) navigation.setOptions({ title });
    }, [navigation, title, top]);

    if (navigation) {
        return (
            <ScrollView
                testID="screen-in-stack"
                {...scrollOnlyWhenNeeded}
                style={styles.screen}
                contentInsetAdjustmentBehavior="automatic"
                contentContainerStyle={[styles.content, styles.inStack]}
            >
                {top}
                {children}
                {footer}
            </ScrollView>
        );
    }

    return (
        <View style={[styles.screen, { paddingTop: insets.top }]}>
            <ScrollView
                testID="screen"
                {...scrollOnlyWhenNeeded}
                contentContainerStyle={[
                    styles.content,
                    styles.grow,
                    {
                        paddingTop: space[4],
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

const makeStyles = (colors: ColorRoles) =>
    StyleSheet.create({
        screen: { flex: 1, backgroundColor: colors.background },
        content: { gap: space[4] },
        /*
         * Fora da pilha, o conteúdo ocupa a altura da tela. Dentro dela não (DEV-0339): o iPhone soma ao conteúdo o recuo
         * automático do cabeçalho grande, e o conteúdo da altura exata da tela passaria dela e rolaria sem precisar.
         */
        grow: { flexGrow: 1 },
        // A barra de abas fica embaixo e o cabeçalho em cima: a tela só cuida das margens.
        inStack: { paddingTop: space[2], paddingHorizontal: screenMargin.mobile, paddingBottom: space[8] },
    });

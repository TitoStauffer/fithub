import { DefaultTheme, type Theme } from '@react-navigation/native';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';

import type { ColorRoles } from '../../ui';
import { fontFaces } from '../../ui/theme';

/** Cores e fontes do navegador, do tema em uso: o fundo atrás das telas e o cartão na barra de abas. */
export const navigationTheme = (colors: ColorRoles): Theme => ({
    ...DefaultTheme,
    colors: {
        ...DefaultTheme.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.divider,
        notification: colors.danger,
    },
    fonts: {
        regular: { fontFamily: fontFaces[400], fontWeight: '400' },
        medium: { fontFamily: fontFaces[500], fontWeight: '500' },
        bold: { fontFamily: fontFaces[600], fontWeight: '600' },
        heavy: { fontFamily: fontFaces[700], fontWeight: '700' },
    },
});

/**
 * Cabeçalho das pilhas, escolhido pelo Tito na DEV-0196: no iPhone, o título grande que encolhe ao rolar, como no Apple
 * Saúde, com a seta e o gesto de voltar do sistema.
 */
export const stackOptionsFor = (colors: ColorRoles): NativeStackNavigationOptions => ({
    headerLargeTitle: true,
    headerLargeTitleShadowVisible: false,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.background },
    headerLargeStyle: { backgroundColor: colors.background },
    headerTintColor: colors.accentText,
    headerTitleStyle: { fontFamily: fontFaces[600], color: colors.text },
    headerLargeTitleStyle: { fontFamily: fontFaces[700], color: colors.text },
    headerBackTitleStyle: { fontFamily: fontFaces[400] },
    contentStyle: { backgroundColor: colors.background },
});

/** A barra de abas no tema em uso (DEV-0219): o cartão no fundo, o divisor em cima e o destaque na aba ativa. */
export const tabBarOptionsFor = (colors: ColorRoles): BottomTabNavigationOptions => ({
    headerShown: false,
    tabBarActiveTintColor: colors.accent,
    tabBarInactiveTintColor: colors.controlBorder,
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.divider },
});

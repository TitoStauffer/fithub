import { textStyles, type TextStyle } from '@fithub/design-tokens';

/**
 * Tema do app (DEV-0195): os valores vêm do pacote de tokens (`@fithub/design-tokens`), que segue o guia de identidade
 * visual. Aqui ficam só as traduções para o React Native e as poucas medidas que o guia não fixa.
 */
export {
    colors,
    minTouchTarget,
    radius,
    screenMargin,
    space,
    textStyles,
    type ColorRoles,
} from '@fithub/design-tokens';

export type TextVariant = keyof typeof textStyles;

export { statusBarStyleFor, ThemeProvider, useColors, useStyles, useTheme } from './ThemeProvider';

/**
 * Face da Plus Jakarta Sans por peso. Com fonte própria, o React Native não escolhe a face pelo `fontWeight` (no
 * Android ele é ignorado), então cada peso usa o nome com que a face foi carregada pelo `expo-font`.
 */
export const fontFaces = {
    400: 'PlusJakartaSans_400Regular',
    500: 'PlusJakartaSans_500Medium',
    600: 'PlusJakartaSans_600SemiBold',
    700: 'PlusJakartaSans_700Bold',
} as const satisfies Record<TextStyle['fontWeight'], string>;

/** Estilo de texto do React Native para uma variante da escala do guia. */
export function textStyleOf(variant: TextVariant) {
    const { fontSize, lineHeight, fontWeight } = textStyles[variant];
    return { fontSize, lineHeight, fontFamily: fontFaces[fontWeight] };
}

/** Medidas que o guia não fixa: espessura de contorno (controle e foco) e a opacidade do toque e do desabilitado. */
export const borderWidth = { control: 1, focus: 2 } as const;
export const pressedOpacity = 0.8;
export const disabledOpacity = 0.5;

/** Ícone acompanha a linha do texto ao lado: 24 com o corpo, 20 com o apoio. */
export const iconSize = {
    regular: textStyles.body.lineHeight,
    small: textStyles.secondary.lineHeight,
} as const;

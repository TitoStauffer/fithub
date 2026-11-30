import { Text as NativeText, type TextProps as NativeTextProps } from 'react-native';

import { type ColorRoles, textStyleOf, type TextVariant, useColors } from './theme';

export type TextProps = NativeTextProps & {
    /** Estilo da escala do guia; o padrão é o corpo. */
    variant?: TextVariant;
    /** Papel da cor; o padrão é o texto principal. */
    color?: keyof ColorRoles;
    /** Algarismos de largura fixa, para número que muda (cronômetro, carga, contagem). */
    tabular?: boolean;
};

/** Texto do app na Plus Jakarta Sans, com a escala e as cores do guia. */
export function Text({ variant = 'body', color = 'text', tabular, style, ...props }: TextProps) {
    const colors = useColors();
    return (
        <NativeText
            {...props}
            style={[
                textStyleOf(variant),
                { color: colors[color] },
                tabular ? { fontVariant: ['tabular-nums'] } : null,
                style,
            ]}
        />
    );
}

/** Mensagem de erro anunciada pelo leitor de tela assim que aparece. */
export function Alert({ children }: { children: NativeTextProps['children'] }) {
    return (
        <Text accessibilityRole="alert" color="danger">
            {children}
        </Text>
    );
}
